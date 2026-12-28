/**
 * What waits for an owner. Each kind of question is one entry in KINDS: how to list what is open, which
 * ids are its own, and what yes and no do. A new kind of question is a new entry, and nothing else.
 */
import { isId } from '../ids.js';
import { BrainError, type ClaimId, type EntityId, type Id, type ReviewItem, type SkillId } from '../types.js';
import { settle } from './claims.js';
import type { BrainSql } from './db.js';
import { describe, groups, merge } from './entities.js';
import { decideSkill, listSkills } from './skills.js';

/** A term the organiser wanted this often is worth an owner's time. */
const TERM_WANTED = 3;
/** And a topic only if at least one document in so many is about it: what people sort by is what there is much of. */
const TOPIC_ONE_IN = 50;

type Open = Omit<ReviewItem, 'kind'>;
interface Verdict { approve: boolean; by: string; note: string }
interface Question {
  open(sql: BrainSql): Promise<Open[]>;
  /** Null when the id is not one of its own. */
  decide(sql: BrainSql, id: string, verdict: Verdict): Promise<void> | null;
}
const question = <I extends string>(q: { owns(id: string): id is I; open: Question['open']; decide(sql: BrainSql, id: I, verdict: Verdict): Promise<void> }): Question =>
  ({ open: q.open, decide: (sql, id, verdict) => (q.owns(id) ? q.decide(sql, id, verdict) : null) });
const DECIDED = () => new BrainError('conflict', 'This was already decided.');

const sameThing = question({
  owns: (id): id is Id<'merge'> => isId('merge', id),
  async open(sql) {
    const { root } = await groups(sql);
    const { rows } = await sql.query<{ id: Id<'merge'>; a: EntityId; b: EntityId; reason: string }>(`select id, a, b, reason from merges where brain_id = $1 and status = 'proposed' order by created_at`, [sql.brainId]);
    const known = new Map((await describe(sql, rows.flatMap((m) => [m.a, m.b]))).map((e) => [e.id, e]));
    return rows.flatMap((m) => {
      const [a, b] = [known.get(root(m.a)), known.get(root(m.b))];
      // Merged since by another way round, or gone with the last source that spoke of it.
      return a && b && a !== b ? [{ id: m.id, title: `Are "${a.name}" and "${b.name}" the same ${a.type}?`, detail: m.reason }] : [];
    });
  },
  async decide(sql, id, { approve, by }) {
    const m = (await sql.query<{ a: EntityId; b: EntityId }>(`update merges set status = $3, decided_by = $4, decided_at = now() where brain_id = $1 and id = $2 and status = 'proposed' returning a, b`, [sql.brainId, id, approve ? 'approved' : 'rejected', by])).rows[0];
    if (!m) throw DECIDED();
    if (approve) await merge(sql, m.a, m.b);
  },
});

const conflict = question({
  owns: (id): id is ClaimId => isId('claim', id),
  async open(sql) {
    const { rows } = await sql.query<{ id: ClaimId; text: string; against: string }>(`select c.id, c.text, o.text as against from claims c join claims o on o.brain_id = c.brain_id and o.id = c.disputes where c.brain_id = $1 and c.status = 'disputed'`, [sql.brainId]);
    return rows.map((d) => ({ id: d.id, title: d.text, detail: `This contradicts something better supported: "${d.against}" Approve to believe the new one, reject to keep the old one.` }));
  },
  decide: (sql, id, { approve }) => settle(sql, id, approve),
});

type TermId = `t_${'entity' | 'relation' | 'topic'}_${string}`;
const TERM = /^t_(entity|relation|topic)_(.+)$/;
const term = question({
  owns: (id): id is TermId => TERM.test(id),
  async open(sql) {
    const { rows } = await sql.query<{ kind: string; name: string; about: string; wanted: number }>(`select kind, name, about, wanted from terms where brain_id = $1 and status = 'proposed' and wanted >= case when kind = 'topic' then greatest($2, (select count(*) from sources where brain_id = $1 and replaced_by is null) / $3::int) else $2 end order by wanted desc, name`, [sql.brainId, TERM_WANTED, TOPIC_ONE_IN]);
    return rows.map((t) => ({ id: `t_${t.kind}_${t.name}`, title: t.kind === 'topic' ? `Sort by the topic "${t.name}"?` : `Add "${t.name}" as a kind of ${t.kind}?`, detail: `${t.about} Wanted ${t.wanted} times.` }));
  },
  async decide(sql, id, { approve }) {
    const [, kind, name] = TERM.exec(id) ?? [];
    const { count } = await sql.query(`update terms set status = $4 where brain_id = $1 and kind = $2 and name = $3 and status = 'proposed' returning name`, [sql.brainId, kind, name, approve ? 'active' : 'rejected']);
    if (!count) throw DECIDED();
  },
});

const skill = question({
  owns: (id): id is SkillId => isId('skill', id),
  open: async (sql) => (await listSkills(sql, ['proposed', 'suspended'])).map((s) => ({ id: s.id, title: `${s.status === 'suspended' ? 'Bring back' : 'Teach'} the skill "${s.name}"?`, detail: s.reason ? `${s.reason}\n\n${s.body}` : s.body })),
  decide: (sql, id, v) => decideSkill(sql, id, v.approve, v.by, v.note),
});

const KINDS: Record<ReviewItem['kind'], Question> = { merge: sameThing, conflict, term, skill };

export async function waiting(sql: BrainSql): Promise<ReviewItem[]> {
  const items: ReviewItem[] = [];
  for (const kind of Object.keys(KINDS) as ReviewItem['kind'][]) items.push(...(await KINDS[kind].open(sql)).map((o) => ({ ...o, kind })));
  return items;
}

export async function decide(sql: BrainSql, id: string, verdict: Verdict): Promise<void> {
  for (const q of Object.values(KINDS)) {
    const decided = q.decide(sql, id, verdict);
    if (decided) return decided;
  }
  throw new BrainError('not_found', `There is nothing to decide called ${id}.`);
}
