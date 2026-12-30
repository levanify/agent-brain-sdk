/** Upkeep in the background: brains with something new are tended to, one at a time. */
import { systemCaller } from '../core/access.js';
import { Brain, type Models } from '../core/brain.js';
import type { Db } from '../core/db.js';
import { unembedded } from '../core/embed.js';

const EVERY_MS = 30_000;
/** Feeding comes in bursts. Waiting for a pause lets small sources share one call. */
const QUIET_SECONDS = 45;
const LONGEST_MINUTES = 10;

/** `facts` and `labels`: which of the two this server can make. Each brain says which it wants. `embedder`: the name of the model that search by meaning uses. */
export async function due(db: Db, { facts = true, labels = true, embedder = null as string | null } = {}): Promise<{ id: string; skills: boolean }[]> {
  // Looking for skills reads many sources, so it happens at most once a day.
  return (await db.admin.query<{ id: string; skills: boolean }>(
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
      order by min(s.fed_at)`, [facts, labels, embedder])).rows;
}

export function startWorker(db: Db, models: Models, log: (message: string) => void): () => Promise<void> {
  if (!models.organiser && !models.labeller && !models.embedder && !models.parser && !models.files) return async () => {};
  const stop = new AbortController();
  let running: Promise<void> | null = null;
  const round = async () => {
    for (const { id, skills } of await due(db, { facts: !!models.organiser, labels: !!(models.labeller ?? models.organiser), embedder: models.embedder?.name ?? null })) {
      if (stop.signal.aborted) return;
      try {
        const r = await new Brain(db, models, await systemCaller(db, id)).tend({ skills, signal: stop.signal });
        if (r.read) log(`${id}: read ${r.read} files`);
        if (r.notRead) log(`${id}: files are waiting for the document parser: ${r.notRead}`);
        if (r.labelled?.sources) log(`${id}: labelled ${r.labelled.sources} sources`);
        if (r.organised) log(`${id}: organised ${r.organised.sources} sources into ${r.organised.claims} claims${r.skillsProposed ? `, proposed ${r.skillsProposed} skills` : ''}`);
      } catch (e) { if (!stop.signal.aborted) log(`${id}: ${(e as Error).message}`); }
    }
  };
  const timer = setInterval(() => { running ??= round().catch((e: Error) => log(e.message)).finally(() => { running = null; }); }, EVERY_MS);
  // Hosts kill what does not stop soon, so it finishes what it is busy with and no more.
  return async () => { clearInterval(timer); stop.abort(); await running; };
}
