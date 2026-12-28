/** Compare only matched inputs. Different measures stay in separate rows. */
import { readFile } from 'node:fs/promises';
import { z } from 'zod';

const percent = z.number().min(0).max(100);
const comparison = z.object({
  name: z.string().regex(/^[\w-]+$/), depth: z.number().int(), hash: z.string().min(1),
  docs: z.number().int().positive(), n: z.number().int().positive(),
  withGold: z.number().int().positive().optional(),
  ranks: z.array(z.array(percent)).optional(),
  coverage: z.object({ base: z.object({ coverage10: percent }) }).optional(),
});
const report = z.object({
  order: z.tuple([z.literal('base'), z.literal('phrase'), z.literal('follow'), z.literal('twoHop')]),
  columns: z.tuple([z.literal('recall10'), z.literal('all10'), z.literal('all25'), z.literal('ndcg10')]),
  comparisons: z.array(comparison).min(1),
});
async function load(path: string) {
  const rows = new Map<string, z.output<typeof comparison>>();
  for (const row of report.parse(JSON.parse(await readFile(path, 'utf8'))).comparisons) {
    const key = row.name + '/' + row.depth;
    if (rows.has(key)) throw new Error('Duplicate suite ' + key);
    rows.set(key, row);
  }
  return rows;
}
const [before, after, strict] = process.argv.slice(2);
if (!before || !after || (strict && strict !== '--fail-on-drop'))
  throw new Error('compare.ts PRIOR.json CURRENT.json [--fail-on-drop]');
const prior = await load(before);
const current = await load(after);
const lines = ['| Suite / depth | Measure at 10 | Scored | Prior % | Current % | Change (pp) |',
  '|---|---|---:|---:|---:|---:|'];
let losses = 0;
for (const key of new Set([...prior.keys(), ...current.keys()])) {
  const a = prior.get(key), b = current.get(key);
  if (!a || !b || a.hash !== b.hash || a.n !== b.n || a.docs !== b.docs || a.withGold !== b.withGold)
    throw new Error('Missing or changed inputs for ' + key);
  const get = (row: typeof a) => row.withGold ? row.ranks?.[0]?.[1] : row.coverage?.base.coverage10;
  const left = get(a), right = get(b);
  if (left === undefined || right === undefined) throw new Error('No comparable metric for ' + key);
  if (right < left) losses++;
  lines.push(['', key, a.withGold ? 'All evidence' : 'Mean coverage', a.withGold ?? a.n, left.toFixed(2),
    right.toFixed(2), (right - left).toFixed(2), ''].join(' | ').trim());
}
console.log(lines.join('\n'));
if (strict && losses) process.exitCode = 1;
