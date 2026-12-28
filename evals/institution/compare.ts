/** Paired retrieval only. Replay frozen rank/expand paths. Fetch real grouped responses.
 * Bill every use, including every inventory page, even if another question already paid. */
import { deepStrictEqual, ok } from 'node:assert/strict';
import { budgets, type Question } from '../decade/contract.js';
import { received } from '../decade/receipts.js';
import { directory, check, get, write, connect, type Study } from '../decade/store.js';
import { headers, withMcp, type Call } from '../portfolio/mcp.js';
import { hash } from '../scorecard/suites.js';
import { deferred, type Path, type Step } from './combine.js';
import { rosterQueue } from './roster.js';
import type { ResearchHeader } from '../../src/research.js';

const dir = directory(check(process.argv[2]));
const { brain } = await get<Study>(dir, 'operator');
const { prompts, fingerprint } = await get<{ prompts: Question[]; fingerprint: string }>(dir, 'questions');
const paths = await get<Path[]>(dir, 'paths');
const prior = await get<Call[]>(dir, 'retrieval-receipts');
const saved = new Map(prior.map((c) => [hash([c.tool, c.args]), c.result]));
const policies = ['single', 'batch', 'roster', 'later', 'linked'] as const;
type Charge = { ids: string[]; chars: number };
const panels: { id: string; arms: Charge[][] }[] = [];
const db = await connect(dir);
let live = 0;
try {
  await withMcp(db, brain, async (read, calls) => {
    const rows: ResearchHeader[] = [];
    const pages: Step[] = [];
    let snapshot: string | undefined;
    for (let page = 1; page <= 10; page++) {
      const req = { page, limit: 50, snapshot };
      const inv = await headers(read, req);
      const key = hash(['search', { ...req, all: true, metadataOnly: true }]);
      deepStrictEqual(saved.get(key), calls.at(-1)!.result);
      pages.push({ tool: 'search', key });
      rows.push(...inv.sources.map((h) => ({ ...h, id: h.sourceId })));
      if (page === inv.pages) break;
      ok(page < 10);
      snapshot = inv.snapshot;
    }
    const cache = new Map<string, Charge>();
    for (const q of prompts) {
      const path = (name: string) => paths.find((p) => p.policy === name && p.id === q.id)!.path;
      const frozen = deferred(path('rank'), path('expand'));
      deepStrictEqual(frozen.filter((s) => s.tool === 'search').slice(1), pages);
      const originals = frozen.flatMap((t) => (t.tool === 'open' ? [t.id] : []));
      const across = q.ask.startsWith('Across the mandate');
      const arms: Charge[][] = [];
      for (const arm of policies) {
        const route = across && arm !== 'single' && arm !== 'batch' ? rosterQueue(q.ask, rows, arm === 'linked') : [];
        let steps = frozen;
        if (route.length) {
          const keep = arm === 'roster' ? 8 : Math.min(path('rank').length - 1, 36);
          const queue = [...new Set([...originals.slice(0, keep), ...route, ...originals])].slice(keep, originals.length);
          steps = [...frozen.slice(0, keep + 1), ...pages, ...queue.map((id) => ({ tool: 'open' as const, id }))];
        }
        const charges: Charge[] = [];
        for (let i = 0; i < steps.length; ) {
          const step = steps[i++]!;
          if (step.tool === 'search' || arm === 'single') {
            const text = saved.get(step.tool === 'search' ? step.key : hash(['open', { id: step.id }]));
            ok(text, 'Unknown baseline receipt');
            charges.push({ ids: step.tool === 'search' ? [] : [step.id], chars: text.length });
          } else {
            const ids = [step.id];
            while (ids.length < 4 && steps[i]?.tool === 'open') ids.push((steps[i++] as { id: string }).id);
            const key = hash(ids);
            let cached = cache.get(key);
            if (!cached) {
              let data: unknown;
              const text = await read('open', { ids }, (d) => {
                data = d;
              });
              const delivered = [...received(ids, data).keys()];
              deepStrictEqual(delivered, ids);
              cached = { ids: delivered, chars: text.length };
              cache.set(key, cached);
            }
            charges.push(cached);
          }
        }
        const seen = charges.flatMap((c) => c.ids);
        deepStrictEqual(new Set(seen).size, originals.length);
        deepStrictEqual(seen.length, originals.length);
        if (arm === 'later' || arm === 'linked') deepStrictEqual(charges.slice(0, 10), arms[1]!.slice(0, 10));
        if (!route.length) deepStrictEqual(seen, originals);
        arms.push(charges);
      }
      panels.push({ id: q.id, arms });
      if (panels.length % 16 === 0) console.log(panels.length, calls.length);
    }
    live = calls.length;
    await write(dir, 'grouped-receipts', calls);
    await write(dir, 'grouped-paths', panels);
  });
} finally {
  await db.close();
}

const study = await get<Study>(dir, 'operator');
deepStrictEqual(study.fingerprint, fingerprint);
deepStrictEqual(study.keys.length, panels.length);
const results = panels.map(({ id, arms }) => {
  const k = study.keys.find((k) => k.question.id === id)!;
  return {
    id,
    group: k.group,
    family: k.family,
    required: k.required.length,
    arms: arms.map((arm) =>
      budgets.map((b) => {
        const slice = arm.slice(0, b),
          seen = new Set(slice.flatMap((s) => s.ids));
        const found = k.required.filter((id) => seen.has(id)).length;
        return {
          calls: slice.length,
          opened: seen.size,
          chars: slice.reduce((n, c) => n + c.chars, 0),
          found,
          complete: found === k.required.length,
        };
      }),
    ),
  };
});
const stats = policies.flatMap((policy, i) =>
  budgets.map((budget, b) => {
    const summarize = (rs: typeof results) => {
      const metric = (row: (typeof rs)[number], index = i) => row.arms[index]![b]!;
      const average = (fn: (r: (typeof rs)[number]) => number) =>
        +(rs.reduce((sum, r) => sum + fn(r), 0) / rs.length).toFixed(2);
      const base = i > 1 ? 1 : 0;
      return {
        n: rs.length,
        complete: rs.filter((r) => metric(r).complete).length,
        up: rs.filter((r) => metric(r).complete && !metric(r, base).complete).length,
        down: rs.filter((r) => !metric(r).complete && metric(r, base).complete).length,
        evidencePct: average((r) => (100 * metric(r).found) / r.required),
        calls: average((r) => metric(r).calls),
        originals: average((r) => metric(r).opened),
        chars: average((r) => metric(r).chars),
      };
    };
    return {
      policy,
      budget,
      all: summarize(results),
      firm: summarize(results.filter((r) => r.group === 'Council')),
      markets: summarize(results.filter((r) => r.group !== 'Council')),
      families: Object.fromEntries([...Map.groupBy(results, (r) => r.family)].map(([k, rs]) => [k, summarize(rs)])),
    };
  }),
);
await write(dir, 'roster-results', { fingerprint, baselineRequests: prior.length, live, policies, budgets, stats, results });
for (const s of stats)
  console.log(s.policy, s.budget, s.all.complete, s.firm.complete, s.firm.evidencePct, s.all.down, s.all.chars);
