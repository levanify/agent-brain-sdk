/**
 * Put labels on every brain of a database, whatever it was made with.
 *   tsx evals/label.ts <db> <model, like claude/claude-haiku-5-5> [join]
 * With `join` it says yes when asked whether two names are one thing, except for people with different addresses.
 */
import { openDb } from '../src/core/db.js';
import { LabelWorker } from '../src/core/labeller.js';
import { organiserFrom } from '../src/core/models.js';
import { each } from './agent.js';
import { idsOf, openAs } from './bench.js';

const [folder = '', spec = '', join] = process.argv.slice(2);
const db = await openDb(folder);
const model = organiserFrom(spec)!;
const used = { calls: 0, tokensIn: 0, tokensOut: 0, sources: 0, labels: 0, dropped: 0, asked: 0 };
const t = Date.now();
const failed = await each([...(await idsOf(db)).values()], 4, async (id) => {
  const done = await new LabelWorker(db, { name: model.name, complete: async (input) => {
    const r = await model.complete(input);
    used.calls++; used.tokensIn += r.inputTokens; used.tokensOut += r.outputTokens;
    return r;
  } }).run(id);
  for (const k of ['sources', 'labels', 'dropped'] as const) used[k] += done[k];
  const brain = await openAs(db, id);
  const questions = (await brain.review()).filter((q) => q.kind === 'merge');
  used.asked += questions.length;
  if (process.env.SHOW) for (const q of questions) console.log(`${q.title}  ${q.detail}`);
  if (join) for (const q of questions.filter((x) => !x.detail.startsWith("Same name, different address"))) await brain.decide({ id: q.id, approve: true });
});
const names = (await db.admin.query(`select type, count(*)::int as n from entities where merged_into is null group by type order by n desc`)).rows;
console.log(JSON.stringify({ failed, seconds: Math.round((Date.now() - t) / 1000), ...used, names }));
await db.close();
