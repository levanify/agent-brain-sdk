import type { Question } from './suites.js';

export interface Row extends Question { ranked: string[]; weak: boolean; ms: number }
export function metrics({ gold, ranked, weak }: Row): Record<string, number> {
  const docs = [...new Set(ranked)];
  return scoreRanks({ positions: gold.map(id => docs.indexOf(id) + 1), weak });
}
export function scoreRanks({ positions, weak }: { positions: number[]; weak: boolean }): Record<string, number> {
  if (!positions.length) return { weakAbsent: Number(weak) };
  const ranks = positions.filter(Boolean);
  const hits = (k: number) => ranks.filter(r => r <= k).length;
  const discount = (r: number) => 1 / Math.log2(1 + r);
  const dcg = (rs: number[]) => rs.reduce((s, r) => s + (r <= 10 ? discount(r) : 0), 0);
  return {
    recall5: hits(5) / positions.length, recall10: hits(10) / positions.length, recall25: hits(25) / positions.length,
    all10: Number(hits(10) === positions.length), all25: Number(hits(25) === positions.length),
    rr10: hits(10) ? 1 / Math.min(...ranks) : 0,
    ndcg10: dcg(ranks) / dcg(positions.map((_, i) => i + 1)), weakPresent: Number(weak),
  };
}
export const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
export function summary(rows: Row[]) {
  const values = Map.groupBy(rows.flatMap(row => Object.entries(metrics(row))), ([key]) => key);
  const latency = rows.map(r => r.ms).sort((a, b) => a - b);
  return { n: rows.length, withGold: rows.filter(r => r.gold.length).length,
    ...Object.fromEntries([...values].map(([key, pairs]) => [key, +mean(pairs.map(([, x]) => x)).toFixed(4)])),
    p95ms: latency[Math.ceil(rows.length * .95) - 1] };
}

export interface Run { version: number; suite: string; split: string; fingerprint: string; rows: Row[] }
export function pair(before: Run, after: Run) {
  if (before.version !== 1 || after.version !== 1 || !before.fingerprint || before.fingerprint !== after.fingerprint ||
    before.suite !== after.suite || before.split !== after.split) throw new Error('Different datasets, protocols or splits');
  const byId = new Map(after.rows.map(row => [row.id, row]));
  if (!before.rows.length || before.rows.length !== after.rows.length || byId.size !== after.rows.length)
    throw new Error('Missing or duplicate results');
  return before.rows.map(row => {
    const other = byId.get(row.id);
    if (!other || row.kind !== other.kind || row.group !== other.group || row.query !== other.query ||
      JSON.stringify(row.gold) !== JSON.stringify(other.gold)) throw new Error('Unmatched question ' + row.id);
    byId.delete(row.id);
    return { id: row.id, kind: row.kind, group: row.group ?? row.id, a: metrics(row), b: metrics(other) };
  });
}

export type Reference = Omit<Run, 'rows'> & { ranks: Record<string, { positions: number[]; weak: boolean }> };
export function againstReference(ref: Reference, run: Run) {
  if (run.version !== 1 || run.version !== ref.version || !run.fingerprint || run.fingerprint !== ref.fingerprint ||
      run.suite !== ref.suite || run.split !== ref.split || !run.rows.length ||
      new Set(run.rows.map(r => r.id)).size !== run.rows.length || Object.keys(ref.ranks).length !== run.rows.length)
    throw new Error('Reference does not match this run');
  return run.rows.map(row => {
    const old = ref.ranks[row.id];
    if (!old || old.positions.length !== row.gold.length) throw new Error('Invalid reference ' + row.id);
    return { id: row.id, kind: row.kind, group: row.group ?? row.id, a: scoreRanks(old), b: metrics(row) };
  });
}

/** Paired percentile interval. Keep related handoff questions together when sampling. */
export function delta(pairs: ReturnType<typeof pair>, metric: string) {
  const items = pairs.filter(p => Object.hasOwn(p.a, metric));
  if (!items.length) throw new Error('No observations for ' + metric);
  const groups = [...Map.groupBy(items, p => p.group).values()].map(group => ({
    n: group.length, sum: group.reduce((s, p) => s + p.b[metric]! - p.a[metric]!, 0),
  }));
  let state = 617;
  const samples = Array.from({ length: 2000 }, () => {
    let sum = 0, count = 0;
    for (let i = 0; i < groups.length; i++) {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      const g = groups[Math.floor(state / 2 ** 32 * groups.length)]!;
      count += g.n;
      sum += g.sum;
    }
    return sum / count;
  }).sort((a, b) => a - b);
  const a = mean(items.map(p => p.a[metric]!)), b = mean(items.map(p => p.b[metric]!));
  const pp = (n: number) => +(100 * n).toFixed(2);
  return { n: items.length, groups: groups.length, before: pp(a), after: pp(b), delta: pp(b - a),
    low: pp(samples[49]!), high: pp(samples[1949]!),
    up: items.filter(p => p.b[metric]! > p.a[metric]!).length, down: items.filter(p => p.b[metric]! < p.a[metric]!).length };
}
