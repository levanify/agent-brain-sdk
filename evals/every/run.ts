/**
 * Lists that must be complete, long contracts, and what changed: where the best ten of a search are not enough.
 *   tsx evals/every/run.ts feed <folder> [organiser]          without one, the brain can only search. evals/label.ts puts labels on
 *   tsx evals/every/run.ts ask <folder> <agent model> <label>     ONLY=list for one kind
 *   tsx evals/every/run.ts show                               the questions and their answers
 */
import { rm } from 'node:fs/promises';
import { createBrain } from '../../src/core/access.js';
import { Brain } from '../../src/core/brain.js';
import { openDb } from '../../src/core/db.js';
import { organiserFrom } from '../../src/core/models.js';
import { bench, idsOf } from '../bench.js';
import { quiz } from '../quiz.js';
import { DOCS, QUESTIONS, TODAY } from './world.js';

const [act, folder = '', model = '', label = ''] = process.argv.slice(2);
if (act === 'show') { console.log(DOCS.length, 'documents'); for (const q of QUESTIONS) console.log(`${q.id}: ${q.ask}\n   ${q.expect}${q.not ? `\n   not: ${q.not}` : ''}`); }
if (act === 'feed') {
  await rm(folder, { recursive: true, force: true });
  const db = await openDb(folder);
  const brain = new Brain(db, { organiser: organiserFrom(model || undefined), embedder: null }, await createBrain(db, bench, { name: 'Corriden Estates', purpose: 'The mail, reports and leases of Corriden Estates, which looks after buildings.', domains: ['corriden.example'], facts: !!model }));
  for (const d of DOCS) await brain.feed(d);
  if (model) console.log(JSON.stringify(await brain.tend({ skills: false })));
  await db.close();
}
if (act === 'ask') {
  const db = await openDb(folder);
  const [brain] = (await idsOf(db)).values();
  const system = `You answer questions for the people of Corriden Estates, so "we" is that firm. Today is ${TODAY}. Use the brain tools. Answer briefly. If it is not in there, say so.`;
  const done = await quiz(db, QUESTIONS.filter((q) => !process.env.ONLY || q.id.startsWith(process.env.ONLY)).map((q) => ({ ...q, not: q.not, brain: brain!, system })), { model, label });
  for (const [kind, of] of Map.groupBy(done, (d) => d.q.id.split('/')[0]!)) console.log(`  ${kind.padEnd(7)} ${of.filter((d) => d.mark === 'right').length} of ${of.length} right`);
  console.log(`  used all=true in ${done.filter((d) => d.calls.some((c) => c.includes(' all='))).length} of ${done.length}, about in ${done.filter((d) => d.calls.some((c) => c.startsWith('search') && c.includes(' about='))).length}`);
  await db.close();
}
