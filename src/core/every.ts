/**
 * Everything that fits, and not only the best of it: for "which", "how many" and "all of them". It counts, gives a page
 * at a time, and says what it could not look at. A search that shows ten and says nothing more reads like a full list.
 */
import type { z } from 'zod';
import type { EveryInput, Everything, SourceId } from '../types.js';
import { written } from './dates.js';
import type { BrainSql } from './db.js';
import { mentioned } from './entities.js';
import { behind, COMMON, holding, loadPassages, named, scopeOf } from './search.js';
import { otherNames } from './labels.js';
import { oneLine, snippet, words } from './text.js';

const LINE_CHARS = 200;

export async function everything(sql: BrainSql, q: z.output<typeof EveryInput>): Promise<Everything> {
  const { after, before, ...rest } = q;
  const scope = await scopeOf(sql, rest, true);
  const missing: string[] = [];
  let ids = scope.sources ? [...scope.sources] : (await sql.query<{ id: SourceId }>('select id from sources where brain_id = $1 and replaced_by is null and not to_screen', [sql.brainId])).rows.map((r) => r.id);
  let partly = 0;
  let weight = new Map<string, number>();
  const ways = q.query.split(/\s+OR\s+|\|/).map((w) => words(w)).filter((w) => w.length);
  const asked = [...new Set(ways.flat())];
  let counts: Everything['words'] = [];
  if (asked.length) {
    // What is known under several names is found by each of them.
    const things = named(q.query, await mentioned(sql, q.query, [], 8));
    const wanted = [...ways];
    for (const e of things) {
      const names = [e, ...await behind(sql, [e.id])].flatMap((x) => [x.name, ...x.names]).map((n) => words(n)).filter((n) => n.length);
      const typed = new Set(names.filter((n) => n.every((w) => asked.includes(w))).flat());
      for (const way of ways) if ([...typed].some((w) => way.includes(w))) for (const n of names) wanted.push([...way.filter((w) => !typed.has(w)), ...n]);
    }
    const found = await holding(sql, [...new Set(wanted.flat())], new Set(ids));
    weight = found.weight;
    // Shown as they were typed, and not as the index cuts them.
    const typed = new Map(q.query.split(/[^\p{L}\p{N}]+/u).flatMap((t) => words(t).map((w) => [w, t.toLowerCase()] as const)));
    counts = asked.map((word) => ({ word: typed.get(word) ?? word, sources: [...found.held.values()].filter((held) => held.has(word)).length }));
    const fits = (held: Set<string>) => wanted.some((all) => all.every((w) => held.has(w)));
    ids = [...found.held].filter(([, held]) => fits(held)).map(([id]) => id);
    partly = found.held.size - ids.length;
    if (found.cut) missing.push(`Some of these words are in more than ${COMMON} documents, so not all were looked at.`);
  }
  let rows = (await sql.query<{ id: SourceId; at: Date | null; unread: boolean }>(
    `select s.id, ${written('s')} as at, s.unread is not null or s.to_read as unread from unnest($2::text[]) x(id) cross join lateral (select * from sources s where s.brain_id = $1 and s.id = x.id offset 0) s order by 2 desc nulls last, s.id`, [sql.brainId, ids])).rows;
  if (after || before) {
    const undated = rows.filter((r) => r.at === null).length;
    if (undated) missing.push(`${undated} more fit but show no date.`);
    rows = rows.filter((r) => r.at !== null && (!after || r.at >= after) && (!before || r.at < before));
  }
  const state = (await sql.query<{ unread: number; unlabelled: number }>(
    `select count(*) filter (where unread is not null or to_read)::int as unread, count(*) filter (where labelled_at is null and organised_at is null and unread is null)::int as unlabelled from sources where brain_id = $1 and replaced_by is null and not to_screen`, [sql.brainId])).rows[0]!;
  if (asked.length && state.unread) missing.push(`${state.unread} files of this brain have no text that could be read, and are found by their names only.`);
  if (q.about && state.unlabelled) missing.push(`${state.unlabelled} documents are not labelled yet, so they are not here even if they name this.`);
  if (scope.unknown.length) missing.push(`${scope.unknown.map((n) => `"${oneLine(n, 100)}"`).join(' and ')} is not a name this brain knows, so these are the documents that hold its words. Others may use another name for it.`);
  if (scope.maybe.length) missing.push(`What names only ${scope.maybe.map((e) => `"${e.name}"`).join(', ')} is not here. That may be the same thing, and an owner has yet to say so.`);

  const page = rows.slice((q.page - 1) * q.limit, q.page * q.limit).map((r) => r.id);
  const best = asked.length ? await holding(sql, asked, new Set(page), true) : null;
  const first = (id: SourceId) => best?.parts.get(id) ?? 0;
  const shown = await loadPassages(sql, page.map((id) => `${id}#${first(id)}` as const));
  return {
    aliases: Object.fromEntries([...await otherNames(sql, page)].map(([label, name]) => [label.replace(/^[^:]*: /, ''), name])),
    total: rows.length, page: q.page, pages: Math.max(1, Math.ceil(rows.length / q.limit)), partly, words: counts, missing,
    sources: shown.map(({ sourceId, n, title, kind, author, file, at, trust, text }) => ({ sourceId, n, title, kind, author, file, at, trust, text: oneLine(weight.size ? snippet(text, weight, LINE_CHARS) : text, LINE_CHARS + 6) })),
  };
}
