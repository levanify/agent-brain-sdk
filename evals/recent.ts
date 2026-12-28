/**
 * "When was my most recent interaction with X?", for up to 24 people of a real mailbox whose mails carry only addresses.
 *   tsx evals/recent.ts <db folder, fed by mailbox.ts> [agent model]
 * The right day comes from the mails themselves: the last one with X on it, or the last with ten people on it at most.
 */
import { openDb } from '../src/core/db.js';
import { ask, each } from './agent.js';
import { idsOf, openAs, serveTo } from './bench.js';

const [folder = '', model = 'haiku'] = process.argv.slice(2);
const db = await openDb(folder);
const id = [...(await idsOf(db)).values()][0]!;
const brain = await openAs(db, id);
const { rows } = await db.admin.query<{ mail: string; last: Date; near: Date | null }>(
  `select p as mail, max(at) as last, max(at) filter (where cardinality(people) <= 10) as near from sources, unnest(people) p
    where p ~ '^[a-z]{3,}[.][a-z]{3,}@enron[.]com$' group by 1 having count(*) between 6 and 60 order by p`);
const people = rows.filter((_, i) => i % Math.ceil(rows.length / 24) === 0).map((r) => ({ ...r, name: r.mail.split('@')[0]!.split('.').map((w) => w[0]!.toUpperCase() + w.slice(1)).join(' ') }));
const dayOf = (at: Date) => new Date(at).toISOString().slice(0, 10);
const says = (answer: string, at: Date | null): boolean => {
  if (!at) return false;
  const [day, month] = [new Date(at).getUTCDate(), new Date(at).toLocaleString('en', { month: 'short', timeZone: 'UTC' })];
  return new RegExp(`\\b${day}(st|nd|rd|th)?\\s+(of\\s+)?${month}|${month}[a-z]*\\.?\\s+${day}\\b|${dayOf(at)}`, 'i').test(answer);
};

let direct = 0;
for (const p of people) if ((await brain.search({ person: p.name })).passages[0]?.at?.slice(0, 10) === dayOf(p.last)) direct++;
const server = await serveTo(db);
let right = 0;
const failed = await each(people, 6, async (p) => {
  const { answer } = await ask(server.at(id), `When was my most recent interaction with ${p.name}, and what was it about?`, { model, system: 'You are the assistant of Vince Kaminski at Enron (vince.kaminski@enron.com). Today is 9 August 2000. Answer from the brain, in two sentences, with the exact date.' });
  if (says(answer, p.last) || says(answer, p.near)) right++;
  else console.log(`${p.name}: ${dayOf(p.last)}\n   said: ${answer.slice(0, 300).replaceAll('\n', ' ')}`);
});
console.log(JSON.stringify({ of: people.length, right, failed, 'search by person alone': direct }));
server.close();
await db.close();
