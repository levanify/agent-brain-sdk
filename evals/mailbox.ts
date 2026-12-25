/**
 * A real mailbox: does the brain still answer when the mail was not written for a test, and when there is more of it?
 *   tsx evals/mailbox.ts feed <mails.json> <folder> <organiser or none> [up to how many]     may be run again to feed more
 *   tsx evals/mailbox.ts ask  <mails.json> <folder> <agent model> <label> [only questions about the first so many]
 *   tsx evals/mailbox.ts who  <mails.json> <folder>       people that may be two, and names that may be one
 * The file holds { owner, domains, mails: [{ ids, from, to, cc, subject, date, body }], questions: [{ id, question, answer,
 * message_ids, query_date }] }, mails oldest first. Made from the Enron mail on Hugging Face (corbt/enron-emails and
 * corbt/enron_emails_sample_questions), which is not kept here. Uses the Claude Code sign-in.
 */
import { readFile } from 'node:fs/promises';
import { createBrain } from '../src/core/access.js';
import { openDb } from '../src/core/db.js';
import { feed } from '../src/core/feed.js';
import { organiserFrom, type Organiser } from '../src/core/models.js';
import { OrganiseWorker } from '../src/core/organise.js';
import { bench, idsOf } from './bench.js';
import { quiz } from './quiz.js';

interface Mail { ids: string[]; from: string; to: string[]; cc: string[]; subject: string; date: string; body: string }
interface Question { id: number; question: string; answer: string; message_ids: string[]; query_date: string }
interface Box { owner: string; domains: string[]; mails: Mail[]; questions: Question[] }
const [act = '', file = '', folder = '', ...rest] = process.argv.slice(2);
const box = JSON.parse(await readFile(file, 'utf8')) as Box;
const db = await openDb(folder);
const keyOf = (m: Mail) => `mail:${m.ids[0]}`;

if (act === 'feed') {
  const [spec = '', most = box.mails.length] = rest;
  const known = (await db.admin.query<{ id: string }>('select id from brains')).rows[0];
  const id = known?.id ?? (await createBrain(db, bench, { name: 'Mailbox', purpose: `The work mail of ${box.owner}.`, domains: box.domains })).brain.id;
  const of = async (sql: string) => (await db.admin.query<Record<string, number>>(sql)).rows[0]!;
  const model = spec === 'none' ? null : organiserFrom(spec)!;
  const used = { calls: 0, tokensIn: 0, tokensOut: 0 };
  const counted: Organiser | null = model && { ...model, name: model.name, complete: async (input) => {
    const r = await model.complete(input);
    used.calls++; used.tokensIn += r.inputTokens; used.tokensOut += r.outputTokens;
    return r;
  } };
  const t = Date.now();
  for (const m of box.mails.slice(0, Number(most))) {
    const input = { key: keyOf(m), kind: 'email' as const, title: m.subject || '(no subject)', author: m.from, to: m.to, cc: m.cc, at: new Date(m.date), text: m.body.trim() || '(empty)' };
    await db.inBrain(id, (sql) => feed(sql, { memberId: null, domains: box.domains }, input));
  }
  const fed = Date.now();
  if (counted) await new OrganiseWorker(db, counted).run(id);
  console.log(JSON.stringify({
    mails: Number(most), feedSeconds: (fed - t) / 1000, organiseSeconds: Math.round((Date.now() - fed) / 1000), ...used,
    ...await of(`select (select count(*)::int from claims) as facts, (select count(*)::int from entities where merged_into is null) as things, (select count(*)::int from entities where merged_into is null and type = 'person') as people,
      (select count(*)::int from claims where status = 'past') as past, (select count(*)::int from claims where status = 'disputed') as disputed, (select count(*)::int from sources where organised_at is null and replaced_by is null) as waiting`),
  }));
}

if (act === 'ask') {
  const [model = '', label = '', first = box.mails.length] = rest;
  const inside = new Set(box.mails.slice(0, Number(first)).flatMap((m) => m.ids));
  const questions = box.questions.filter((q) => q.message_ids.every((i) => inside.has(i)));
  const [brain] = (await idsOf(db)).values();
  await quiz(db, questions.map((q) => ({
    id: String(q.id), brain: brain!, ask: q.question, expect: q.answer,
    system: `You answer the questions of ${box.owner} from their own mail. "I" and "we" in a question are them. Today is ${q.query_date}. Use the brain tools. Answer in one or two sentences. If it is not in there, say so.`,
  })), { model, label });
}

if (act === 'who') {
  const people = (await db.admin.query<{ id: string; name: string; names: string[]; mails: string[]; facts: number }>(`select e.id, e.name, array_agg(distinct n.name) filter (where n.key not like '@%') as names, array_agg(distinct n.name) filter (where n.key like '@%') as mails,
    (select count(*)::int from claims c where c.brain_id = e.brain_id and c.subject = e.id) as facts from entities e left join names n on n.brain_id = e.brain_id and n.entity_id = e.id where e.merged_into is null and e.type = 'person' group by e.brain_id, e.id, e.name order by e.name`)).rows;
  const show = (p: (typeof people)[number]) => `${p.name} [${(p.names ?? []).filter((n) => n !== p.name).join(', ')}] <${(p.mails ?? []).join(', ')}> ${p.facts} facts`;
  console.log(`${people.length} people\n\nMORE THAN ONE ADDRESS OR NAME`);
  for (const p of people) if ((p.mails ?? []).length > 1 || (p.names ?? []).length > 2) console.log(`  ${show(p)}`);
  console.log('\nTWO THAT SHARE A SURNAME, OR A NAME AND NOTHING THAT TELLS THEM APART');
  const last = (n: string) => n.toLowerCase().replace(/[^\p{L}\s]/gu, '').trim().split(/\s+/).at(-1)!;
  for (const [, same] of Map.groupBy(people, (p) => last(p.name))) if (same.length > 1) console.log(`  ${same.map(show).join('\n    ')}`);
}
await db.close();
