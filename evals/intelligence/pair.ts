/** Paired, case-level regression checks. Reports contain no questions, messages or answers. */
import { z } from 'zod';
import { delta } from '../scorecard/metrics.js';

const id = z.string().regex(/^[a-zA-Z0-9_.-]+$/);
const values = z.record(id, z.number().min(0).max(1));
export const runSchema = z.object({
  version: z.literal(1), suite: id, split: z.enum(['dev', 'test']), protocol: id, variant: id,
  fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
  rows: z.array(z.object({ id, group: id, kind: id, size: z.number().int().positive(), values }).strict()).min(1),
}).strict();
export type Run = z.output<typeof runSchema>;
const fields = (values: Record<string, number>) => Object.keys(values).sort().join(',');
export function compare(before: unknown, after: unknown, primary: string, protect: string[]) {
  const a = runSchema.parse(before), b = runSchema.parse(after);
  for (const key of ['suite', 'split', 'protocol', 'fingerprint'] as const)
    if (a[key] !== b[key]) throw new Error('Incompatible ' + key);
  const other = new Map(b.rows.map(r => [r.id, r]));
  const names = fields(a.rows[0]!.values).split(',');
  if (!primary || ![primary, ...protect].every(k => names.includes(k))) throw new Error('Unknown measure');
  if (other.size !== b.rows.length || a.rows.length !== b.rows.length) throw new Error('Missing or duplicate rows');
  const pairs = a.rows.map(r => {
    const s = other.get(r.id);
    if (!s || r.kind !== s.kind || r.group !== s.group || r.size !== s.size ||
      fields(r.values) !== names.join(',') || fields(s.values) !== names.join(',')) throw new Error('Mismatched row ' + r.id);
    other.delete(r.id);
    return { id: r.id, kind: r.kind, group: r.group, a: r.values, b: s.values };
  });
  const summarize = (rows: typeof pairs) => ({
    count: rows.length,
    measures: Object.fromEntries(names.map(k => [k, delta(rows, k)])),
  });
  const overall = summarize(pairs);
  const slices = Object.fromEntries([...Map.groupBy(pairs, p => p.kind)].map(([k, rs]) => [k, summarize(rs)]));
  const guards = [...new Set([primary, ...protect])];
  const drops = [ ['overall', overall] as const, ...Object.entries(slices) ].flatMap(([kind, stats]) =>
    guards.filter(key => stats.measures[key]!.delta < 0).map(key => kind + '/' + key));
  // Enforce per-slice guardrails even when a macro average would hide a regression.
  const main = overall.measures[primary]!;
  const verdict = drops.length ? 'regression' : main.groups < 5 || main.low <= 0 ? 'inconclusive'
    : a.split === 'test' ? 'confirmation-gain' : 'development-gain';
  const losses = Object.fromEntries(guards.map(k => [k, pairs.filter(p => p.b[k]! < p.a[k]!).map(p => p.id)]));
  return { suite: a.suite, split: a.split, fingerprint: a.fingerprint, protocol: a.protocol, before: a.variant,
    after: b.variant, primary, protect, verdict, drops, overall, slices, losses };
}
