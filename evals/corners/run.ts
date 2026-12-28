/**
 * Mail and files that are easy to get wrong, all in one brain, and questions whose answers are known.
 *   tsx evals/corners/run.ts feed <folder> [organiser] [only cases that start with, ...]        without an organiser, the brain can only search
 *   HAY=1 tsx evals/corners/run.ts feed <folder>              among the thousands of papers of the investment firm of evals/firm
 *   tsx evals/corners/run.ts ask <folder> <agent model> <label> [only cases that start with, ...]
 */
import { readFile, rm } from 'node:fs/promises';
import { createBrain } from '../../src/core/access.js';
import { Brain } from '../../src/core/brain.js';
import { openDb } from '../../src/core/db.js';
import { organiserFrom } from '../../src/core/models.js';
import { sha } from '../../src/core/text.js';
import { bench, idsOf } from '../bench.js';
import { build } from '../firm/build.js';
import { quiz } from '../quiz.js';
import { CASES, TODAY } from './world.js';

const chosen = (only = '') => Object.entries(CASES).filter(([name]) => !only || only.split(',').some((o) => name.startsWith(o)));
const [act, folder = '', ...rest] = process.argv.slice(2);
if (act === 'feed') {
  await rm(folder, { recursive: true, force: true });
  const db = await openDb(folder);
  const caller = await createBrain(db, bench, { name: 'Harrow Bay', purpose: 'The mail and papers of Harrow Bay Logistics, a haulage firm.', domains: ['harrowbay.example'], facts: true });
  const brain = new Brain(db, { organiser: rest[0] ? organiserFrom(rest[0])! : null, embedder: null }, caller);
  if (process.env.HAY) {
    const texts = new Map((await readFile(new URL('../firm/texts.jsonl', import.meta.url), 'utf8')).split('\n').filter(Boolean).map((l) => JSON.parse(l) as { id: string; text: string }).map((t) => [t.id, t.text]));
    const docs = build().docs;
    for (const d of docs) await brain.feed({ key: `hay:${d.id}`, kind: d.kind, title: d.title, text: d.text ?? texts.get(d.id)!, author: d.author, people: d.people, at: d.at });
    console.log(`${docs.length} other papers`);
  }
  // Mixed, and the same each time: the order in which things are fed must not matter.
  const files = chosen(rest[1]).flatMap(([, c]) => c.files).map((f) => ({ f, by: sha(f.name) })).sort((a, b) => a.by.localeCompare(b.by));
  for (const { f } of files) {
    const r = await brain.feedFile(f.name, f.bytes);
    if (r.unread) console.log(`${f.name}: ${r.unread}`);
  }
  if (rest[0]) console.log(JSON.stringify(await brain.tend({ skills: false })));
  await db.close();
}
if (act === 'ask') {
  const [model = '', label = '', only = ''] = rest;
  const db = await openDb(folder);
  const [brain] = (await idsOf(db)).values();
  const system = `You answer questions for the people of Harrow Bay Logistics, so "we" is that firm. Today is ${TODAY}. Use the brain tools. Answer in one or two sentences. If it is not in there, say so.`;
  const questions = chosen(only).flatMap(([, c]) => c.questions);
  await quiz(db, questions.map((q) => ({ ...q, brain: brain!, system })), { model, label });
  await db.close();
}
