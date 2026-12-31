import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { createBrain, openDb, Brain } from '../../src/index.js';
import { passages, sha } from '../../src/rules/text.js';
import { bench } from '../bench.js';
import { available } from '../synthesis/case.js';
import { delta, metrics, summary, type Row } from '../scorecard/metrics.js';
import { hash } from '../scorecard/suites.js';
import { suite } from './suites.js';
import { bulk, fixtureId } from './load.js';
import { withMcp } from './mcp.js';
import { policies } from './policy.js';
import { root, dbUrl } from './paths.js';

const [data, ...suites] = process.argv.slice(2);
if (!data || !suites.length) throw new Error('measure.ts DATA_DIR SUITE ...');
const version = process.env.POLICY_LABEL ?? 'measure';
if (!/^[a-zA-Z0-9_-]+$/.test(version)) throw new Error('Invalid policy label');
const depth = Number(process.env.POLICY_DEPTH ?? 5);
if (![3, 5].includes(depth)) throw new Error('POLICY_DEPTH must be 3 or 5');
const policy = hash([depth, await readFile(new URL('policy.ts', import.meta.url), 'utf8')]);
const out = new URL(version + '/', root);
await mkdir(out, { recursive: true, mode: 0o700 });
const db = await openDb(dbUrl);
try {
  for (const name of suites)
    try {
      const input = await suite(name, data);
      const { docs, questions, tasks } = input;
      const keys = new Set(docs.map((d) => d.key));
      if (keys.size !== docs.length || questions.some((q) => q.gold.some((id) => !keys.has(id))))
        throw new Error('Unresolved references or duplicates');
      const caller = await createBrain(db, bench, { name: 'Measurement ' + name });
      const brain = new Brain(db, { organiser: null, embedder: null }, caller);
      const ids = new Map<string, string>();
      const short = [];
      for (const d of docs) {
        if (passages(d.text).length > 60 || name === 'harbour') {
          const r = await brain.feed(d);
          if (!r.id) throw new Error('Missing source');
          ids.set(r.id, d.key);
        } else {
          short.push(d);
          ids.set(fixtureId(d.key), d.key);
        }
      }
      await bulk(db, caller.brain.id, short);
      await db.admin.query('analyze sources');
      const runs: Record<string, Row[]> = { base: [], phrase: [], follow: [], twoHop: [] };
      const audit: { tool: string; request: string; response: string; ms: number }[][] = [];
      console.log(name, docs.length, 'loaded');
      await withMcp(db, caller.brain.id, async (read, calls) => {
        for (const q of questions) {
          const lists = await policies(read, q.query, depth);
          for (const [k, rank] of Object.entries(lists)) {
            const ranked = rank.map((id) => ids.get(id)!);
            if (ranked.some((id) => id === undefined)) throw new Error('Unknown source in MCP output');
            runs[k]!.push({ ...q, ranked, weak: false, ms: 0 });
          }
          audit.push(calls.splice(0).map((c) => ({ tool: c.tool, request: hash(c.args), response: sha(c.result), ms: c.ms })));
          if (audit.length % 50 === 0) console.log(name, audit.length);
        }
      });
      if (runs.base!.every((r) => !r.ranked.length)) throw new Error('MCP returned no parseable documents');
      const results: Record<string, unknown> = Object.fromEntries(
        Object.entries(runs).map(([k, rows]): [string, unknown] => {
          if (tasks) {
            const a = rows.map((r, i) => available(tasks[i]!, r.ranked.slice(0, 10)));
            const b = rows.map((r, i) => available(tasks[i]!, r.ranked.slice(0, 25)));
            const mean = (x: typeof a) => +(x.reduce((n, r) => n + r.evidenceCoverage, 0) / x.length).toFixed(2);
            return [k, { coverage10: mean(a), coverage25: mean(b), ready25: b.reduce((n, r) => n + r.ready.length, 0) }];
          }
          const pairs = rows.map((r, i) => ({
            id: r.id,
            group: r.group ?? r.id,
            kind: r.kind,
            a: metrics(runs.base![i]!),
            b: metrics(r),
          }));
          const { recall10, all10, all25, ndcg10, withGold } = summary(rows) as Record<string, number>;
          return [k, { recall10, all10, all25, ndcg10, withGold, change: delta(pairs, 'all10') }];
        }),
      );
      const record = {
        name,
        policy,
        depth,
        docs: docs.length,
        n: questions.length,
        hash: hash(input),
        calls: audit.flat().length,
        results,
      };
      await writeFile(new URL(name + '.json', out), JSON.stringify({ record, runs, audit }), { flag: 'wx', mode: 0o600 });
      console.log(name, 'finished', record.calls);
    } catch (e) {
      console.error('FAIL', name, (e as Error).message.slice(0, 230));
      process.exitCode = 1;
    }
} finally {
  await db.close();
}
