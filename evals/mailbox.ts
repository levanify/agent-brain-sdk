/**
 * Real mail: does the brain still answer when the mail was not written for a test, and when there is more of it?
 *   tsx evals/pull.ts enron                                             gets the mail and the questions, see there for more of them
 *   tsx evals/mailbox.ts feed <mail> <db> <organiser or none> [up to how many]     may be run again to feed more
 *   tsx evals/mailbox.ts ask  <mail> <db> <agent model> <label> [only questions about the first so many]
 *   tsx evals/mailbox.ts who  <mail> <db>       people that may be two, and names that may be one
 * <mail> is a folder that pull.ts made, like evals/data/enron/vince.kaminski-1000. <db> is a folder, or a Postgres server.
 * Uses the Claude Code sign-in. Making facts of 1,000 mails takes Haiku about 7.7 million tokens; "none" takes nothing.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createBrain } from '../src/core/access.js';
import { openDb } from '../src/core/db.js';
import { feed } from '../src/core/feed.js';
import { organiserFrom, type Organiser } from '../src/core/models.js';
import { OrganiseWorker } from '../src/core/organise.js';
import { bench, idsOf } from './bench.js';
import { quiz } from './quiz.js';

interface Mail { ids: string[]; from: string; to: string[]; cc: string[]; subject: string; date: string; body: string }
interface Question { id: number; question: string; answer: string; message_ids: string[]; inbox_address: string; query_date: string }
const [act = '', mail = '', where = '', ...rest] = process.argv.slice(2);
const questions = JSON.parse(await readFile(join(mail, 'questions.json'), 'utf8')) as Question[];
const mails = (await readFile(join(mail, 'mails.jsonl'), 'utf8')).trim().split('\n').map((l) => JSON.parse(l) as Mail);
const address = questions[0]!.inbox_address;
const owner = `${address.split('@')[0]!.split('.').map((w) => w[0]!.toUpperCase() + w.slice(1)).join(' ')} <${address}>`;
const db = await openDb(where);
const keyOf = (m: Mail) => `mail:${m.ids[0]}`;

if (act === 'feed') {
  const [spec = '', most = mails.length] = rest;
  const known = (await db.admin.query<{ id: string }>('select id from brains')).rows[0];
  const id = known?.id ?? (await createBrain(db, bench, { name: 'Mailbox', purpose: `The work mail of ${owner}.`, domains: ['enron.com'] })).brain.id;
  const of = async (sql: string) => (await db.admin.query<Record<string, number>>(sql)).rows[0]!;
  const model = spec === 'none' ? null : organiserFrom(spec)!;
  const used = { calls: 0, tokensIn: 0, tokensOut: 0 };
  const counted: Organiser | null = model && { ...model, name: model.name, complete: async (input) => {
    const r = await model.complete(input);
    used.calls++; used.tokensIn += r.inputTokens; used.tokensOut += r.outputTokens;
    return r;
  } };
  const t = Date.now();
  for (const m of mails.slice(0, Number(most))) {
    const input = { key: keyOf(m), kind: 'email' as const, title: m.subject || '(no subject)', author: m.from, to: m.to, cc: m.cc, at: new Date(m.date), text: m.body.trim() || '(empty)' };
    await db.inBrain(id, (sql) => feed(sql, { memberId: null, domains: ['enron.com'] }, input));
  }
  const fed = Date.now();
  if (counted) await new OrganiseWorker(db, counted).run(id);
  console.log(JSON.stringify({
    mails: Math.min(Number(most), mails.length), feedSeconds: (fed - t) / 1000, organiseSeconds: Math.round((Date.now() - fed) / 1000), ...used,
    ...await of(`select (select count(*)::int from claims) as facts, (select count(*)::int from entities where merged_into is null) as things, (select count(*)::int from entities where merged_into is null and type = 'person') as people,
      (select count(*)::int from claims where status = 'past') as past, (select count(*)::int from claims where status = 'disputed') as disputed, (select count(*)::int from sources where organised_at is null and replaced_by is null) as waiting`),
  }));
}

if (act === 'ask') {
  const [model = '', label = '', first = mails.length] = rest;
  const inside = new Set(mails.slice(0, Number(first)).flatMap((m) => m.ids));
  const [brain] = (await idsOf(db)).values();
  await quiz(db, questions.filter((q) => q.message_ids.every((i) => inside.has(i))).map((q) => ({
    id: String(q.id), brain: brain!, ask: q.question, expect: q.answer,
    system: `You answer the questions of ${owner} from their own mail. "I" and "we" in a question are them. Today is ${q.query_date}. Use the brain tools. Answer in one or two sentences. If it is not in there, say so.`,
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
