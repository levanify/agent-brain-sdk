/** Same questions, inventory, order, financial calculations and stopping conditions. Only change open width. */
import { deepStrictEqual } from 'node:assert/strict';
import { withMcp } from '../portfolio/mcp.js';
import { compare } from '../intelligence/pair.js';
import { score, type Trial } from './grade.js';
import { check, directory, connect, get, write, type Study } from './store.js';
import { replay, type Request, type Message } from './strategies.js';
import type { Question } from './contract.js';

const dir = directory(check(process.argv[2]));
const { prompts, fingerprint } = await get<{ prompts: Question[]; fingerprint: string }>(dir, 'questions');
const study = await get<Study>(dir, 'operator');
if (study.fingerprint !== fingerprint || prompts.length !== 150) throw new Error('Expected Aster fixture');
const db = await connect(dir);
try {
  await withMcp(db, study.brain, async (read, calls) => {
    const cache = new Map<string, Message>();
    const request: Request = async (tool, args) => {
      const key = JSON.stringify([tool, args]);
      const saved = cache.get(key);
      if (saved) return saved;
      let structured: unknown;
      const text = await read(tool, args, (s) => {
        structured = s;
      });
      const msg = { text, structured, ms: calls.at(-1)!.ms };
      cache.set(key, msg);
      return msg;
    };
    const runs = [];
    for (const width of [1, 4] as const) {
      const trials: Trial[] = [];
      for (const [i, q] of prompts.entries()) {
        trials.push(...(await replay(q, 'focus', request, width)));
        if ((i + 1) % 50 === 0) console.log(width, i + 1, calls.length);
      }
      await write(dir, 'w' + width, trials);
      runs.push(trials);
    }
    await write(dir, 'batch-receipts', calls);
    const [single, batch] = runs;
    const end = (rows: Trial[]) =>
      rows
        .filter((t) => t.budget === 100)
        .map((t) => ({ id: t.id, answer: t.answer, ids: t.trace.flatMap((s) => s.ids ?? (s.id ? [s.id] : [])) }));
    deepStrictEqual(end(single!), end(batch!));
    const prior = score(study, 'single', single!);
    const grouped = score(study, 'four', batch!);
    const report = grouped.map((r, i) => {
      const baseline = prior[i]!;
      const { overall, losses } = compare(baseline.run, r.run, 'supported', ['coverage', 'fields']);
      return {
        budget: r.budget,
        single: baseline.overall,
        batch: r.overall,
        families: r.families,
        paired: overall.measures.supported,
        losses,
      };
    });
    const byWidth = runs.map((ts) => Math.max(...ts.map((t) => t.trace.length)));
    await write(dir, 'batch-results', { fingerprint, liveRequests: calls.length, maxCalls: byWidth, report });
    for (const row of report) console.log(row.budget, row.single.supported, row.batch.supported, row.batch.calls);
  });
} finally {
  await db.close();
}
