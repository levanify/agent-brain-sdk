/** Upkeep in the background: brains with something new are tended to, one at a time. */
import { Database } from '@agent-kit/database/effect';
import { Cause, Effect, Schedule } from 'effect';
import { systemCaller } from './access.js';
import { brainFor, type Models } from './brain.js';
import { unembedded } from './embed.js';

const EVERY = '30 seconds';
/** Feeding comes in bursts. Waiting for a pause lets small sources share one call. */
const QUIET_SECONDS = 45;
const LONGEST_MINUTES = 10;

/** `facts` and `labels`: which of the two this server can make. Each brain says which it wants. `embedder`: the name of the model that search by meaning uses. */
export const due = Effect.fn('worker.due')(function* ({ facts = true, labels = true, embedder = null }: { facts?: boolean; labels?: boolean; embedder?: string | null } = {}) {
  const db = yield* Database;
  // Looking for skills reads many sources, so it happens at most once a day.
  return yield* db.all<{ id: string; skills: boolean }>(
    `select b.id, not exists (select 1 from audit a where a.brain_id = b.id and a.action = 'skills_sought' and a.at > now() - interval '1 day') as skills
       from brains b left join lateral (
         select s.fed_at from sources s where s.brain_id = b.id and s.replaced_by is null and (case when s.to_screen or s.to_read then s.reading_until is null or s.reading_until < now()
           else ($1 and b.facts and s.organised_at is null) or ($2 and b.labels and s.labelled_at is null) end)
         union all
         select s.fed_at from passages p join sources s on s.brain_id = p.brain_id and s.id = p.source_id where $3::text is not null and p.brain_id = b.id and ${unembedded('p', '$3')}
       ) s on true
      where (b.lease_until is null or b.lease_until < now()) and (b.retry_at is null or b.retry_at < now())
      group by b.id having max(s.fed_at) < now() - make_interval(secs => ${QUIET_SECONDS}) or min(s.fed_at) < now() - make_interval(mins => ${LONGEST_MINUTES})
        or exists (select 1 from claims c where c.brain_id = b.id and c.status = 'current' and c.valid_until <= now())
      order by min(s.fed_at)`, [facts, labels, embedder]);
});

type Log = (message: string) => Effect.Effect<void>;
const tendOne = Effect.fn('worker.tendOne')(function* (models: Models, { id, skills }: { id: string; skills: boolean }, log: Log) {
  const r = yield* brainFor(models, yield* systemCaller(id)).tend({ skills });
  if (r.read) yield* log(`${id}: read ${r.read} files`);
  if (r.notRead) yield* log(`${id}: files are waiting for the document parser: ${r.notRead}`);
  if (r.labelled?.sources) yield* log(`${id}: labelled ${r.labelled.sources} sources`);
  if (r.organised) yield* log(`${id}: organised ${r.organised.sources} sources into ${r.organised.claims} claims${r.skillsProposed ? `, proposed ${r.skillsProposed} skills` : ''}`);
});
/** What went wrong with one brain, or once, is said and holds up nothing else. */
const saying = <E, R>(work: Effect.Effect<void, E, R>, say: (why: string) => Effect.Effect<void>) => work.pipe(Effect.tapCause((cause) => {
  if (Cause.hasInterrupts(cause)) return Effect.void;
  const why = Cause.squash(cause);
  return say(why instanceof Error ? why.message : String(why));
}), Effect.ignoreCause({ log: 'Debug' }));

/** Goes on until it is interrupted. That also ends what a model is asked at that moment: hosts kill what does not stop soon. */
export const upkeep = Effect.fn('worker.upkeep')(function* (models: Models, log: Log = Effect.logInfo) {
  if (!models.organiser && !models.labeller && !models.embedder && !models.parser && !models.files) return;
  const round = Effect.gen(function* () {
    const waiting = yield* due({ facts: !!models.organiser, labels: !!(models.labeller ?? models.organiser), embedder: models.embedder?.name ?? null });
    for (const one of waiting) yield* saying(tendOne(models, one, log), (why) => log(`${one.id}: ${why}`));
  });
  yield* Effect.sleep(EVERY);
  // A round that takes longer leaves out the next ones, so there is never more than one.
  yield* Effect.repeat(saying(round, log), Schedule.windowed(EVERY));
});
