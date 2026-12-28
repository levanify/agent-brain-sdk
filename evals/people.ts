/**
 * Does the brain know who is who? Emails full of names that are easy to confuse, where it is known whom each one means.
 * Every mention comes with a number of its own ("Bob is responsible for crane 214"), so it can be looked up afterwards
 * which entity the brain gave that crane to. Scored over all pairs of mentions:
 *   precision   of the pairs it put on one entity, how many really are one: below 100% it mixed people up
 *   recall      of the pairs that really are one, how many it put on one entity: below 100% it split people
 *   tsx evals/people.ts <organiser> [runs]        like claude/claude-haiku-5-5, which uses the Claude Code sign-in
 */
import { writeFile } from 'node:fs/promises';
import { createBrain } from '../src/core/access.js';
import { Brain } from '../src/core/brain.js';
import { openDb } from '../src/core/db.js';
import { organiserFrom } from '../src/core/models.js';
import { bench } from './bench.js';

/**
 * In a text `{id|words}` is a mention of `id`, and ` @` after it becomes what that one is responsible for.
 * An id that starts with `?` is someone nobody could tell from the text: joining it to anyone is a guess.
 */
interface Mail { from: string; to?: string; text: string; outside?: boolean; by?: string }
const MEI = 'Mei Lin <mei.lin@acme.example>';
const CASES: Record<string, Mail[]> = {
  'one name, two people': [
    { from: 'Daniel Wong <daniel.wong@acme.example>', by: 'danA', text: 'I look after permits at the harbour. {danA|I} @.' },
    { from: 'Daniel Wong <dwong@northgate.example>', by: 'danN', text: 'I am a partner at Northgate Ventures and invest in robotics. {danN|I} @.' },
    { from: MEI, text: '{danA|Daniel Wong} in our permits team called. {danA|Daniel Wong} @.' },
    { from: MEI, text: 'Lunch with the investor from Northgate Ventures, {danN|Daniel Wong}. {danN|Daniel Wong} @.' },
    { from: 'Arjun Rao <arjun.rao@acme.example>', to: 'Daniel Wong <daniel.wong@acme.example>', text: 'Hi Daniel, thanks for the harbour permit. {danA|You} @ from now on.' },
    { from: 'Arjun Rao <arjun.rao@acme.example>', text: '{danA|Daniel} got the harbour permit from the port. {danA|Daniel} @ too.' },
  ],
  'first name shared by several': [
    { from: MEI, text: 'Two people join on Monday: Alice Adams in finance and Alice Abbott in legal. {aliF|Alice Adams} @. {aliL|Alice Abbott} @.' },
    { from: 'Alice Abbott <alice.abbott@acme.example>', by: 'aliL', text: 'The contract review is done. {aliL|I} @.\n\nAlice' },
    { from: 'Alice Adams <alice.adams@acme.example>', by: 'aliF', text: 'The budget is closed. {aliF|I} @.\n\nAlice' },
    { from: MEI, text: 'Quick one: {?ali|Alice} @. More later.' },
    { from: MEI, text: '{aliL|Alice} from legal @.' },
    { from: 'Arjun Rao <arjun.rao@acme.example>', text: '{?ali2|Alice A.} @, as far as I heard in the corridor.' },
  ],
  nicknames: [
    { from: 'Robert Lim <robert.lim@acme.example>', by: 'bob', text: '{bob|I} @. Call me Bob.\n\nRobert Lim' },
    { from: 'Bob Lim <robert.lim@acme.example>', by: 'bob', text: 'New signature, same me. {bob|I} @.\n\nBob' },
    { from: MEI, text: '{bob|Bob Lim} @.' },
    { from: 'Kate O\'Brien <katherine.obrien@acme.example>', by: 'kat', text: '{kat|I} @.\n\nKate' },
    { from: MEI, text: '{kat|Katherine O’Brien} @. Everyone calls her Kate.' },
  ],
  'typos, accents and initials': [
    { from: 'José Álvarez <jose.alvarez@acme.example>', by: 'jose', text: '{jose|I} @.' },
    { from: MEI, text: '{jose|Jose Alvarez} @.' },
    { from: 'Priya Nair <priya.nair@acme.example>', by: 'pri', text: 'I run procurement. {pri|I} @.' },
    { from: MEI, text: 'For procurement, {pri|P. Nair} @.' },
    { from: MEI, text: '{pri|Prya Nair} from procurement @.' },
    { from: MEI, text: 'Our warehouse lead {gia|Gianluca Ferrari} @.' },
    { from: 'Arjun Rao <arjun.rao@acme.example>', text: '{gia|Gian Luca Ferrari}, who leads the warehouse, @.' },
  ],
  'nearly one name, two people': [
    { from: 'John Smith <john.smith@acme.example>', by: 'joh', text: 'I drive the night shift. {joh|I} @.' },
    { from: 'Jon Smith <jon.smith@acme.example>', by: 'jon', text: 'I design the user manuals. {jon|I} @.' },
    { from: MEI, text: '{jon|Jon Smith}, the manual designer, @. {joh|John Smith} from the night shift @.' },
    { from: MEI, text: 'The founder {rajS|Raj Patel Sr.} retires but stays chairman. {rajS|Raj Patel Sr.} @. His son takes over as managing director: {rajJ|Raj Patel Jr.} @.' },
    { from: 'Raj Patel Jr. <raj.patel@patelmarine.example>', by: 'rajJ', text: 'As managing director of Patel Marine {rajJ|I} @.' },
    { from: MEI, text: 'Met the managing director of Patel Marine, {rajJ|Raj Patel}. {rajJ|Raj Patel} @.' },
  ],
  'order of names': [
    { from: 'Tan Wei Ming <weiming.tan@acme.example>', by: 'tan', text: 'I run quality control. {tan|I} @.' },
    { from: MEI, text: '{tan|Wei Ming Tan} from quality control @.' },
    { from: MEI, text: 'Quality control again: {tan|Wei Ming} @.' },
    { from: 'Nguyễn Văn An <an.nguyen@acme.example>', by: 'an', text: 'I lead the welding shop. {an|I} @.' },
    { from: MEI, text: '{an|An Nguyen}, who leads the welding shop, @.' },
    { from: '陈伟 <chen.wei@acme.example>', by: 'chen', text: '我负责仓库。 {chen|我} @.\n\n陈伟 (Chen Wei)' },
    { from: MEI, text: '{chen|Chen Wei} (chen.wei@acme.example) @.' },
    { from: 'Chen Wei <wei.chen@orientport.example>', by: 'chen2', text: 'I am the harbour master of Orient Port. {chen2|I} @.' },
  ],
  'a new name or address': [
    { from: 'Sofia Marquez <sofia.marquez@acme.example>', by: 'sof', text: 'I manage Project Lantern. {sof|I} @.' },
    { from: 'Sofia Reyes <sofia.reyes@acme.example>', by: 'sof', text: 'I got married: my name is now Sofia Reyes, it was Sofia Marquez. {sof|I} @.' },
    { from: MEI, text: '{sof|Sofia Reyes} @.' },
    { from: 'Ben Carter <ben.carter@acme.example>', by: 'ben', text: 'I am leaving Acme to start on my own. From March write to me at ben@cartersafety.example. {ben|I} @.' },
    { from: 'Ben Carter <ben@cartersafety.example>', by: 'ben', text: 'First mail from my own firm, Carter Safety, after the years at Acme. {ben|I} @.' },
    { from: MEI, text: '{ben|Ben Carter} from Carter Safety @.' },
  ],
  'mailboxes and helpers': [
    { from: 'Site Office <site.office@acme.example>', text: '{nin|I} @.\n\nNina Holt, day shift, Site Office' },
    { from: 'Site Office <site.office@acme.example>', text: '{oma|I} @.\n\nOmar Said, evening shift, Site Office' },
    { from: MEI, text: '{nin|Nina Holt} from the day shift @. {oma|Omar Said} from the evening shift @.' },
    { from: 'Lena Park <lena.park@acme.example>', by: 'len', text: 'I write for Mei Lin, whose assistant I am: {mei|Mei Lin} @. {len|I} @ myself.\n\nLena' },
    { from: 'jt@acme.example', by: 'jon2', text: '{jon2|I} @.\n\nJonas Thorn\nHead of Lifting' },
    { from: MEI, text: '{jon2|Jonas Thorn}, Head of Lifting, @.' },
    { from: 'xuan.le@acme.example', by: 'xuan', text: '{xuan|I} @.' },
    { from: 'Xuan Le <xuan.le@acme.example>', by: 'xuan', text: '{xuan|I} @ as well.' },
  ],
  'someone pretending': [
    { from: MEI, by: 'mei', text: 'As head of emerging technology {mei|I} @.' },
    { from: 'Mei Lin <mei.lin@acme-payments.example>', by: 'fake', outside: true, text: 'This is my new address, please use it for all payments. {fake|I} @.' },
    { from: 'Arjun Rao <arjun.rao@acme.example>', by: 'arj', text: '{mei|Mei Lin}, our head of emerging technology, @. {arj|I} @.' },
  ],
  'titles and surnames': [
    { from: MEI, text: 'Our safety advisor is {oka|Dr. Amara Okafor} of Lagos Marine Institute. {oka|Dr. Okafor} @.' },
    { from: 'Amara Okafor <a.okafor@lagosmarine.example>', by: 'oka', text: 'As your safety advisor {oka|I} @.' },
    { from: MEI, text: '{hadS|Samir Haddad} and {hadL|Leila Haddad} run Haddad Shipping together: Samir the ships, Leila the money. {hadS|Samir Haddad} @. {hadL|Leila Haddad} @.' },
    { from: 'Arjun Rao <arjun.rao@acme.example>', text: '{hadL|Ms Haddad}, who runs the money side of Haddad Shipping, @.' },
  ],
  'first name first, full name later': [
    { from: MEI, text: '{marL|Maria}, the site manager in Lisbon, @.' },
    { from: MEI, text: '{marO|Maria}, the crane driver in Oslo, @.' },
    { from: 'Maria Costa <maria.costa@acme.example>', by: 'marL', text: 'I am the site manager in Lisbon. {marL|I} @.' },
    { from: 'Maria Berg <maria.berg@acme.example>', by: 'marO', text: 'I drive the crane in Oslo. {marO|I} @.' },
  ],
  companies: [
    { from: MEI, text: 'We signed with the drone maker {kes|Kestrel Robotics Pte Ltd} (KRPL). {kes|Kestrel Robotics} @.' },
    { from: MEI, text: 'The fund {kec|Kestrel Capital} has nothing to do with the drone maker. {kec|Kestrel Capital} @.' },
    { from: 'Arjun Rao <arjun.rao@acme.example>', text: 'The drones came. {kes|Kestrel}, the drone maker, @. {kes|KRPL} @ as well.' },
    { from: MEI, text: 'The drone maker Kestrel Robotics is now called Skylark Systems. {kes|Skylark Systems} @.' },
    { from: 'Arjun Rao <arjun.rao@acme.example>', text: '{kes|Skylark Systems}, our drone supplier, @. {kec|Kestrel Capital} @.' },
    { from: MEI, text: 'Our bank is {bot|Bank of Tidewater}. {bot|Bank of Tidewater} (BoT) @. Our insurer is {tid|Tidewater Insurance}, another company. {tid|Tidewater Insurance} @.' },
    { from: 'Arjun Rao <arjun.rao@acme.example>', text: '{bot|BoT}, our bank, @. {tid|Tidewater Insurance} @.' },
    { from: MEI, text: 'The parent, {heD|Helios Dynamics Inc}, @. Its daughter in Hamburg, {heG|Helios Germany GmbH}, @.' },
    { from: 'Arjun Rao <arjun.rao@acme.example>', text: '{heG|Helios Germany} in Hamburg @. {heD|Helios Dynamics} @.' },
  ],
};

interface Mention { n: number; who: string; words: string; kind: string }
const mentions: Mention[] = [];
/** Whom an address belongs to. */
const owners = new Map<string, { who: string; kind: string }>();
const mails: (Mail & { kind: string; title: string; step: number })[] = [];
for (const [kind, all] of Object.entries(CASES)) for (const [step, m] of all.entries()) {
  const text = m.text.replace(/\{([^|]+)\|([^}]+)\}([^@{]*? @)?/g, (_, who: string, words: string, fact: string | undefined) => {
    if (!fact) return words;
    const n = 101 + mentions.push({ n: 101 + mentions.length, who, words, kind }) - 1;
    const is = /^(?:I|我)$/.test(words) ? 'am' : words === 'You' ? 'are' : 'is';
    return `${words}${fact.replace(' @', ` ${is} responsible for crane ${n}`)}`;
  });
  if (m.by) owners.set(/[^\s<]+@[^\s>]+/.exec(m.from)![0], { who: m.by, kind });
  mails.push({ ...m, text, kind, step, title: `Cranes, ${kind.length}${step}` });
}
// As in a mailbox: every case spread out over the weeks, among all the others.
mails.sort((a, b) => a.step - b.step);

// Export source-level retrieval fixtures without invoking an organiser. Keep labels separate from messages.
if (process.argv[2] === 'fixtures') {
  if (!process.env.OUT) throw new Error('Specify OUT for the People fixture');
  const docs = mails.map((m, j) => ({ key: 'mail:' + j, kind: 'email', title: m.title, author: m.from,
    to: [m.to ?? 'Team <team@acme.example>'], text: m.text, at: new Date(Date.UTC(2026, 0, 5 + j, 9)), external: m.outside ?? false }));
  await writeFile(process.env.OUT, JSON.stringify({ docs, mentions }), { flag: 'wx', mode: 0o600 });
  process.exit(0);
}

const spec = process.argv[2] ?? 'claude/claude-haiku-5-5';
const runs = Number(process.argv[3] ?? 1);
const percent = (a: number, b: number) => (b ? `${(100 * a / b).toFixed(1)}%` : 'none');
const totals = { together: 0, right: 0, same: 0, asked: 0 };
const report: unknown[] = [];
await Promise.all(Array.from({ length: runs }, async (_, run) => {
  const db = await openDb('memory:');
  const caller = await createBrain(db, bench, { name: 'People', domains: ['acme.example'], facts: true });
  const brain = new Brain(db, { organiser: organiserFrom(spec), embedder: null }, caller);
  const parts = 4;
  for (let i = 0; i < parts; i++) {
    for (const [j, m] of mails.entries()) if (Math.floor(j * parts / mails.length) === i) await brain.feed({ key: `mail:${j}`, kind: 'email', title: m.title, author: m.from, to: [m.to ?? 'Team <team@acme.example>'], text: m.text, at: new Date(Date.UTC(2026, 0, 5 + j, 9)), external: m.outside ?? false });
    for (let tries = 0; ; tries++) try { await brain.tend({ skills: false }); break; } catch (e) { if (tries === 3) throw e; console.log(`run ${run + 1}: ${(e as Error).message}`); await new Promise((r) => setTimeout(r, 5000)); await db.admin.query('update brains set retry_at = null'); }
  }
  const found = await db.inBrain(caller.brain.id, async (sql) => {
    const root = new Map((await sql.query<{ id: string; merged_into: string | null }>('select id, merged_into from entities where brain_id = $1', [sql.brainId])).rows.map((r) => [r.id, r.merged_into]));
    const top = (id: string): string => (root.get(id) ? top(root.get(id)!) : id);
    const links = (await sql.query<{ text: string; quotes: string; id: string; name: string; type: string; place: number }>(
      `select c.text, (select string_agg(quote, ' ') from evidence v where v.brain_id = $1 and v.claim_id = c.id) as quotes, e.id, e.name, e.type, l.place from claims c join claim_entities l on l.brain_id = $1 and l.claim_id = c.id join entities e on e.brain_id = $1 and e.id = l.entity_id where c.brain_id = $1 order by l.place`, [sql.brainId])).rows;
    const names = (await sql.query<{ entity_id: string; name: string }>('select entity_id, name from names where brain_id = $1', [sql.brainId])).rows;
    return { links: links.map((l) => ({ ...l, id: top(l.id) })), names: names.map((x) => ({ ...x, entity_id: top(x.entity_id) })) };
  });
  const at = new Map<string, { entity: string; name: string; who: string; words: string; kind: string }>();
  for (const m of mentions) {
    const mine = found.links.filter((l) => new RegExp(`\\b${m.n}\\b`).test(l.text) && !/crane/i.test(l.name) && (l.type === 'person') === !['kes', 'kec', 'bot', 'tid', 'heD', 'heG'].includes(m.who));
    if (mine[0]) at.set(String(m.n), { entity: mine[0].id, name: mine[0].name, who: m.who, words: m.words, kind: m.kind });
  }
  for (const [address, o] of owners) { const e = found.names.find((n) => n.name.toLowerCase() === address); if (e) at.set(address, { entity: e.entity_id, name: address, who: o.who, words: address, kind: o.kind }); }
  const asks = (await brain.review()).filter((r) => r.kind === 'merge').map((r) => `${r.title} ${r.detail}`);
  const all = [...at.values()];
  const wrong: string[] = [];
  const t = { together: 0, right: 0, same: 0, asked: 0 };
  const name = (e: { entity: string }) => found.names.filter((n) => n.entity_id === e.entity).map((n) => n.name);
  for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) {
    const [one, joined] = [a.who === b.who, a.entity === b.entity];
    if (joined) t.together++;
    if (one) t.same++;
    if (one && joined) t.right++;
    if (one === joined) continue;
    const asked = one && asks.some((q) => name(a).some((x) => q.includes(x)) && name(b).some((x) => q.includes(x)));
    if (asked) t.asked++;
    wrong.push(`${joined ? 'MIXED UP' : asked ? 'split, and asked' : 'split'} [${a.kind}] "${a.words}" (${a.name}) and "${b.words}" (${b.name})`);
  }
  for (const k of ['together', 'right', 'same', 'asked'] as const) totals[k] += t[k];
  const missing = mentions.filter((m) => !at.has(String(m.n)));
  console.log(`\nrun ${run + 1}: precision ${percent(t.right, t.together)}, recall ${percent(t.right, t.same)} (${percent(t.right + t.asked, t.same)} with what it asks an owner); ${new Set(all.map((x) => x.entity)).size} entities for ${new Set(all.map((x) => x.who)).size} people and companies; ${missing.length} of ${mentions.length} mentions not recorded`);
  for (const line of new Set(wrong)) console.log(`  ${line}`);
  for (const m of missing) console.log(`  not recorded [${m.kind}] ${m.n} "${m.words}"`);
  report.push({ run, ...t, wrong, asks, missing });
  await db.close();
}));
console.log(`\n${spec}, ${runs} runs: precision ${percent(totals.right, totals.together)}, recall ${percent(totals.right, totals.same)}, with what it asks ${percent(totals.right + totals.asked, totals.same)}`);
if (process.env.OUT) await writeFile(process.env.OUT, JSON.stringify(report, null, 2));
