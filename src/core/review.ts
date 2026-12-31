/**
 * What waits for an owner. Each kind of question is one entry in KINDS: how to list what is open, which
 * ids are its own, and what yes and no do. A new kind of question is a new entry, and nothing else.
 */
import type { DatabaseError } from '@agent-kit/database/effect';
import { Effect } from 'effect';
import { InBrain } from './db.js';
import { NotFound, Conflict } from '../errors.js';
import { isId } from '../ids.js';
import { type ClaimId, type EntityId, type Id, type ReviewItem, type SkillId } from '../types.js';
import { settle } from './claims.js';
import { describe, groups, merge } from './entities.js';
import { decideSkill, listSkills } from './skills.js';

/** A term the organiser wanted this often is worth an owner's time. */
const TERM_WANTED = 3;
/** And a topic only if at least one document in so many is about it: what people sort by is what there is much of. */
const TOPIC_ONE_IN = 50;

type Open = Omit<ReviewItem, 'kind'>;
interface Verdict { approve: boolean; by: string; note: string }
interface Question {
  readonly open: Effect.Effect<Open[], DatabaseError, InBrain>;
  /** Null when the id is not one of its own. */
  readonly decide: (id: string, verdict: Verdict) => Effect.Effect<void, Conflict | DatabaseError, InBrain> | null;
}
const question = <I extends string>(q: { owns(id: string): id is I; open: Question['open']; decide: (id: I, verdict: Verdict) => Effect.Effect<void, Conflict | DatabaseError, InBrain> }): Question =>
  ({ open: q.open, decide: (id, verdict) => (q.owns(id) ? q.decide(id, verdict) : null) });
const DECIDED = () => new Conflict({ message: 'This was already decided.' });

const sameThing = question({
  owns: (id): id is Id<'merge'> => isId('merge', id),
  open: Effect.gen(function* () {
    const sql = yield* InBrain;
    const { root } = yield* groups();
    const rows = yield* sql.all<{ id: Id<'merge'>; a: EntityId; b: EntityId; reason: string }>(`select id, a, b, reason from merges where brain_id = $1 and status = 'proposed' order by created_at`, [sql.brainId]);
    const known = new Map((yield* describe(rows.flatMap((m) => [m.a, m.b]))).map((e) => [e.id, e]));
    return rows.flatMap((m) => {
      const [a, b] = [known.get(root(m.a)), known.get(root(m.b))];
      // Merged since by another way round, or gone with the last source that spoke of it.
      return a && b && a !== b ? [{ id: m.id, title: `Are "${a.name}" and "${b.name}" the same ${a.type}?`, detail: m.reason }] : [];
    });
  }),
  decide: Effect.fnUntraced(function* (id, { approve, by }) {
    const sql = yield* InBrain;
    const m = yield* sql.one<{ a: EntityId; b: EntityId }>(`update merges set status = $3, decided_by = $4, decided_at = now() where brain_id = $1 and id = $2 and status = 'proposed' returning a, b`, [sql.brainId, id, approve ? 'approved' : 'rejected', by]);
    if (!m) return yield* DECIDED();
    if (approve) yield* merge(m.a, m.b);
  }),
});

const conflict = question({
  owns: (id): id is ClaimId => isId('claim', id),
  open: Effect.gen(function* () {
    const sql = yield* InBrain;
    const rows = yield* sql.all<{ id: ClaimId; text: string; against: string }>(`select c.id, c.text, o.text as against from claims c join claims o on o.brain_id = c.brain_id and o.id = c.disputes where c.brain_id = $1 and c.status = 'disputed'`, [sql.brainId]);
    return rows.map((d) => ({ id: d.id, title: d.text, detail: `This contradicts something better supported: "${d.against}" Approve to believe the new one, reject to keep the old one.` }));
  }),
  decide: (id, { approve }) => settle(id, approve),
});

type TermId = `t_${'entity' | 'relation' | 'topic'}_${string}`;
const TERM = /^t_(entity|relation|topic)_(.+)$/;
const term = question({
  owns: (id): id is TermId => TERM.test(id),
  open: Effect.gen(function* () {
    const sql = yield* InBrain;
    const rows = yield* sql.all<{ kind: string; name: string; about: string; wanted: number }>(`select kind, name, about, wanted from terms where brain_id = $1 and status = 'proposed' and wanted >= case when kind = 'topic' then greatest($2, (select count(*) from sources where brain_id = $1 and replaced_by is null) / $3::int) else $2 end order by wanted desc, name`, [sql.brainId, TERM_WANTED, TOPIC_ONE_IN]);
    return rows.map((t) => ({ id: `t_${t.kind}_${t.name}`, title: t.kind === 'topic' ? `Sort by the topic "${t.name}"?` : `Add "${t.name}" as a kind of ${t.kind}?`, detail: `${t.about} Wanted ${t.wanted} times.` }));
  }),
  decide: Effect.fnUntraced(function* (id: string, { approve }: Verdict) {
    const sql = yield* InBrain;
    const [kind = '', name = ''] = TERM.exec(id)?.slice(1) ?? [];
    const count = yield* sql.run(`update terms set status = $4 where brain_id = $1 and kind = $2 and name = $3 and status = 'proposed' returning name`, [sql.brainId, kind, name, approve ? 'active' : 'rejected']);
    if (!count) return yield* DECIDED();
  }),
});

const skill = question({
  owns: (id): id is SkillId => isId('skill', id),
  open: Effect.gen(function* () { return (yield* listSkills(['proposed', 'suspended'])).map((s) => ({ id: s.id, title: `${s.status === 'suspended' ? 'Bring back' : 'Teach'} the skill "${s.name}"?`, detail: s.reason ? `${s.reason}\n\n${s.body}` : s.body })); }),
  decide: (id, v) => decideSkill(id, v.approve, v.by, v.note),
});

const KINDS: Record<ReviewItem['kind'], Question> = { merge: sameThing, conflict, term, skill };

export const waiting = Effect.fn('review.waiting')(function* () {
  const items: ReviewItem[] = [];
  for (const kind of Object.keys(KINDS) as ReviewItem['kind'][]) items.push(...(yield* KINDS[kind].open).map((o) => ({ ...o, kind })));
  return items;
});

export const decide = Effect.fn('review.decide')(function* (id: string, verdict: Verdict) {
  for (const q of Object.values(KINDS)) {
    const decided = q.decide(id, verdict);
    if (decided) return yield* decided;
  }
  return yield* new NotFound({ message: `There is nothing to decide called ${id}.` });
});
