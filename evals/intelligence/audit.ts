/** Replay the original headings experiment while protecting the first ten results. No extra oracle lookups. */
import { readFile, writeFile } from 'node:fs/promises';
import { hash } from '../scorecard/suites.js';
import { metrics } from '../scorecard/metrics.js';
import { compare, runSchema } from './pair.js';

const label = process.argv[2];
if (!label || !/^[\w-]+$/.test(label)) throw new Error('Use audit.ts LABEL');
const root = new URL('runs/' + label + '/', import.meta.url);
const get = async (name: string): Promise<unknown> => JSON.parse(await readFile(new URL(name + '.json', root), 'utf8'));
const direct = runSchema.parse(await get('direct'));
const adjacent = runSchema.parse(await get('adjacent'));
const rows = await get('private') as { id: string; query: string; kind: string; gold: string[]; direct: string[]; adjacent: string[] }[];
const guarded = { ...direct, variant: 'guarded', rows: direct.rows.map((r, i) => {
  const q = rows[i]!;
  if (hash(q.id) !== r.id || r.size !== q.gold.length || q.direct.length !== q.adjacent.length) throw new Error('Incorrect replay row');
  const ranked = [...new Set([...q.direct.slice(0, 10), ...q.adjacent, ...q.direct])].slice(0, q.direct.length);
  const m = metrics({ ...q, query: '', weak: false, ms: 0, ranked });
  return { ...r, values: { ...r.values, recall25: m.recall25!, all25: m.all25! } };
}) };
const dimensions = (rs: typeof rows) => {
  const feasible = rs.filter(q => q.gold.length <= 10);
  const located = rs.filter(q => q.gold.some(t => q.direct.slice(0, 10).includes(t)));
  const complete = feasible.filter(q => q.gold.every(t => q.direct.slice(0, 10).includes(t)));
  const below = feasible.filter(q => q.gold.every(t => q.direct.includes(t)));
  const missing = rs.flatMap(q => q.gold.filter(t => !q.direct.slice(0, 10).includes(t)).map(t => {
    const days = q.direct.slice(0, 10).filter(x => x.slice(10) === t.slice(10));
    return Math.min(...days.map(x => Math.abs(Date.parse(x.slice(0, 10)) - Date.parse(t.slice(0, 10))) / 86400000));
  }));
  return { n: rs.length, any10: located.length, complete10: complete.length, impossible10: rs.length - feasible.length,
    recoveredBy25: below.length - complete.length, feasibleStillMissingAt25: feasible.length - below.length,
    missingDays: missing.length, withinThreeCalendarDays: missing.filter(n => n <= 3).length };
};
// Diagnostic only. Find separate annotated episodes after ranking, without passing any reference to the reader.
function episodes(items: typeof rows) {
  let count = 0, both10 = 0, both25 = 0, firstOnly10 = 0, lastOnly10 = 0;
  for (const row of items) {
    const windows: string[][] = [];
    for (const group of Map.groupBy(row.gold, t => t.slice(10)).values()) {
      let last = -Infinity;
      for (const t of group.toSorted()) {
        const day = Date.parse(t.slice(0, 10)) / 86400000;
        if (day - last > 7) windows.push([]);
        windows.at(-1)!.push(t);
        last = day;
      }
    }
    if (windows.length < 2) continue;
    count++;
    windows.sort((a, b) => a[0]!.localeCompare(b[0]!));
    const hit = (w: string[], k: number) => w.some(t => row.direct.slice(0, k).includes(t));
    const first = windows[0]!, last = windows.at(-1)!;
    if (hit(first, 10) && hit(last, 10)) both10++;
    else if (hit(first, 10)) firstOnly10++;
    else if (hit(last, 10)) lastOnly10++;
    if (hit(first, 25) && hit(last, 25)) both25++;
  }
  return { items: items.length, distinctWindows: count, both10, both25, firstOnly10, lastOnly10 };
}
const multi = rows.filter(q => q.kind === 'F_MH');
const anonymous = (q: typeof multi[number]) => /\b(?:colleague|person responsible|responsible person|responsible for)\b/i.test(q.query);
const guards = ['any10', 'all10', 'recall25', 'all25'];
await writeFile(new URL('guarded.json', root), JSON.stringify(guarded, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ cost: await get('cost'), total: dimensions(rows),
  multiHop: { indirect: episodes(multi.filter(anonymous)), other: episodes(multi.filter(q => !anonymous(q))) },
  strata: Object.fromEntries([...Map.groupBy(rows, r => r.kind)].map(([k, rs]) => [k, dimensions(rs)])),
  adjacent: compare(direct, adjacent, 'recall10', guards),
  guarded: compare(direct, guarded, 'recall25', ['any10', 'all10', 'recall10', 'all25']),
}, null, 2));
