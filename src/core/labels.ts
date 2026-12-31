/**
 * Labels: whom and what each part of a source is about. They narrow a search down and list what there is. The names
 * are kept apart from the labels, in `entities` and `names`, so once an owner says that two names are one thing,
 * every label with either of them counts, and nothing has to be labelled again.
 */
import { Effect } from 'effect';
import { InBrain } from './db.js';
import type { EntityId, SourceId } from '../types.js';
import { groups } from './entities.js';
import { nameKey } from '../rules/names.js';

/** The number of the "part" that stands for the head of a mail: whom it is from and to. */
export const HEAD = -1;

export const labelsOf = Effect.fn('labels.labelsOf')(function* (id: SourceId) {
  const sql = yield* InBrain;
  const rows = yield* sql.all<{ n: number; names: string[] }>(`select n, array_agg(value order by type, value) as names from labels where brain_id = $1 and source_id = $2 and n > ${HEAD} group by n`, [sql.brainId, id]);
  return new Map(rows.map((r) => [r.n, r.names]));
});

/** For when the text is another, or the types and topics are. */
export const unlabel = Effect.fn('labels.unlabel')(function* (ids: SourceId[]) {
  const sql = yield* InBrain;
  yield* sql.run('delete from labels where brain_id = $1 and source_id = any($2::text[])', [sql.brainId, ids]);
  yield* sql.run('update sources set labelled_at = null, labelling_until = null where brain_id = $1 and id = any($2::text[])', [sql.brainId, ids]);
});
/** Have everything labelled again, because the types or topics changed. Until then the old labels hold. */
export const labelAgain = Effect.fn('labels.labelAgain')(function* () {
  const sql = yield* InBrain;
  // The same texts will ask for the same topics once more.
  yield* sql.run(`update terms set wanted = 0 where brain_id = $1 and kind = 'topic' and status = 'proposed'`, [sql.brainId]);
  return yield* sql.run('update sources set labelled_at = null, labelling_until = null where brain_id = $1 and replaced_by is null and labelled_at is not null returning id', [sql.brainId]);
});

/** The sources that name one of these things, by any of its names, or that carry the name as it was typed. */
export const naming = Effect.fn('labels.naming')(function* (things: EntityId[], typed: string) {
  const sql = yield* InBrain;
  const rows = yield* sql.all<{ id: SourceId }>(
    `select distinct l.source_id as id from labels l where l.brain_id = $1 and l.key = any(array(select key from names where brain_id = $1 and entity_id = any($2::text[])) || $3::text[])`, [sql.brainId, things, [nameKey(typed)].filter(Boolean)]);
  return rows.map((r) => r.id);
});

/** What stands together with this in the same part of a text, the most frequent first. Weaker than a claim: it says that two are named together, not why. */
export const together = Effect.fn('labels.together')(function* (members: EntityId[], limit: number) {
  const sql = yield* InBrain;
  const rows = yield* sql.all<{ id: EntityId; source_id: SourceId }>(
    `select distinct e.id, h.source_id
       from (select distinct l.source_id, l.n from labels l where l.brain_id = $1 and l.key = any(array(select key from names where brain_id = $1 and entity_id = any($2::text[])))) h
         join labels o on o.brain_id = $1 and o.source_id = h.source_id and o.n = h.n
         join names n on n.brain_id = $1 and n.key = o.key
         join entities e on e.brain_id = $1 and e.id = n.entity_id and e.type = o.type
      where not e.id = any($2::text[])`, [sql.brainId, members]);
  // Two names of one thing are often in the same text, and that is one text.
  const { root } = yield* groups();
  return [...Map.groupBy(rows, (r) => root(r.id))].map(([id, all]) => ({ id, sources: new Set(all.map((r) => r.source_id)).size })).sort((a, b) => b.sources - a.sources || a.id.localeCompare(b.id)).slice(0, limit);
});

/** The labels of these sources that are another name of something, with the name it goes by. Else a list seems to name two firms where there is one. */
export const otherNames = Effect.fn('labels.otherNames')(function* (ids: SourceId[]) {
  const sql = yield* InBrain;
  const rows = yield* sql.all<{ value: string; type: string; id: EntityId }>(
    `select distinct l.value, l.type, e.id from labels l join names n on n.brain_id = $1 and n.key = l.key join entities e on e.brain_id = $1 and e.id = n.entity_id and e.type = l.type
      where l.brain_id = $1 and l.source_id = any($2::text[]) and l.n > ${HEAD}`, [sql.brainId, ids]);
  if (!rows.length) return new Map<string, string>();
  const { root } = yield* groups();
  const roots = [...new Set(rows.map((r) => root(r.id)))];
  const names = new Map((yield* sql.all<{ id: EntityId; name: string }>('select id, name from entities where brain_id = $1 and id = any($2::text[])', [sql.brainId, roots])).map((r) => [r.id, r.name]));
  // A name that two go by says nothing of which.
  return new Map([...Map.groupBy(rows, (r) => `${r.type}: ${r.value}`)].flatMap(([label, of]) => {
    const [one, ...more] = new Set(of.map((r) => names.get(root(r.id))!));
    return more.length || !one || nameKey(one) === nameKey(of[0]!.value) ? [] : [[label, one] as const];
  }));
});
