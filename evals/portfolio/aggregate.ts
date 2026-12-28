/** Only publish statistics, never third-party questions, document ids, search text or payroll data. */
import { readFile, readdir } from 'node:fs/promises';
import { delta, mean, metrics, type Row } from '../scorecard/metrics.js';
import { root } from './paths.js';
import { preserve } from './policy.js';

const get = async <T>(path: string): Promise<T> => JSON.parse(await readFile(new URL(path, root), 'utf8')) as T;
const pct = (n: number) => +(100 * n).toFixed(2);
type Saved = {
  record: {
    name: string;
    calls: number;
    hash: string;
    docs: number;
    n: number;
    depth?: number;
    results: Record<string, Record<string, number>>;
  };
  runs: Record<'base' | 'twoHop' | 'phrase' | 'follow', Row[]>;
};
type Scores = { overlap?: number; sensitive?: boolean; complete?: boolean };
type Diagnostic = { name: string; count: number; results: Record<'base3' | 'phrase3' | 'base10' | 'phrase10', Scores>[] };
const batches = process.argv.slice(2);
if (!batches.length || batches.some((b) => !/^\w[-\w]*$/.test(b))) throw new Error('aggregate.ts LABEL [LABEL ...]');
const comparisons = [];
for (const label of batches) {
  for (const file of (await readdir(new URL(label + '/', root))).sort()) {
    const { record, runs } = await get<Saved>(label + '/' + file);
    const { name, calls, hash, docs, n, results } = record;
    const depth = record.depth ?? (label === 'measure' ? 3 : 5);
    if (runs.base.length !== n || !n) throw new Error('Incomplete collection');
    if (results.base!.coverage10 !== undefined) {
      comparisons.push({ name, depth, calls, hash, docs, n, coverage: results });
      continue;
    }
    const stats = (variant: keyof typeof runs, keep = false) => {
      const pairs = runs.base.map((base, i) => {
        const other = runs[variant][i]!;
        if (other.id !== base.id) throw new Error('Unmatched rankings');
        const score = (r: Row) => {
          const s = metrics(r);
          if (r.gold.length) s.all18 = Number(r.gold.every((id) => r.ranked.slice(0, 18).includes(id)));
          return s;
        };
        return {
          id: base.id,
          group: base.group ?? base.id,
          kind: base.kind,
          a: score(base),
          b: score(keep ? { ...base, ranked: preserve(base.ranked, other.ranked) } : other),
        };
      });
      const { before, after, low, high, up, down } = delta(pairs, keep ? 'all18' : 'all10');
      return { before, after, low, high, up, down };
    };
    const ranks = ['base', 'phrase', 'follow', 'twoHop']
      .map((arm) => results[arm]!)
      .map((s) => [pct(s.recall10!), pct(s.all10!), pct(s.all25!), pct(s.ndcg10!)]);
    comparisons.push({
      name,
      depth,
      calls,
      hash,
      docs,
      n,
      withGold: results.base!.withGold,
      ranks,
      phrase: stats('phrase'),
      twoHop: stats('twoHop'),
      preserve18: stats('twoHop', true),
    });
  }
}
const diagnostics = [];
for (const name of ['links', 'planted', 'corners', 'every', 'longmem', 'gate', 'group']) {
  const { count, results } = await get<Diagnostic>('diagnostics/' + name + '.json');
  const field = name === 'gate' ? 'sensitive' : name === 'longmem' ? 'complete' : 'overlap';
  const rows = results.filter((r) => r.base3[field] !== undefined);
  if (!rows.length) throw new Error('No diagnostics for ' + name);
  const score = (arm: keyof Diagnostic['results'][number]) => pct(mean(rows.map((r) => Number(r[arm][field]))));
  diagnostics.push({
    name,
    inputs: count,
    n: results.length,
    scored: rows.length,
    field,
    base3: score('base3'),
    phrase3: score('phrase3'),
    base10: score('base10'),
    phrase10: score('phrase10'),
  });
}
console.log(
  JSON.stringify(
    {
      order: ['base', 'phrase', 'follow', 'twoHop'],
      columns: ['recall10', 'all10', 'all25', 'ndcg10'],
      units: 'Percent. Low and high describe the paired change in percentage points.',
      inputs: await get<unknown>('inputs.json'),
      comparisons,
      diagnostics,
    },
    null,
    2,
  ),
);
