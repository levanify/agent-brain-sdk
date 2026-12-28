import { deepStrictEqual, ok } from 'node:assert/strict';
import { budgets } from '../decade/contract.js';
import { directory, get, write, type Study } from '../decade/store.js';
import type { Call } from '../portfolio/mcp.js';

export type Step = { tool: 'open'; id: string } | { tool: 'search'; key: string };
export type Path = { policy: string; id: string; path: Step[] };
/** The deferred arm prepends the full ranked list to the previously measured expansion.
 * Every operation refers to a recorded MCP reply. Pay for inventory, skip repeated opens.
 */
export function deferred(ranked: Step[], expanded: Step[]) {
  deepStrictEqual(ranked.slice(0, 10), expanded.slice(0, 10));
  const path = [...ranked];
  const seen = new Set(path.flatMap((t) => (t.tool === 'open' ? [t.id] : [])));
  for (const step of expanded.slice(10)) {
    if (path.length >= 100) break;
    if (step.tool === 'open') {
      if (seen.has(step.id)) continue;
      seen.add(step.id);
    }
    path.push(step);
  }
  return path;
}

export async function combine(label: string) {
  const dir = directory(label);
  const paths = await get<Path[]>(dir, 'paths');
  const calls = await get<Call[]>(dir, 'retrieval-receipts');
  const available = new Set(calls.filter((c) => c.tool === 'open').map((c) => String(c.args.id)));
  const arms = ['rank', 'expand', 'defer'];
  const panels = paths
    .filter((p) => p.policy === 'rank')
    .map((p) => {
      const other = paths.find((r) => r.id === p.id && r.policy === 'expand')!;
      const trials = [p.path, other.path, deferred(p.path, other.path)];
      for (const t of trials) ok(t.every((step) => step.tool === 'search' || available.has(step.id)));
      return { id: p.id, trials };
    });
  const { fingerprint, keys } = await get<Study>(dir, 'operator');
  const rows = panels.map((p) => {
    const key = keys.find((k) => k.question.id === p.id)!;
    return {
      id: p.id,
      group: key.group,
      family: key.family,
      required: key.required.length,
      results: p.trials.map((path) =>
        budgets.map((b) => {
          const read = path.slice(0, b);
          const seen = new Set(read.flatMap((t) => (t.tool === 'open' ? [t.id] : [])));
          return { calls: read.length, found: key.required.filter((id) => seen.has(id)).length };
        }),
      ),
    };
  });
  const stats = arms.flatMap((policy, i) =>
    budgets.map((budget, b) => {
      const summarize = (rs: typeof rows) => {
        const found = (j: number, k: number) => rs[j]!.results[k]![b]!.found;
        const full = (j: number, k: number) => found(j, k) === rs[j]!.required;
        const average = (metric: (j: number) => number) =>
          +(rs.reduce((a, _, j) => a + metric(j), 0) / rs.length).toFixed(2);
        return {
          n: rs.length,
          complete: rs.filter((_, j) => full(j, i)).length,
          feasible: rs.filter((r) => r.required + 1 <= budget).length,
          up: rs.filter((_, j) => !full(j, 0) && full(j, i)).length,
          down: rs.filter((_, j) => full(j, 0) && !full(j, i)).length,
          evidencePct: average((j) => (100 * found(j, i)) / rs[j]!.required),
          meanCalls: average((j) => rs[j]!.results[i]![b]!.calls),
        };
      };
      return {
        policy,
        budget,
        all: summarize(rows),
        council: summarize(rows.filter((r) => r.group === 'Council')),
        markets: summarize(rows.filter((r) => r.group !== 'Council')),
        byFamily: Object.fromEntries([...Map.groupBy(rows, (r) => r.family)].map(([k, rs]) => [k, summarize(rs)])),
      };
    }),
  );
  await write(dir, 'combined', { fingerprint, arms, budgets, liveCalls: calls.length, stats, rows });
  for (const row of stats)
    console.log(
      row.policy,
      row.budget,
      row.all.complete,
      row.council.complete,
      row.all.up,
      row.all.down,
      row.all.evidencePct,
      row.all.meanCalls,
    );
}
