/** Retrieval diagnostic only. Freeze paths before consulting the scoring keys. */
import { z } from 'zod';
import { headers, withMcp, type ReadTool } from '../portfolio/mcp.js';
import { budgets, type Question } from '../decade/contract.js';
import { check, connect, directory, get, write, type Study } from '../decade/store.js';
import { hash } from '../scorecard/suites.js';
const dir = directory(check(process.argv[2]));
const { prompts } = await get<{ prompts: Question[] }>(dir, 'questions');
const { brain } = await get<Study>(dir, 'operator');
const db = await connect(dir);
type Step = { tool: 'open'; id: string } | { tool: 'search'; key: string };
const ranked = z.object({ kind: z.literal('ranked'), sources: z.array(z.object({ sourceId: z.string() })) });
const words = (str: string) =>
  new Set((str.toLowerCase().match(/[\p{L}\d]+/gu) ?? []).filter((w) => w.length > 2).map((w) => w.replace(/s$/, '')));
const paths = await (async () => {
  try {
    return await withMcp(db, brain, async (read, calls) => {
      const cache = new Map<string, { text: string; structured: unknown }>();
      const invoke: ReadTool = async (tool, args, cb) => {
        const key = hash([tool, args]);
        let response = cache.get(key);
        if (!response) {
          let structured: unknown;
          const text = await read(tool, args, (s) => {
            structured = s;
          });
          if (!structured) throw new Error('Missing tool response');
          response = { text, structured };
          cache.set(key, response);
        }
        cb?.(response.structured);
        return response.text;
      };
      const panels = [];
      for (const [i, q] of prompts.entries()) {
        let data: unknown;
        const args = { query: q.ask, limit: 50 };
        await invoke('search', args, (s) => {
          data = s;
        });
        const ids = [...new Set(ranked.parse(data).sources.map((s) => s.sourceId))];
        for (const expand of [false, true]) {
          const path: Step[] = [{ tool: 'search', key: hash(['search', args]) }];
          const seen = new Set<string>();
          async function open(id: string) {
            if (seen.has(id) || path.length >= 100) return;
            await invoke('open', { id });
            seen.add(id);
            path.push({ tool: 'open', id });
          }
          for (const id of ids.slice(0, expand ? 9 : 100)) await open(id);
          if (expand) {
            const pool = [];
            const terms = words(q.ask);
            let snapshot: string | undefined;
            for (let page = 1; page <= 10; page++) {
              const request = { page, limit: 50, snapshot };
              const inventory = await headers(invoke, request);
              path.push({ tool: 'search', key: hash(['search', { ...request, all: true, metadataOnly: true }]) });
              for (const h of inventory.sources) {
                const parts = words(h.title + ' ' + (h.author ?? ''));
                const score = [...parts].filter((w) => terms.has(w)).length;
                for (const id of h.attachments.length ? h.attachments : [h.sourceId]) pool.push({ id, score });
              }
              if (page === inventory.pages) break;
              if (page === 10) throw new Error('Too many pages');
              snapshot = inventory.snapshot;
            }
            for (const { id } of pool.sort((a, b) => b.score - a.score)) await open(id);
          }
          panels.push({ id: q.id, policy: expand ? 'expand' : 'rank', path });
        }
        if ((i + 1) % 16 === 0) console.log(i + 1, calls.length);
      }
      await write(dir, 'retrieval-receipts', calls);
      await write(dir, 'paths', panels);
      return panels;
    });
  } finally {
    await db.close();
  }
})();
const { fingerprint, keys } = await get<Study>(dir, 'operator');
const report = [];
for (const policy of ['rank', 'expand'])
  for (const budget of budgets) {
    const rows = keys.map((k) => {
      const path = paths.find((p) => p.id === k.question.id && p.policy === policy)!.path.slice(0, budget);
      const seen = new Set(path.flatMap((t) => (t.tool === 'open' ? [t.id] : [])));
      const count = k.required.filter((id) => seen.has(id)).length;
      return { id: k.question.id, group: k.group, family: k.family, calls: path.length, total: k.required.length, count };
    });
    const stats = (rs: typeof rows) => ({
      n: rs.length,
      complete: rs.filter((r) => r.count === r.total).length,
      evidencePct: +((100 * rs.reduce((s, r) => s + r.count / r.total, 0)) / rs.length).toFixed(2),
      averageCalls: +(rs.reduce((s, r) => s + r.calls, 0) / rs.length).toFixed(2),
    });
    report.push({
      policy,
      budget,
      all: stats(rows),
      council: stats(rows.filter((t) => t.group === 'Council')),
      market: stats(rows.filter((t) => t.group !== 'Council')),
      byFamily: Object.fromEntries([...Map.groupBy(rows, (t) => t.family)].map(([k, v]) => [k, stats(v)])),
      rows,
    });
  }
await write(dir, 'coverage', { fingerprint, report });
for (const r of report) console.log(r.policy, r.budget, r.all.complete, r.council.complete, r.all.evidencePct);
