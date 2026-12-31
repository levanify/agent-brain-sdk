/**
 * Everything that fits, and not only the best of it: for "which", "how many" and "all of them". It counts, gives a page
 * at a time, and says what it could not look at. A search that shows ten and says nothing more reads like a full list.
 */
import { Effect } from 'effect';
import { InBrain } from './db.js';
import { Conflict } from '../errors.js';
import { trustName, type EveryInput, type Everything, type SourceId, type SourceKind, type Trust } from '../types.js';
import { written } from '../rules/dates.js';
import { mentioned } from './entities.js';
import { behind, COMMON, holding, loadPassages, named, scopeOf, sourceScope } from './search.js';
import { otherNames } from './labels.js';
import { oneLine, sha, snippet, words } from '../rules/text.js';

const LINE_CHARS = 200;

type Request = typeof EveryInput.Type;

/** A whole collection or date range is the common starting point for analysis.
 * Keep the population in Postgres. Only one page of IDs crosses the wire. */
const inventory = Effect.fn('every.inventory')(function* (q: Request) {
  const sql = yield* InBrain;
  const { from, args } = yield* sourceScope(q);
  const [r] = yield* sql.all<{ total: number; partial: number; undated: number; unread: number; stamp: string | null; ids: SourceId[] }>(
    `with candidates as (
       select s.id, ${written('s')} as at, s.unread is not null or s.to_read as unread, s.read_warning
       ${from}
     ), eligible as (
       select * from candidates where ($6::timestamptz is null or at >= $6) and ($7::timestamptz is null or at < $7)
     )
     select count(*)::int as total, count(read_warning)::int as partial, count(*) filter (where unread)::int as unread,
       (select count(*)::int from candidates where at is null) as undated,
       bit_xor(hashtextextended(row(id, at, unread, read_warning)::text, 0))::text as stamp,
       array(select id from eligible order by at ${q.order === 'oldest' ? 'asc' : 'desc'} nulls last, id limit $${args.length + 1} offset $${args.length + 2}) as ids
     from eligible`, [...args, q.limit, (q.page - 1) * q.limit]);
  if (!r) return yield* new Conflict({ message: 'Inventory unavailable' });
  const missing: string[] = [];
  if ((q.after || q.before) && r.undated) missing.push(`${r.undated} more fit but show no date.`);
  if (r.partial) missing.push(`${r.partial} matching files have partial or uncertain text.`);
  if (r.unread) missing.push(`${r.unread} matching files have no readable text.`);
  return { page: r.ids, total: r.total, stamp: r.stamp, missing, asked: [], weight: new Map<string, number>(), counts: [], partly: 0 };
});

const matches = Effect.fn('every.matches')(function* (q: Request) {
  const sql = yield* InBrain;
  const { after, before, ...rest } = q;
  const scope = yield* scopeOf(rest, true);
  const missing: string[] = [];
  let ids = scope.sources ? [...scope.sources] : (yield* sql.all<{ id: SourceId }>('select id from sources where brain_id = $1 and replaced_by is null and not to_screen', [sql.brainId])).map((r) => r.id);
  let partly = 0;
  let weight = new Map<string, number>();
  const ways = q.query.split(/\s+OR\s+|\|/).map((w) => words(w)).filter((w) => w.length);
  const asked = [...new Set(ways.flat())];
  let counts: Everything['words'] = [];
  if (asked.length) {
    // What is known under several names is found by each of them.
    const things = named(q.query, yield* mentioned(q.query, [], 8));
    const wanted = [...ways];
    for (const e of things) {
      const names = [e, ...(yield* behind([e.id]))].flatMap((x) => [x.name, ...x.names]).map((n) => words(n)).filter((n) => n.length);
      const typed = new Set(names.filter((n) => n.every((w) => asked.includes(w))).flat());
      for (const way of ways) if ([...typed].some((w) => way.includes(w))) for (const n of names) wanted.push([...way.filter((w) => !typed.has(w)), ...n]);
    }
    const found = yield* holding([...new Set(wanted.flat())], new Set(ids));
    weight = found.weight;
    // Shown as they were typed, and not as the index cuts them.
    const typed = new Map(q.query.split(/[^\p{L}\p{N}]+/u).flatMap((t) => words(t).map((w) => [w, t.toLowerCase()] as const)));
    counts = asked.map((word) => ({ word: typed.get(word) ?? word, sources: [...found.held.values()].filter((held) => held.has(word)).length }));
    const fits = (held: Set<string>) => wanted.some((all) => all.every((w) => held.has(w)));
    ids = [...found.held].filter(([, held]) => fits(held)).map(([id]) => id);
    partly = found.held.size - ids.length;
    if (found.cut) missing.push(`Some of these words are in more than ${COMMON} documents, so not all were looked at.`);
  }
  let rows = yield* sql.all<{ id: SourceId; at: Date | null; unread: boolean; read_warning: string | null }>(
    `select s.id, ${written('s')} as at, s.unread is not null or s.to_read as unread, s.read_warning from unnest($2::text[]) x(id) cross join lateral (select * from sources s where s.brain_id = $1 and s.id = x.id offset 0) s order by 2 ${q.order === 'oldest' ? 'asc' : 'desc'} nulls last, s.id`, [sql.brainId, ids]);
  if (after || before) {
    const undated = rows.filter((r) => r.at === null).length;
    if (undated) missing.push(`${undated} more fit but show no date.`);
    rows = rows.filter((r) => r.at !== null && (!after || r.at >= after) && (!before || r.at < before));
  }
  const state = (yield* sql.one<{ unread: number; unlabelled: number }>(
    `select count(*) filter (where unread is not null or to_read)::int as unread, count(*) filter (where labelled_at is null and organised_at is null and unread is null)::int as unlabelled from sources where brain_id = $1 and replaced_by is null and not to_screen`, [sql.brainId]))!;
  const partial = rows.filter(r => r.read_warning).length;
  if (partial) missing.push(`${partial} matching files have partial or uncertain text.`);
  const unread = rows.filter(r => r.unread).length;
  if (!asked.length && q.metadataOnly && unread) missing.push(`${unread} matching files have no readable text.`);
  if (asked.length && state.unread) missing.push(`${state.unread} files of this brain have no text that could be read, and are found by their names only.`);
  if (q.about && state.unlabelled) missing.push(`${state.unlabelled} documents are not labelled yet, so they are not here even if they name this.`);
  if (scope.unknown.length) missing.push(`${scope.unknown.map((n) => `"${oneLine(n, 100)}"`).join(' and ')} is not a name this brain knows, so these are the documents that hold its words. Others may use another name for it.`);
  if (scope.maybe.length) missing.push(`What names only ${scope.maybe.map((e) => `"${e.name}"`).join(', ')} is not here. That may be the same thing, and an owner has yet to say so.`);

  const page = rows.slice((q.page - 1) * q.limit, q.page * q.limit).map(r => r.id);
  return { page, total: rows.length, stamp: rows, missing, asked, weight, counts, partly };
});

interface HeaderRow {
  id: SourceId; title: string; kind: SourceKind; author: string | null; read_warning: string | null; metadata: Everything['sources'][number]['metadata']; thread: string | null; version: number; key: string;
  sent_to: string[]; copied_to: string[]; file: string | null; at: Date | null; trust: Trust; unread: boolean;
}

export const everything = Effect.fn('every.everything')(function* (q: Request) {
  const sql = yield* InBrain;
  const simple = q.metadataOnly && !q.query && !q.about && !q.relation;
  const { page, total, stamp, missing, asked, weight, counts, partly } = yield* (simple ? inventory(q) : matches(q));
  // A change detector for the ordered population, never permission to read old data.
  const snapshot = sha(JSON.stringify([sql.brainId, { ...q, page: 1, snapshot: undefined }, total, stamp, missing]));
  if (q.snapshot && q.snapshot !== snapshot) return yield* new Conflict({ message: 'Inventory changed. Start again at page 1 without a snapshot.' });
  const best = asked.length && !q.metadataOnly ? (yield* holding(asked, new Set(page), true)) : null;
  const first = (id: SourceId) => best?.parts.get(id) ?? 0;
  const shown = q.metadataOnly ? [] : (yield* loadPassages(page.map((id) => `${id}#${first(id)}` as const)));
  const headers = yield* sql.all<HeaderRow>(
    `select s.id, s.title, s.kind, s.author, s.metadata, s.version, s.key, s.thread, s.sent_to, s.copied_to, s.file_name as file, ${written('s')} as at,
      s.trust, s.unread is not null or s.to_read as unread, s.read_warning from sources s
      where s.brain_id = $1 and s.id = any($2::text[]) and s.replaced_by is null and not s.to_screen`, [sql.brainId, page]);
  const attached = yield* sql.all<{ parent_id: SourceId; id: SourceId; name: string }>(
    `select a.parent_id, a.child_id as id, a.name from attachments a
       join sources s on s.brain_id = a.brain_id and s.id = a.child_id
       where a.brain_id = $1 and a.parent_id = any($2::text[]) and s.replaced_by is null and not s.to_screen
       order by a.parent_id, a.name, a.child_id`, [sql.brainId, page]);
  const byParent = Map.groupBy(attached, a => a.parent_id);
  const byId = new Map(headers.map(r => [r.id, r]));
  const excerpts = new Map(shown.map(r => [r.sourceId, r]));
  const sources = yield* Effect.forEach(page, Effect.fnUntraced(function* (sourceId) {
    const r = byId.get(sourceId);
    const passage = excerpts.get(sourceId);
    if (!r || (!passage && !q.metadataOnly)) return yield* new Conflict({ message: 'Document changed while reading. Restart the inventory.' });
    return { sourceId, readWarning: r.read_warning, key: r.key, metadata: r.metadata, version: r.version, thread: r.thread, n: passage?.n ?? 0, title: r.title, kind: r.kind, author: r.author, to: r.sent_to,
      cc: r.copied_to, file: r.file, at: r.at?.toISOString() ?? null, trust: trustName(r.trust), unread: r.unread,
      attachments: (byParent.get(sourceId) ?? []).map(({ id, name }) => ({ id, name })),
      text: passage ? oneLine(weight.size ? snippet(passage.text, weight, LINE_CHARS) : passage.text, LINE_CHARS + 6) : '' };
  }), { concurrency: 1 });
  return {
    aliases: Object.fromEntries([...(yield* otherNames(page))].map(([label, name]) => [label.replace(/^[^:]*: /, ''), name])),
    total, order: q.order, page: q.page, pages: Math.max(1, Math.ceil(total / q.limit)), partly, words: counts, missing,
    snapshot, sources,
  };
});
