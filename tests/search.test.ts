import { afterAll, beforeAll, expect, it } from 'vitest';
import type { Brain } from '../src/core/brain.js';
import type { Db } from '../src/core/db.js';
import { feed } from '../src/core/feed.js';
import { wordPrefix, words } from '../src/core/text.js';
import { answer, newBrain, Scripted, testDb } from './helpers.js';

let db: Db;
let brain: Brain;
beforeAll(async () => {
  db = await testDb();
  const model = new Scripted().say(answer(
    [{ ref: 'E1', name: 'Kestrel Robotics', also: ['Skylark'] }, { ref: 'E2', name: 'Priya Nair', type: 'person' }, { ref: 'E3', name: 'Lantern', type: 'project' }, { ref: 'E4', name: 'Harbour Fund' }],
    [{ ref: 'C1', subject: 'E2', object: 'E1', relation: 'works_at', text: 'Priya Nair is head of sales at Kestrel Robotics.', quote: 'Priya Nair, head of sales at Kestrel Robotics' },
      { ref: 'C2', subject: 'E1', object: 'E3', relation: 'supplies', text: 'Kestrel Robotics supplies the drones for Lantern.', quote: 'Kestrel supplies the drones for Lantern' },
      { ref: 'C3', subject: 'E4', object: 'E1', relation: 'invested_in', text: 'Harbour Fund invested in Kestrel Robotics.', quote: 'Harbour Fund put money into Kestrel' }]));
  ({ brain } = await newBrain(db, { organiser: model }));
  await brain.feed({ key: 'mail:1', kind: 'email', title: 'Vendors', author: 'Mei <mei@acme.example>', at: '2026-01-05',
    text: 'Met Priya Nair, head of sales at Kestrel Robotics (now called Skylark). Kestrel supplies the drones for Lantern. Harbour Fund put money into Kestrel.' });
  await brain.feed({ key: 'mail:2', kind: 'email', title: 'Lunch', author: 'Mei <mei@acme.example>', at: '2026-01-06', text: 'The canteen closes early on Friday.' });
  await brain.tend();
});
afterAll(() => db.close());

it('finds a thing by a name the text does not use', async () => {
  const r = await brain.search({ query: 'who does sales for Skylark?' });
  expect(r.claims[0]!.text).toBe('Priya Nair is head of sales at Kestrel Robotics.');
  expect(r.claims[0]!.evidence[0]).toMatchObject({ title: 'Vendors', quote: 'Priya Nair, head of sales at Kestrel Robotics' });
  expect(r.weak).toBe(false);
});
it('says when it does not know, and remembers the question once however it is put', async () => {
  expect((await brain.search({ query: 'parental leave policy length' })).weak).toBe(true);
  await brain.search({ query: 'length of the parental leave policy' });
  expect((await brain.gaps()).map((g) => g.times)).toEqual([2]);
});
it('finds how two things are connected', async () => {
  const r = await brain.related('Harbour Fund', { to: 'Lantern' });
  expect(r.links.map((l) => l.claim.relation)).toEqual(['invested_in', 'supplies']);
  expect((await brain.related('Priya Nair', { hops: 1 })).links).toHaveLength(1);
  expect((await brain.related('Priya Nair', { hops: 2 })).links).toHaveLength(3);
});
it('gives back the original, whole', async () => {
  const id = (await brain.search({ query: 'canteen Friday' })).passages[0]!.sourceId;
  expect(await brain.open(id)).toMatchObject({ kind: 'source', text: 'The canteen closes early on Friday.' });
});
it('counts a named thing as answered when a claim about it fits, however many synonyms an agent adds', async () => {
  expect((await brain.search({ query: 'Skylark Systems sales chief contact telephone commercial director' })).weak).toBe(false);
  expect((await brain.search({ query: 'Skylark Systems annual revenue' })).weak).toBe(true);
});
it('finds a document whose parts answer together, ahead of one that repeats a single word', async () => {
  const own = (await newBrain(db)).brain;
  await own.feed({ key: 'd:1', kind: 'document', title: 'Site handbook', text: `# Cranes\n\n${'The crane is checked weekly. '.repeat(70)}\n\n# Permits\n\n${'Farah signs every permit. '.repeat(70)}` });
  for (let i = 0; i < 8; i++) await own.feed({ key: `d:x${i}`, kind: 'document', title: `Crane log ${i}`, text: `crane crane crane ${i}` });
  const r = await own.search({ query: 'crane permit' });
  expect(r.passages[0]!.title).toBe('Site handbook');
  // Up to three parts of one document, and never a second time as one of the others.
  const parts = r.passages.filter((p) => p.title === 'Site handbook');
  expect(parts.length).toBeGreaterThan(1);
  expect(parts.length).toBeLessThanOrEqual(3);
  expect(r.more.map((p) => p.title)).not.toContain('Site handbook');
});
/** A contract of a hundred clauses. Under "Fees" the rule comes first, and what undoes it two paragraphs on. */
const contract = (name: string, fee: string) => [`# ${name}`, ...Array.from({ length: 100 }, (_, i) => (i === 60
  ? `## Clause 60: Fees\n\n${name} pays a cancellation fee of ${fee}. ${'The amount falls due at the end of the month. '.repeat(24)}\n\n${'Invoices name the order they belong to. '.repeat(24)}\n\nNothing of this holds in the first year, when leaving is free.`
  : `## Clause ${i}: Matter ${i}\n\n${`The parties keep to rule ${i} in good faith and in writing. `.repeat(16)}`))].join('\n\n');
it('shows what is found in a long document with the rest of its section', async () => {
  const { brain: b } = await newBrain(db);
  await b.feed({ key: 'd:c', title: 'Harbour contract', text: contract('Harbour', 'S$9,000') });
  const [p] = (await b.search({ query: 'cancellation fee' })).passages;
  expect(p!.parts).toBeGreaterThan(90);
  expect(p!.last).toBeGreaterThan(p!.n);
  expect(p!.text).toContain('in the first year, when leaving is free');
  expect(p!.text).not.toContain('rule 59');
});
it('searches inside the documents that are named, one or several, and shows some of each', async () => {
  const { brain: b } = await newBrain(db);
  const ids: string[] = [];
  for (const [i, name] of ['Harbour', 'Kestrel', 'Lantern', 'Orchard'].entries()) ids.push((await b.feed({ key: `d:${i}`, title: `${name} contract`, text: contract(name, `S$${i + 1},000`) })).id!);
  const two = await b.search({ query: 'cancellation fee', within: [ids[1]!, ids[3]!] });
  expect(new Set(two.passages.map((p) => p.title))).toEqual(new Set(['Kestrel contract', 'Orchard contract']));
  const one = await b.search({ query: 'good faith in writing', within: ids[0]!, limit: 9, budget: 20_000 });
  expect(one.passages).toHaveLength(9);
  expect(new Set([...one.passages, ...one.more].map((p) => p.sourceId))).toEqual(new Set([ids[0]]));
});
it('finds one line in the middle of a thick handbook among many short notes on the same thing', async () => {
  const { brain: b } = await newBrain(db);
  const rules = Array.from({ length: 1500 }, (_, i) => `${i + 1}. Gates are shut when nobody is there, and lamps are checked before each trip by team ${i % 9}.`);
  rules.splice(700, 0, 'The code for the diesel pump is with the manager. Nobody takes more than 300 litres at once.');
  await b.feed({ key: 'doc:handbook', title: 'Yard handbook', text: rules.join('\n\n') });
  for (let i = 0; i < 140; i++) await b.feed({ key: `note:${i}`, title: `Note ${i}`, text: `Diesel is dear again, and diesel will stay dear. ${['The limit on the card is the same.', 'The van is back.', 'The pump is fine.'][i % 3]}` });
  const r = await b.search({ query: 'how many litres of diesel may someone take from the pump at once, limit' });
  expect(r.passages.slice(0, 3).find((p) => p.title === 'Yard handbook')?.text).toContain('300 litres');
});

it('forgets the words of a version that was replaced', async () => {
  const own = (await newBrain(db)).brain;
  await own.feed({ key: 'd:1', kind: 'document', title: 'Plan', text: 'We meet at the lighthouse.' });
  await own.feed({ key: 'd:1', kind: 'document', title: 'Plan', text: 'We meet at the boathouse.' });
  expect((await own.search({ query: 'lighthouse' })).passages).toEqual([]);
  expect((await own.search({ query: 'boathouse' })).passages).toHaveLength(1);
});
it('shows the best originals in full and the next ones in a line', async () => {
  const own = (await newBrain(db)).brain;
  for (let i = 0; i < 14; i++) await own.feed({ key: `d:${i}`, kind: 'document', title: `Crane ${i}`, text: `The crane at site ${i} was checked.` });
  const r = await own.search({ query: 'crane checked' });
  expect(r.passages).toHaveLength(10);
  expect(r.more).toHaveLength(4);
  expect(new Set([...r.passages, ...r.more].map((p) => p.sourceId)).size).toBe(14);
});
it('chooses the same documents whether or not the database already knows which words are common', async () => {
  const { brain: big } = await newBrain(db, {});
  const id = big.caller.brain.id;
  await db.inBrain(id, async (sql) => {
    for (let i = 0; i < 60; i++) await feed(sql, { memberId: null, domains: [] }, { key: `doc:${i}`, title: `Weekly ${i}`, text: `The weekly status report.${i % 6 === 1 ? ' The crane is late.' : ''}${i === 7 ? ' Send a barge.' : ''}` });
  });
  const choose = (...asked: string[]) => db.inBrain(id, async (sql) => {
    const { rows } = await sql.query<{ id: string; counts: number[] }>('select id, counts from sources_matching($1::text[], 30, 1000)', [asked.map((w) => `${wordPrefix(id)}:${words(w)[0]}`)]);
    return { ids: rows.map((r) => r.id).sort(), counts: rows[0]?.counts };
  });
  const [blind, onlyCommon] = [await choose('weekly', 'report', 'crane', 'barge'), await choose('weekly', 'report', 'status')];
  expect(blind).toMatchObject({ counts: [30, 30, 10, 1], ids: { length: 10 } });
  expect(onlyCommon.counts).toEqual([30, 30, 30]);
  await db.admin.query('analyze sources');
  expect(await choose('weekly', 'report', 'crane', 'barge')).toEqual(blind);
  const { ids, counts } = await choose('weekly', 'report', 'status');
  expect({ ids: ids.length, counts }).toEqual({ ids: 30, counts: [30, 30, 30] });
});
it('finds what was filed under a code name, when asked for the real one', async () => {
  const model = new Scripted().say(answer(
    [{ ref: 'E1', name: 'Project Falcon', type: 'project' }, { ref: 'E2', name: 'Veridane Diagnostics' }],
    [{ ref: 'C1', subject: 'E1', object: 'E2', relation: 'code_name_for', text: 'Project Falcon is the code name for Veridane Diagnostics.', quote: 'Falcon is Veridane Diagnostics' }]));
  const { brain: deals } = await newBrain(db, { organiser: model });
  const mail = (n: number, title: string, text: string) => deals.feed({ key: `mail:${n}`, kind: 'email', title, author: 'Mei <mei@acme.example>', at: `2026-01-0${n}`, text });
  await mail(1, 'Register', 'Project Falcon is Veridane Diagnostics.');
  await deals.tend();
  await mail(2, 'Project Falcon: call', 'They answer within a day and we would sign again.');
  for (let n = 3; n < 9; n++) await mail(n, `Lunch ${n}`, 'The canteen closes early on Friday.');
  expect((await deals.search({ query: 'Veridane Diagnostics' })).passages.map((p) => p.title)).toContain('Project Falcon: call');
});

it('does not take a question about a company for one about everything that starts with its name', async () => {
  const model = new Scripted().say(answer([{ ref: 'E1', name: 'Veridane Diagnostics' }, { ref: 'E2', name: 'Veridane results portal', type: 'product' }], [
    { ref: 'C1', subject: 'E1', text: 'Veridane Diagnostics runs laboratories.', quote: 'Veridane Diagnostics runs laboratories' },
    { ref: 'C2', subject: 'E2', text: 'The Veridane results portal is late.', quote: 'Veridane results portal is late' }]));
  const { brain } = await newBrain(db, { organiser: model });
  await brain.feed({ key: 'v', kind: 'note', title: 'Veridane', author: 'Mei <mei@acme.example>', at: '2026-01-01', text: 'Veridane Diagnostics runs laboratories. The Veridane results portal is late.' });
  await brain.tend({ skills: false });
  await brain.feed({ key: 'p', kind: 'note', title: 'Status', author: 'Mei <mei@acme.example>', at: '2026-01-02', text: 'The results portal slipped again.' });
  for (let n = 1; n < 9; n++) await brain.feed({ key: `l${n}`, kind: 'note', title: `Lunch ${n}`, author: 'Mei <mei@acme.example>', at: '2026-01-03', text: 'The canteen closes early on Friday.' });
  const found = async (query: string) => (await brain.search({ query })).passages.map((p) => p.title);
  expect(await found('Veridane Diagnostics offer')).toEqual(['Veridane']);
  // The first word alone may mean either.
  expect(await found('Veridane')).toContain('Status');
});
it('gives every document its place before any gets a second part', async () => {
  const { brain: b } = await newBrain(db);
  const about = (n: number) => Array.from({ length: n }, (_, i) => `The heron survey, chapter ${i}: heron nests, heron eggs and the heron survey map. ${`Reeds of plot ${i} stood high. `.repeat(50)}`).join('\n\n');
  for (let i = 0; i < 4; i++) await b.feed({ key: `doc:chapters${i}`, kind: 'document', title: `Chapters ${i}`, at: '2026-02-01', text: about(5) });
  for (let i = 0; i < 6; i++) await b.feed({ key: `doc:short${i}`, kind: 'document', title: `Short ${i}`, at: '2026-02-01', text: `Someone mentioned the heron survey on day ${i}. ${'The canteen served soup again. '.repeat(30)}` });
  const r = await b.search({ query: 'heron survey' });
  const docs = new Set(r.passages.map((p) => p.sourceId));
  expect(docs.size).toBe(10);
  expect(r.passages.length).toBeGreaterThan(10);
  expect(r.passages.length).toBeLessThanOrEqual(15);
});
it('about a name nobody has put on a list looks for its words, and shuts nothing out', async () => {
  const { brain: b } = await newBrain(db);
  await b.feed({ key: 'n:1', title: 'Call', at: '2026-02-01', text: 'Veridane Diagnostics runs 41 laboratories.' });
  await b.feed({ key: 'n:2', title: 'Falcon', at: '2026-02-01', text: 'Project Falcon: the customers of the laboratories praise the couriers.' });
  await b.feed({ key: 'n:3', title: 'Lift', at: '2026-02-01', text: 'The lift is mended.' });
  const found = async (q: object) => { const r = await b.search(q); return [r.passages.map((p) => p.title), r.unknown]; };
  expect(await found({ about: 'Veridane Diagnostics' })).toEqual([['Call'], ['Veridane Diagnostics']]);
  // The papers of a deal go by its code name, and a filter would hide the one that answers.
  const [titles, unknown] = await found({ query: 'customers praise', about: 'Veridane Diagnostics' });
  expect([(titles as string[]).toSorted(), unknown]).toEqual([['Call', 'Falcon'], ['Veridane Diagnostics']]);
  expect(await found({ query: 'laboratories', about: 'Veridane Diagnostics', kind: ['email'] })).toEqual([[], ['Veridane Diagnostics']]);
  // A list is counted, so there it does shut out.
  const all = await b.every({ about: 'Veridane Diagnostics' });
  expect(all.total).toBe(1);
  expect(all.missing.join(' ')).toContain('"Veridane Diagnostics" is not a name this brain knows');
  await expect(b.search({ about: 'Marlowe Stores' })).rejects.toThrow(/Nothing here is called/);
});
it('knows someone by an address that spells their name, and says when they last wrote or got something', async () => {
  const { brain: b } = await newBrain(db);
  const mail = (key: string, at: string, author: string, to: string[], text: string) => b.feed({ key, kind: 'email', title: key, at, author, to, text });
  await mail('m:old', '2026-02-01', 'rumi.tan@acme.example', ['mei@acme.example'], 'Rumi Tan here, about the valuation.');
  await mail('m:new', '2026-05-01', 'mei@acme.example', ['rumi.tan@acme.example'], 'The room is booked.');
  await mail('m:joined', '2026-04-01', 'annekarin_berg@acme.example', ['mei@acme.example'], 'Hello.');
  await mail('m:other', '2026-06-01', 'rumi.tanner@acme.example', ['mei@acme.example', 'tanya.rumi@acme.example'], 'Nothing.');
  const titles = async (person: string) => (await b.search({ person })).passages.map((p) => p.title);
  expect(await titles('Rumi Tan')).toEqual(['m:new', 'm:old']);
  expect(await titles('Tan, Rumi')).toEqual(['m:new', 'm:old']);
  expect(await titles('Rumi X. Tan')).toEqual(['m:new', 'm:old']);
  expect(await titles('Annekarin Berg')).toEqual(['m:joined']);
  expect((await b.search({ from: 'Rumi Tan' })).passages.map((p) => p.title)).toEqual(['m:old']);
  expect((await b.search({ about: 'Rumi Tan' })).contact).toMatchObject({ name: 'Rumi Tan', sources: 2, last: expect.stringMatching(/^2026-05-01/) as string });
  expect((await b.search({ query: 'valuation' })).contact).toBeNull();
});

it('takes somebody for nobody whose name only holds theirs', async () => {
  const { brain: b } = await newBrain(db);
  const from = (key: string, author: string) => b.feed({ key, kind: 'email', title: key, author, to: ['Mei <mei@acme.example>'], text: 'The budget is ready.', at: '2026-03-02' });
  await from('m:brian', 'Brian Tan <brian@x.example>');
  await from('m:chen', '陈伟 <cw@x.example>');
  expect((await b.search({ query: 'Ian Tan' })).contact).toBeNull();
  expect((await b.every({ from: 'Ian Tan' })).total).toBe(0);
  expect((await b.every({ from: 'ian' })).total).toBe(0);
  expect((await b.every({ to: 'cme' })).total).toBe(0);
  await from('m:ian', 'Tan, Ian <ian@x.example>');
  expect((await b.every({ from: 'ian' })).sources.map((s) => s.title)).toEqual(['m:ian']);
  expect((await b.every({ person: 'brian tan' })).total).toBe(1);
  expect((await b.every({ to: 'acme.example' })).total).toBe(3);
  // A script without spaces has no edges between a family name and the rest.
  expect((await b.every({ from: '陈' })).total).toBe(1);
});
