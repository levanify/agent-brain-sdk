/**
 * Does it help to follow links? Questions that no single mail answers.
 *   tsx evals/links/run.ts feed <folder> [organiser]          without an organiser, the brain can only search
 *   tsx evals/links/run.ts ask <folder> <agent model> <label> [no-links]     no-links: the agent may not use the tool `related`
 *   tsx evals/links/run.ts show                                the questions and their answers
 */
import { rm } from 'node:fs/promises';
import { createBrain } from '../../src/core/access.js';
import { Brain } from '../../src/core/brain.js';
import { openDb } from '../../src/core/db.js';
import { organiserFrom } from '../../src/core/models.js';
import { bench, idsOf } from '../bench.js';
import { quiz } from '../quiz.js';
import { FILES, QUESTIONS, TODAY } from './world.js';

const [act, folder = '', ...rest] = process.argv.slice(2);
if (act === 'show') { console.log(FILES.length, 'mails'); for (const q of QUESTIONS) console.log(`${q.id}: ${q.ask}\n   ${q.expect}`); }
if (act === 'feed') {
  await rm(folder, { recursive: true, force: true });
  const db = await openDb(folder);
  const organiser = rest[0] ? organiserFrom(rest[0])! : null;
  const brain = new Brain(db, { organiser, embedder: null }, await createBrain(db, bench, { name: 'Fenwick Rail Works', purpose: 'The mail of Fenwick Rail Works, which repairs trains.', domains: ['fenwick.example'], facts: !!organiser }));
  for (const f of FILES) await brain.feedFile(f.name, f.bytes);
  if (organiser) console.log(JSON.stringify(await brain.tend({ skills: false })));
  await db.close();
}
if (act === 'ask') {
  const [model = '', label = '', links] = rest;
  const db = await openDb(folder);
  const [brain] = (await idsOf(db)).values();
  const system = `You answer questions for the people of Fenwick Rail Works, so "we" is that firm. Today is ${TODAY}. Use the brain tools. Answer in one to three sentences. If it is not in there, say so.`;
  const done = await quiz(db, QUESTIONS.map((q) => ({ ...q, brain: brain!, system })), { model, label, without: links === 'no-links' ? ['related'] : [] });
  for (const [kind, of] of Map.groupBy(done, (d) => d.q.id.split('/')[0]!)) console.log(`  ${kind.padEnd(6)} ${of.filter((d) => d.mark === 'right').length} of ${of.length} right`);
  console.log(`  followed links in ${done.filter((d) => d.calls.some((c) => c.startsWith('related'))).length} of ${done.length}`);
  await db.close();
}
