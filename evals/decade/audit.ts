/** Operator-side, offline. Reconstruct the recorded decisions before estimating possible batching. */
import { deepStrictEqual, equal } from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { hash } from '../scorecard/suites.js';
import { budgets, type Question } from './contract.js';
import { score, type Trial } from './grade.js';
import { policies, replay, type Message, type Request } from './strategies.js';
import { check, directory, get, type Study } from './store.js';

const [label, run] = process.argv.slice(2);
const dir = directory(check(label)),
  folder = new URL(check(run) + '/', dir);
const { prompts, brief, fingerprint } = await get<{ prompts: Question[]; brief: string; fingerprint: string }>(
  dir,
  'questions',
);
const material = (await readFile(new URL('archive.jsonl', dir), 'utf8'))
  .trimEnd()
  .split('\n')
  .map((row) => JSON.parse(row) as unknown);
equal(hash({ material, prompts, brief }), fingerprint);
const study = await get<Study>(dir, 'operator');
equal(study.fingerprint, fingerprint);
deepStrictEqual(
  study.keys.map((k) => k.question),
  prompts,
);
const receipts = await get<{ request: unknown; reply: Message }[]>(folder, 'receipts');
const catalog = new Map(receipts.map((r) => [JSON.stringify(r.request), r.reply]));
equal(catalog.size, receipts.length);
const used = new Set<string>();
const offline: Request = (tool, args) => {
  const key = JSON.stringify([tool, args]);
  const message = catalog.get(key);
  if (!message) throw new Error('Missing MCP receipt');
  used.add(key);
  return Promise.resolve(message);
};
const verified = [];
for (const policy of policies) {
  const observed = await get<Trial[]>(folder, policy);
  const restored: Trial[] = [];
  for (const q of prompts) restored.push(...(await replay(q, policy, offline)));
  deepStrictEqual(observed, restored);
  for (const panel of score(study, policy, restored)) {
    const stored = await get<{ run: unknown; details: unknown }>(folder, policy + '-' + panel.budget);
    deepStrictEqual(stored.run, panel.run);
    deepStrictEqual(stored.details, panel.details);
  }
  verified.push({
    policy,
    checkpoints: restored.length,
    logicalCalls: restored.filter((t) => t.budget === 100).reduce((n, t) => n + t.trace.length, 0),
  });
}
equal(used.size, catalog.size);
const focus = score(study, 'focus', await get<Trial[]>(folder, 'focus')).at(-1)!;
const traces = (await get<Trial[]>(folder, 'focus')).filter((t) => t.budget === 100);
const complete = new Set(focus.details.filter((d) => d.values.supported).map((d) => d.id));
// Packing only consecutive opens preserves discovery order. This is a cost model, never a live score.
const projections = [1, 2, 4, 8].map((width) => {
  const maxChars = 8000;
  const counts = traces
    .filter((t) => complete.has(t.id))
    .map((trial) => {
      let calls = 0,
        packed = 0,
        chars = 0;
      for (const item of trial.trace) {
        if (item.tool === 'search') {
          calls++;
          packed = chars = 0;
          continue;
        }
        if (!packed || packed === width || chars + item.chars > maxChars) {
          calls++;
          packed = chars = 0;
        }
        packed++;
        chars += item.chars;
      }
      return calls;
    });
  return {
    width,
    maxChars,
    median: counts.toSorted((a, b) => a - b)[Math.floor(counts.length / 2)],
    maximum: counts.length ? Math.max(...counts) : null,
    within: budgets.map((b) => counts.filter((c) => c <= b).length),
  };
});
const oneDiscoveryCeiling = budgets.map((b) => study.keys.filter((k) => k.required.length + 1 <= b).length);
console.log(
  JSON.stringify({ fingerprint, verified, liveRequests: catalog.size, budgets, oneDiscoveryCeiling, projections }, null, 2),
);
