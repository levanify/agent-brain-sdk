import { mkdir } from 'node:fs/promises';
import { withMcp } from '../portfolio/mcp.js';
import { compare } from '../intelligence/pair.js';
import { score, type Trial } from './grade.js';
import { policies, replay, type Message, type Request } from './strategies.js';
import type { Question } from './contract.js';
import { check, connect, directory, get, write, type Study } from './store.js';

const [label, name] = process.argv.slice(2);
const dir = directory(check(label)),
  folder = new URL(check(name) + '/', dir);
const { prompts, fingerprint } = await get<{ prompts: Question[]; fingerprint: string }>(dir, 'questions');
const study = await get<Study>(dir, 'operator');
if (study.fingerprint !== fingerprint) throw new Error('Wrong archive');
await mkdir(folder, { mode: 0o700 });
const db = await connect(dir);
try {
  await withMcp(db, study.brain, async (read, calls) => {
    const cache = new Map<string, Message>();
    const request: Request = async (tool, args) => {
      const key = JSON.stringify([tool, args]);
      const old = cache.get(key);
      if (old) return old;
      let structured: unknown;
      const text = await read(tool, args, (data) => {
        structured = data;
      });
      const entry = { text, structured, ms: calls.at(-1)!.ms };
      cache.set(key, entry);
      return entry;
    };
    for (const policy of policies) {
      const trials: Trial[] = [];
      for (const [i, q] of prompts.entries()) {
        trials.push(...(await replay(q, policy, request)));
        if ((i + 1) % 25 === 0) console.log({ policy, n: i + 1, requests: calls.length });
      }
      await write(folder, policy, trials);
    }
    await write(
      folder,
      'receipts',
      Array.from(cache, ([req, reply]) => ({ request: JSON.parse(req) as unknown, reply })),
    );
    console.log({ liveRequests: calls.length });
  });
} finally {
  await db.close();
}
const results = await Promise.all(policies.map(async (p) => score(study, p, await get<Trial[]>(folder, p))));
const report = [];
for (const group of results) {
  for (const { budget, run, overall, families, details } of group) {
    const pair = results[0]!.find((r) => r.budget === budget)!;
    const changes = compare(pair.run, run, 'supported', ['exact', 'coverage', 'fields']);
    await write(folder, run.variant + '-' + budget, { run, details, changes });
    const { verdict, drops, overall: stats } = changes;
    report.push({
      budget,
      variant: run.variant,
      overall,
      families,
      vsScan: { verdict, drops, stats: stats.measures.supported },
    });
    console.log(run.variant, budget, overall.supported, overall.evidencePct, overall.calls, verdict);
  }
}
await write(folder, 'summary', { fingerprint, split: study.split, report });
