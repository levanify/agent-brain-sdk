/** Query the real MCP server and compare two evidence selection policies at identical document cutoffs. */
import { mkdir, writeFile } from 'node:fs/promises';
import { z } from 'zod';
import { createBrain, openDb } from '../../src/index.js';
import { bench } from '../bench.js';
import { benchmarkDatabase } from '../database.js';
import { bulk } from '../portfolio/load.js';
import { headers, withMcp } from '../portfolio/mcp.js';
import { ever, hash } from '../scorecard/suites.js';
import { metrics } from '../scorecard/metrics.js';
import { reader } from './follow.js';
import { timeline } from './context.js';

const [folder, split, label, topic = split === 'dev' ? '01' : '02'] = process.argv.slice(2);
if ((topic === '01') !== (split === 'dev') || !folder || !label || !/^[\w-]+$/.test(label) || (split !== 'dev' && split !== 'test') || process.env.AGENT_BRAIN_EMBED)
  throw new Error('Use ever.ts DATA/ever dev|test NEW_LABEL [TOPIC] without an embedding service');
const runs = new URL('runs/', import.meta.url);
await mkdir(runs, { recursive: true });
const dir = new URL(label + '/', runs);
await mkdir(dir, { mode: 0o700 });
const input = await ever(folder, split, topic);
const db = await openDb(await benchmarkDatabase());
const save = async (name: string, data: unknown) =>
  writeFile(new URL(name + '.json', dir), JSON.stringify(data, null, 2), { flag: 'wx', mode: 0o600 });
try {
  const { brain } = await createBrain(db, bench, { name: 'Conversation review' });
  await bulk(db, brain.id, input.docs);
  await db.admin.query('analyze sources');
  await withMcp(db, brain.id, async (read, calls) => {
    const titles = new Map<string, string>();
    const first = await headers(read, { limit: 50 });
    for (let page = 1; page <= first.pages; page++) {
      const batch = page === 1 ? first : await headers(read, { page, limit: 50, snapshot: first.snapshot });
      for (const d of batch.sources) titles.set(d.sourceId, d.title);
    }
    const names = new Set(titles.values());
    if (titles.size !== input.docs.length || input.docs.some(d => !names.has(d.key)) ||
      input.questions.some(q => q.gold.some(t => !names.has(t)))) throw new Error('Incomplete inventory');
    const follow = reader(read, titles);
    const expand = timeline([...names]);
    const rows = [];
    for (const q of input.questions) {
      let raw: unknown;
      await read('search', { query: q.query }, value => { raw = value; });
      const result = z.object({ kind: z.literal('ranked'), sources: z.array(z.object({ sourceId: z.string() })) }).parse(raw);
      const direct = [...new Set(result.sources.map(s => {
        const title = titles.get(s.sourceId);
        if (!title) throw new Error('Unknown source');
        return title;
      }))].slice(0, 25);
      const adjacent = expand(direct);
      const guarded = [...new Set([...direct.slice(0, 10), ...adjacent, ...direct])].slice(0, direct.length);
      const start = calls.length;
      const extra = await follow(q.query, direct, guarded);
      const lookup = calls.slice(start);
      rows.push({ ...q, direct, adjacent, ...extra, ms: calls[start - 1]!.ms,
        extraCalls: lookup.length, extraChars: lookup.reduce((n, c) => n + c.result.length, 0),
        extraMs: lookup.reduce((n, c) => n + c.ms, 0) });
      if (rows.length % 50 === 0) console.error(split, rows.length);
    }
    await save('private', rows);
    const setup = calls.slice(0, first.pages);
    const info = { docs: titles.size, questions: rows.length, inventoryCalls: setup.length,
      inventoryMs: setup.reduce((n, c) => n + c.ms, 0), searchCalls: calls.filter(c => c.tool === 'search').length - setup.length,
      opens: calls.filter(c => c.tool === 'open').length, topic,
      followed: rows.filter(r => r.extraCalls).length, extraCalls: rows.reduce((n, r) => n + r.extraCalls, 0),
      extraMs: rows.reduce((n, r) => n + r.extraMs, 0), extraChars: rows.reduce((n, r) => n + r.extraChars, 0) };
    await save('cost', info);
    for (const policy of ['direct', 'adjacent', 'first', 'trace'] as const) {
      await save(policy, { version: 1, suite: 'ever', split, fingerprint: hash(input), protocol: 'group-day-mcp-v1',
        variant: policy, rows: rows.map(q => {
          const ranked = q[policy];
          const m = metrics({ ...q, weak: false, ranked });
          const best = q.gold.map(t => ranked.indexOf(t)).filter(n => n >= 0);
          return { id: hash(q.id), group: hash(q.id), kind: q.kind,
            values: { any10: Number(best.some(n => n < 10)), all10: m.all10, recall10: m.recall10,
              all25: m.all25, recall25: m.recall25 }, size: q.gold.length };
        }) });
    }
    console.log(info);
  });
} finally { await db.close(); }
