/**
 * LongMemEval (https://github.com/xiaowu0162/LongMemEval, MIT): what someone told an assistant over months, and questions
 * about what holds now and what came first. For whether facts carry the right day and an old one gives way to a new one.
 * Its "oracle" file has only the chats that matter, one brain per question, so finding them is easy: this is not its full test.
 *   tsx evals/longmem.ts feed <longmemeval_oracle.json> <folder> <how many of each kind> <how many to leave out first> [organiser]
 *   tsx evals/longmem.ts ask <longmemeval_oracle.json> <folder> <agent model> <label>
 */
import { readFile, rm } from 'node:fs/promises';
import { createBrain } from '../src/core/access.js';
import { openDb } from '../src/core/db.js';
import { feed } from '../src/core/feed.js';
import { organiserFrom } from '../src/core/models.js';
import { OrganiseWorker } from '../src/core/organise.js';
import { each } from './agent.js';
import { bench, idsOf } from './bench.js';
import { quiz } from './quiz.js';

interface Item { question_id: string; question_type: string; question: string; answer: string | number; question_date: string; haystack_dates: string[]; haystack_sessions: { role: string; content: string }[][] }
const [act, file = '', folder = '', ...rest] = process.argv.slice(2);
const all = JSON.parse(await readFile(file, 'utf8')) as Item[];
const KINDS = ['knowledge-update', 'temporal-reasoning'];
const SAM = 'Sam <sam@home.example>';
/** "2023/05/25 (Thu) 20:21" */
const dayOf = (s: string) => new Date(`${s.replace(/\s*\(\w+\)\s*/, 'T').replaceAll('/', '-')}:00Z`);

if (act === 'feed') {
  await rm(folder, { recursive: true, force: true });
  const db = await openDb(folder);
  const [many = '20', skip = '0', spec] = rest;
  // The last ones of each kind: the first are the ones people look at.
  const items = KINDS.flatMap((k) => all.filter((x) => x.question_type === k && !x.question_id.endsWith('_abs')).toReversed().slice(Number(skip), Number(skip) + Number(many)));
  const t = Date.now();
  const failed = await each(items, 4, async (x) => {
    const { brain } = await createBrain(db, bench, { name: x.question_id, purpose: 'What Sam talks about with an assistant.', domains: ['home.example'] });
    for (const [i, chat] of x.haystack_sessions.entries()) {
      const text = chat.map((m) => `${m.role === 'user' ? 'Sam' : 'Assistant'}: ${m.content}`).join('\n\n');
      await db.inBrain(brain.id, (sql) => feed(sql, { memberId: null, domains: ['home.example'] }, { key: `chat:${i}`, kind: 'chat', title: `Chat of Sam with the assistant`, author: SAM, at: dayOf(x.haystack_dates[i]!), text }));
    }
    if (spec) await new OrganiseWorker(db, organiserFrom(spec)!, 2).run(brain.id);
  });
  console.log(JSON.stringify({ brains: items.length, failed, seconds: Math.round((Date.now() - t) / 1000), ...(await db.admin.query('select (select count(*)::int from claims) as facts, (select count(*)::int from sources where organised_at is null) as waiting')).rows[0] as object }));
  await db.close();
}
if (act === 'ask') {
  const db = await openDb(folder);
  const ids = await idsOf(db);
  const questions = all.filter((x) => ids.has(x.question_id));
  await quiz(db, questions.map((x) => ({
    id: `${x.question_type.slice(0, 9)}/${x.question_id}`, brain: ids.get(x.question_id)!, ask: x.question, expect: String(x.answer),
    system: `You answer Sam's questions from what Sam told an assistant. "I" in a question is Sam. Now it is ${x.question_date}. Use the brain tools. Answer in one or two sentences. If it is not in there, say so.`,
  })), { model: rest[0] ?? '', label: rest[1] ?? '' });
  await db.close();
}
