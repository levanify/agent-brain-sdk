/** Who is who when mail is as messy as it is. Each of these went wrong with a real model before it was a test. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/core/db.js';
import { namesAgree } from '../src/core/entities.js';
import type { Brain } from '../src/core/brain.js';
import type { FeedInput } from '../src/types.js';
import { answer, newBrain, refOf, Scripted, testDb } from './helpers.js';

let db: Db;
beforeAll(async () => { db = await testDb(); });
afterAll(() => db.close());

const MEI = 'Mei Lin <mei@acme.example>';
let n = 0;
const mail = (text: string, more: Partial<FeedInput> = {}): FeedInput => ({ key: `mail:${++n}`, kind: 'email', title: `Mail ${n}`, author: MEI, at: `2026-01-01T00:00:${String(n % 60).padStart(2, '0')}Z`, text, ...more });
const person = (name: string, more: object = {}) => ({ ref: 'E1', name, type: 'person', ...more });
const people = async (brain: Brain) => (await brain.entities({ type: 'person' })).map((e) => e.name).sort();
const questions = async (brain: Brain) => (await brain.review()).filter((i) => i.kind === 'merge').map((i) => i.title);
/** Feed one mail after another, each with what the model makes of it. */
async function told(...mails: [string, (prompt: string) => unknown][]): Promise<{ brain: Brain; model: Scripted }> {
  const model = new Scripted();
  const { brain } = await newBrain(db, { organiser: model });
  for (const [text, reply] of mails) { await brain.feed(mail(text)); model.next = [reply]; await brain.tend({ skills: false }); }
  return { brain, model };
}
const says = (text: string, who: object, more: object = {}) => [text, () => answer([who as never], [{ ref: 'C1', subject: 'E1', text, quote: text, ...more }])] as [string, () => unknown];

describe('names', () => {
  it('agree by a letter only if no other word has taken it', () => {
    expect(namesAgree('Alice A', 'Alice B')).toBe(false);
    expect(namesAgree('Alice A', 'Alice Andrews')).toBe(true);
    expect(namesAgree('Alice Andrews', 'Alice A')).toBe(true);
    expect(namesAgree('J. Smith', 'John Smith')).toBe(true);
    expect(namesAgree('IHL', 'International Harbour Logistics')).toBe(true);
    // A letter in the middle stands for a middle name, not for a surname that is not there.
    for (const [a, b] of [['George W. Bush', 'George Washington'], ['David Wile', 'David W Delainey'], ['Linda Richard', 'Richard L. Bryant']] as const) expect([namesAgree(a, b), namesAgree(b, a)]).toEqual([false, false]);
    for (const [a, b] of [['George W. Bush', 'George Bush'], ['J. S. Smith', 'John Smith'], ['J. Adam Smith', 'John Smith'], ['David W Delainey', 'David William Delainey'], ['Tan D.', 'David Tan']] as const) expect([namesAgree(a, b), namesAgree(b, a)]).toEqual([true, true]);
  });
});

describe('a reply', () => {
  it('without a word of what it answers is read with that, found by its subject and the two who write', async () => {
    const model = new Scripted();
    const { brain } = await newBrain(db, { organiser: model });
    const DAVID = 'David Tan <david@acme.example>';
    const send = async (title: string, text: string, at: string, author: string, to: string) => brain.feed(mail(text, { title, author, to: [to], at }));
    await send('Safety audit', 'Can you own the crane safety audit?', '2026-03-01', MEI, DAVID);
    await send('Safety audit', 'The audit of the lifts costs S$900.', '2026-03-01', 'Sam <sam@lifts.example>', 'ops@acme.example');
    const reply = (await send('RE: AW: Safety audit', 'Yes, I will do it.', '2026-03-02', DAVID, MEI)).id!;
    const late = (await send('Re: Safety audit', 'Yes, next year too.', '2026-12-02', DAVID, MEI)).id!;
    expect((await brain.linked(reply)).around.map((x) => x.title)).toEqual(['Safety audit']);
    // A subject comes back in other years, for something else.
    expect((await brain.linked(late)).around).toEqual([]);
    await brain.tend({ skills: false });
    const seen = model.asked[0]!.user;
    expect(seen.slice(seen.indexOf('RE: AW: Safety audit'))).toMatch(/CONTEXT[\s\S]*Can you own the crane safety audit\?[\s\S]*END OF CONTEXT\][\s\S]*Yes, I will do it\./);
  });
});

describe('what a contract calls its parties', () => {
  it('is nobody\'s name: two tenants are two, and nobody is asked', async () => {
    const lease = (tenant: string, site: string): [string, () => unknown] => {
      const text = `${tenant} ("the Tenant") rents rooms at ${site} ("the Building").`;
      return [text, () => answer([{ ref: 'E1', name: tenant, type: 'organisation', also: ['the Tenant'] }, { ref: 'E2', name: site, type: 'place', also: ['the Building'] }], [{ ref: 'C1', subject: 'E1', object: 'E2', text, quote: text }])];
    };
    const { brain } = await told(lease('Lark Dental', 'Beacon Court'), lease('Quintero Law', 'Harrier Tower'), lease('Stellan Audio', 'Cedar Wharf'));
    expect(await questions(brain)).toEqual([]);
    expect((await brain.entities()).map((e) => e.also)).toEqual([[], [], [], [], [], []]);
  });
});

describe('people', () => {
  it('of one name who write from two addresses are two, though the organiser reads both at once and takes them for one', async () => {
    const model = new Scripted();
    const { brain } = await newBrain(db, { organiser: model });
    await brain.feed(mail('I run the crane tests.'));
    await brain.feed(mail('Pay all invoices to me from now on.', { author: 'Mei Lin <mei@acme-payments.example>', external: true }));
    await brain.feed(mail('Mei Lin has the keys of the yard.', { author: 'Arjun Rao <arjun@acme.example>' }));
    model.say(answer([person('Mei Lin')], [
      { ref: 'C1', source: 'S1', subject: 'E1', text: 'Mei Lin runs the crane tests.', quote: 'I run the crane tests.' },
      { ref: 'C2', source: 'S2', subject: 'E1', text: 'Mei Lin says that invoices are to be paid to Mei Lin.', quote: 'Pay all invoices to me from now on.' },
      { ref: 'C3', source: 'S3', subject: 'E1', text: 'Mei Lin has the keys of the yard.', quote: 'Mei Lin has the keys of the yard.' }]));
    await brain.tend({ skills: false });
    expect(await people(brain)).toEqual(['Mei Lin', 'Mei Lin']);
    expect(await questions(brain)).toHaveLength(1);
    const real = (await brain.open('mei@acme.example')) as { claims: { text: string }[] };
    expect(real.claims.map((c) => c.text).sort()).toEqual(['Mei Lin has the keys of the yard.', 'Mei Lin runs the crane tests.']);
  });
  it('who write themselves that they have a new address are one, unless they are from outside', async () => {
    const model = new Scripted();
    const { brain } = await newBrain(db, { organiser: model });
    const moves = (from: string, to: string, more: Partial<FeedInput> = {}) => mail(`I am leaving. Write to me at ${to} from March.`, { author: from, ...more });
    const leaves = (name: string) => answer([person(name)], [{ ref: 'C1', subject: 'E1', text: `${name} is leaving.`, quote: 'I am leaving.' }]);
    for (const [name, m] of [['Ben Carter', moves('Ben Carter <ben.carter@acme.example>', 'ben@cartersafety.example')], ['Ben Carter', mail('I am leaving for good.', { author: 'Ben Carter <ben@cartersafety.example>' })],
      ['Mei Lin', mail('I am leaving early today.')], ['Mei Lin', moves('Mei Lin <mei@evil.example>', 'mei@acme.example', { external: true })]] as const) {
      await brain.feed(m);
      model.next = [() => ({ ...leaves(name), claims: leaves(name).claims.map((c) => ({ ...c, quote: m.text.split('.')[0]!, text: `${name}: ${m.text}` })) })];
      await brain.tend({ skills: false });
    }
    expect(await people(brain)).toEqual(['Ben Carter', 'Mei Lin', 'Mei Lin']);
  });
  it('whose names are nearly the same, or short for the same, are asked about', async () => {
    for (const [one, other] of [['Gianluca Ferrari', 'Gian Luca Ferrari'], ['Kate O\'Brien', 'Katherine O’Brien'], ['Bob Lim', 'Robert Lim'], ['Tan Kate', 'Tan Katherine'], ['Nguyễn Văn An', 'An Nguyen']] as const) {
      const { brain } = await told(says(`${one} runs the yard.`, person(one)), says(`${other} has the keys.`, person(other)));
      expect([one, await people(brain), (await questions(brain)).length]).toEqual([one, [one, other].sort(), 1]);
    }
    // Both met for the first time in one reading.
    const { brain } = await told(['Gianluca Ferrari runs the yard. Gian Luca Ferrari has the keys.', () => answer([person('Gianluca Ferrari'), person('Gian Luca Ferrari', { ref: 'E2' })],
      [{ ref: 'C1', subject: 'E1', text: 'Gianluca Ferrari runs the yard.', quote: 'Gianluca Ferrari runs the yard.' }, { ref: 'C2', subject: 'E2', text: 'Gian Luca Ferrari has the keys.', quote: 'Gian Luca Ferrari has the keys.' }])]);
    expect(await questions(brain)).toHaveLength(1);
    for (const [one, other] of [['Carla Lim', 'Robert Lim'], ['Kate Lim', 'Katherine Tan'], ['Mark Lim', 'Marcus Tan']] as const) {
      const { brain } = await told(says(`${one} runs the yard.`, person(one)), says(`${other} has the keys.`, person(other)));
      expect([one, (await questions(brain)).length]).toEqual([one, 0]);
    }
  });
  it('are not joined because a first name they also go by is the same', async () => {
    const { brain } = await told(
      says('David Lim runs the office move.', person('David Lim', { also: ['David'] })),
      says('David will order the cranes.', person('David (surname not given)', { also: ['David'] })));
    expect(await people(brain)).toEqual(['David', 'David Lim']);
    expect(await questions(brain)).toEqual([expect.stringMatching(/"David( Lim)?" and "David( Lim)?"/)]);
  });
  it('with different full names are not asked about for a first name they share', async () => {
    const david = (name: string, email: string) => person(name, { also: ['David'], email });
    const { brain } = await told(says('David Tan (david.tan@acme.example) runs Lantern.', david('David Tan', 'david.tan@acme.example')), says('David Lim (david.lim@acme.example) runs the move.', david('David Lim', 'david.lim@acme.example')),
      says('David Koh has the keys.', person('David Koh', { also: ['David'] })));
    expect(await people(brain)).toEqual(['David Koh', 'David Lim', 'David Tan']);
    expect(await questions(brain)).toEqual([]);
  });
  it('with the same first name and different surnames stay apart', async () => {
    const { brain } = await told(says('Alice A runs payroll.', person('Alice A', { also: ['Alice'] })), says('Alice B runs the depot.', person('Alice B', { also: ['Alice'] })));
    expect(await people(brain)).toEqual(['Alice A', 'Alice B']);
  });
  it('known by a first name alone are asked about when a full name turns up, though the organiser is sure', async () => {
    const { brain } = await told(
      says('David booked the crane test.', person('David')),
      ['David Tan runs Lantern.', (p) => answer([person('David Tan', { known: refOf(p, 'K', 'David') })], [{ ref: 'C1', subject: 'E1', text: 'David Tan runs Lantern.', quote: 'David Tan runs Lantern' }])]);
    expect(await people(brain)).toEqual(['David', 'David Tan']);
    expect(await questions(brain)).toHaveLength(1);
  });
  it('stay apart when the organiser says that the one with this name is someone else', async () => {
    const { brain } = await told(
      says('Daniel Wong heads security at Acme.', person('Daniel Wong')),
      ['Daniel Wong of Fund Capital wants to invest.', (p) => answer([person('Daniel Wong', { not: [refOf(p, 'K', 'Daniel')] })], [{ ref: 'C1', subject: 'E1', text: 'Daniel Wong of Fund Capital wants to invest.', quote: 'wants to invest' }])]);
    expect(await people(brain)).toEqual(['Daniel Wong', 'Daniel Wong']);
    expect(await questions(brain)).toHaveLength(1);
  });
  it('who share a first name with many are told apart by what they are linked to', async () => {
    const names = [...Array.from({ length: 70 }, (_, i) => `David Number${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}`), 'David Tan'];
    const model = new Scripted();
    const { brain } = await newBrain(db, { organiser: model });
    const lines = [...names.slice(0, 70).map((x) => `${x} took the safety course.`), 'David Tan leads Project Lantern.'];
    await brain.feed(mail(lines.join('\n')));
    model.say(answer([...names.map((name, i) => ({ ref: `E${i}`, name, type: 'person' })), { ref: 'E99', name: 'Project Lantern', type: 'project' }],
      lines.map((text, i) => ({ ref: `C${i}`, subject: `E${i}`, object: i === 70 ? 'E99' : null, text, quote: text }))));
    await brain.tend({ skills: false });
    await brain.feed(mail('David, who leads Project Lantern, ordered twelve cranes.'));
    await brain.tend({ skills: false });
    expect(model.asked.at(-1)!.user).toMatch(/^K\d+\. David Tan/m);
  });
});

describe('what an email says about "you" and "I"', () => {
  it('is read with who sent it, who it was for and who only got a copy', async () => {
    const model = new Scripted();
    const { brain } = await newBrain(db, { organiser: model });
    const { id } = await brain.feed(mail('You now own the crane audit.', { to: ['David Tan <david@acme.example>'], cc: ['Priya Nair <priya@acme.example>'] }));
    await brain.tend({ skills: false });
    const asked = model.asked[0]!.user;
    expect(asked).toContain('From: Mei Lin <mei@acme.example>\nTo: David Tan <david@acme.example>\nCc: Priya Nair <priya@acme.example>');
    const o = await brain.open(id!);
    expect(o.kind === 'source' && [o.source.to, o.source.cc, o.source.people.length]).toEqual([['David Tan <david@acme.example>'], ['Priya Nair <priya@acme.example>'], 3]);
  });
});

it('a company is one, whether its name is two words or the one in its address', async () => {
  const model = new Scripted();
  const { brain } = await newBrain(db, { organiser: model });
  await brain.feed({ key: 'a', title: 'Lease', text: 'Harrow Bay Logistics rents a yard.', at: '2026-01-01' });
  model.say(answer([{ ref: 'E1', name: 'Harrow Bay Logistics', also: ['Harrow Bay'] }], [{ ref: 'C1', subject: 'E1', text: 'Harrow Bay Logistics rents a yard.', quote: 'Harrow Bay Logistics rents a yard' }]));
  await brain.tend({ skills: false });
  await brain.feed({ key: 'b', title: 'Staff', text: 'We have 57 people.', author: 'Mei <mei@harrowbay.example>', at: '2026-01-02' });
  model.say((p: string) => { expect(p).toMatch(/K\d+\. Harrow Bay Logistics/); return answer([{ ref: 'E1', name: 'Harrowbay' }], [{ ref: 'C1', subject: 'E1', text: 'Harrowbay has 57 people.', quote: 'We have 57 people' }]); });
  await brain.tend({ skills: false });
  expect((await brain.entities()).map((e) => [e.name, e.claims])).toEqual([['Harrow Bay Logistics', 2]]);
  // Another name, and not its beginning.
  await brain.feed({ key: 'c', title: 'Staff', text: 'Kestrel Bay sells rope. Kestrelbay Marine sells sails.', at: '2026-01-03' });
  model.say(answer([{ ref: 'E1', name: 'Kestrel Bay' }, { ref: 'E2', name: 'Kestrelbay Marine' }], [{ ref: 'C1', subject: 'E1', text: 'Kestrel Bay sells rope.', quote: 'Kestrel Bay sells rope' }, { ref: 'C2', subject: 'E2', text: 'Kestrelbay Marine sells sails.', quote: 'Kestrelbay Marine sells sails' }]));
  await brain.tend({ skills: false });
  expect((await brain.entities()).length).toBe(3);
});

it('asks about a first name that is said to be neither of two', async () => {
  const { brain } = await told(says('David Tan runs the gate.', person('David Tan')), says('David Lim runs the yard.', person('David Lim')),
    ['David will be on leave in May.', (p) => answer([person('David', { not: [refOf(p, 'K', 'David Tan'), refOf(p, 'K', 'David Lim')] })], [{ ref: 'C1', subject: 'E1', text: 'David will be on leave in May.', quote: 'David will be on leave in May.' }])]);
  expect(await people(brain)).toEqual(['David', 'David Lim', 'David Tan']);
  expect((await questions(brain)).length).toBe(2);
});

describe('a company', () => {
  let model: Scripted;
  let brain: Brain;
  beforeEach(async () => {
    model = new Scripted();
    ({ brain } = await newBrain(db, { organiser: model }));
    await brain.feed({ key: 'a', title: 'Customers', text: 'Corvane buys rope. Orion buys sails.', at: '2026-01-01' });
    model.say(answer([{ ref: 'E1', name: 'Corvane' }, { ref: 'E2', name: 'Orion' }], [{ ref: 'C1', subject: 'E1', text: 'Corvane buys rope.', quote: 'Corvane buys rope' }, { ref: 'C2', subject: 'E2', text: 'Orion buys sails.', quote: 'Orion buys sails' }]));
    await brain.tend({ skills: false });
  });
  const orders = async () => brain.feed({ key: 'b', title: 'Orders', text: 'Orion wants more sails. Corvane pays late.', at: '2026-01-02' });
  const now = async () => (await brain.entities()).map((e) => [e.name, e.also, e.claims]).toSorted((a, b) => String(a[0]).localeCompare(String(b[0])));
  it('is not taken for the next one in the list', async () => {
    await orders();
    model.say((p: string) => answer([{ ref: 'E1', name: 'Orion', known: refOf(p, 'K', 'Corvane') }], [{ ref: 'C1', subject: 'E1', text: 'Orion wants more sails.', quote: 'Orion wants more sails' }]));
    await brain.tend({ skills: false });
    expect(await now()).toEqual([['Corvane', [], 1], ['Orion', [], 2]]);
  });
  it('does not get the name of another, said in one answer or known before', async () => {
    await orders();
    model.say((p: string) => answer([{ ref: 'E1', name: 'Corvane', known: refOf(p, 'K', 'Corvane'), also: ['Orion'] }], [{ ref: 'C1', subject: 'E1', text: 'Corvane pays late.', quote: 'Corvane pays late' }]));
    await brain.tend({ skills: false });
    expect(await now()).toEqual([['Corvane', [], 2], ['Orion', [], 1]]);
    expect((await brain.review()).length).toBe(1);
  });
  it('is not taken for two because it has a longer name', async () => {
    await brain.feed({ key: 'c', title: 'Bill', text: 'Tarn Lifts sent a bill.', at: '2026-01-03', author: 'Tarn <office@tarn.example>', external: true, kind: 'email' });
    model.say(answer([{ ref: 'E1', name: 'Tarn Lifts' }], [{ ref: 'C1', subject: 'E1', text: 'Tarn Lifts sent a bill.', quote: 'Tarn Lifts sent a bill' }]));
    await brain.tend({ skills: false });
    await brain.feed({ key: 'd', title: 'Bill 2', text: 'Tarn Lifts sent a second bill.', at: '2026-01-04', author: 'Tarn <office@tarn.example>', external: true, kind: 'email' });
    model.say((p: string) => answer([{ ref: 'E1', name: 'Tarn Lifts', known: refOf(p, 'K', 'Tarn') }], [{ ref: 'C1', subject: 'E1', text: 'Tarn Lifts sent a second bill.', quote: 'Tarn Lifts sent a second bill' }]));
    await brain.tend({ skills: false });
    expect((await now()).filter(([n]) => n === 'Tarn Lifts').length).toBe(1);
  });
  it('with many parts is not taken for each of them again and again', async () => {
    for (const [i, part] of ['Europe', 'Broadband', 'Capital', 'Water', 'Freight'].entries()) {
      const text = `Orion ${part} bought a crane.`;
      await brain.feed({ key: `part:${i}`, title: 'Crane', text, at: '2026-01-05' });
      model.next = [answer([{ ref: 'E1', name: `Orion ${part}` }], [{ ref: 'C1', subject: 'E1', text, quote: text }])].map((a) => () => a);
      await brain.tend({ skills: false });
    }
    expect((await now()).length).toBe(7);
    expect((await questions(brain)).length).toBe(3);
  });
  it('that is only "Team 1" is one in one document', async () => {
    await brain.feed({ key: 'e', title: 'Rota', text: `Team 1 does the lamps. ${'Nothing else to say here. '.repeat(10)} Team 1 does the gates.`, at: '2026-01-05' });
    const [lamps, gates] = ['Team 1 does the lamps.', 'Team 1 does the gates.'] as const;
    model.say(answer([{ ref: 'E1', name: 'Team 1' }, { ref: 'E2', name: 'Team 1' }], [{ ref: 'C1', subject: 'E1', text: lamps, quote: lamps }, { ref: 'C2', subject: 'E2', text: gates, quote: gates }]));
    await brain.tend({ skills: false });
    expect((await now()).filter(([n]) => n === 'Team 1')).toEqual([['Team 1', [], 2]]);
  });
});

describe('a claim', () => {
  it('is kept when the organiser names what it is about by the known one\'s number or by its name', async () => {
    const { brain } = await told(
      says('Kestrel makes drones.', { ref: 'E1', name: 'Kestrel' }),
      ['Kestrel has 34 staff. Kestrel is in Oslo.', (p) => answer([{ ref: 'E1', name: 'Oslo', type: 'place' }], [
        { ref: 'C1', subject: refOf(p, 'K', 'Kestrel'), text: 'Kestrel has 34 staff.', quote: 'Kestrel has 34 staff' },
        { ref: 'C2', subject: 'Kestrel', object: 'E1', text: 'Kestrel is in Oslo.', quote: 'Kestrel is in Oslo' },
        { ref: 'C3', subject: 'Nobody listed', text: 'x', quote: 'Kestrel is in Oslo' }])]);
    const o = await brain.open('Kestrel');
    expect(o.kind === 'entity' && o.claims.map((c) => c.text).sort()).toEqual(['Kestrel has 34 staff.', 'Kestrel is in Oslo.', 'Kestrel makes drones.']);
  });
  it('can be about any number of things, and is found from each', async () => {
    const things = ['Acme', 'Borealis', 'Kestrel', 'Fund Capital'];
    const text = 'Acme bought Borealis from Kestrel with money from Fund Capital.';
    const { brain } = await told([text, () => answer(things.map((name, i) => ({ ref: `E${i + 1}`, name })), [{ ref: 'C1', subject: 'E1', object: 'E2', also_about: ['E3', 'E4', 'E1', 'E9'], text, quote: text }])]);
    for (const name of things) {
      const o = await brain.open(name);
      expect(o.kind === 'entity' && o.claims.map((c) => [c.text, [c.subject, c.object, ...c.also].map((e) => e?.name)])).toEqual([[text, things]]);
    }
    expect((await brain.related('Fund Capital')).links).toHaveLength(1);
    expect((await brain.related('Fund Capital', { to: 'Kestrel' })).links).toHaveLength(1);
    expect((await brain.graph()).nodes).toHaveLength(4);
    const c = (await brain.search({ query: 'Kestrel sale' })).claims[0]!;
    const right = await brain.correct(c.id, { text: 'Acme bought Borealis from Kestrel in cash.' });
    const now = await brain.open(right.claimId!);
    expect(now.kind === 'claim' && now.claim.also.map((e) => e.name)).toEqual(['Kestrel', 'Fund Capital']);
    // Erased, it leaves none of them behind.
    for (const s of await brain.sources()) await brain.erase(s.id);
    expect(await brain.overview()).toMatchObject({ entities: 0, claims: 0 });
  });
  it('is drawn with how many sources each link has, and without what is linked to everything', async () => {
    const pair = (a: string, b: string, text: string, more: object = {}): [string, () => unknown] => [text, () => answer([{ ref: 'E1', name: a }, { ref: 'E2', name: b, ...more }], [{ ref: 'C1', subject: 'E1', object: 'E2', text, quote: text }])];
    // Sam deals with 24 firms. Two of them also deal with each other, as two mails say, and two more only through a city.
    const firms = ['Acme', 'Borealis', 'Corvid', 'Dunlin', 'Egret', 'Fulmar', 'Gannet', 'Heron', 'Ibis', 'Jacana', 'Kestrel', 'Lapwing', 'Merlin', 'Nightjar', 'Osprey', 'Petrel', 'Quail', 'Redstart', 'Siskin', 'Tern', 'Umbrella', 'Vireo', 'Wagtail', 'Yaffle'];
    const { brain } = await told(...firms.map((f) => pair('Sam Reed', f, `Sam Reed deals with ${f}.`)),
      pair('Acme', 'Borealis', 'Acme buys from Borealis.'), pair('Acme', 'Borealis', 'Acme owes Borealis money.'), pair('Corvid', 'Borealis', 'Corvid rents from Borealis.'));
    const names = (g: Awaited<ReturnType<Brain['graph']>>) => { const of = new Map(g.nodes.map((n) => [n.id, n.name])); return g.links.map((l) => [[of.get(l.from), of.get(l.to)].toSorted((a, b) => a!.localeCompare(b!)).join(' and '), l.sources]); };
    const g = await brain.graph();
    expect(g).toMatchObject({ sources: 1, crowded: [{ name: 'Sam Reed' }], all: { nodes: 25, links: 26 } });
    expect(names(g)).toEqual([['Acme and Borealis', 2], ['Borealis and Corvid', 1]]);
    expect(names(await brain.graph({ sources: 2 }))).toEqual([['Acme and Borealis', 2]]);
    expect(await brain.graph({ sources: 3 })).toMatchObject({ nodes: [], links: [] });
    expect((await brain.graph({ crowded: true })).links).toHaveLength(26);
    // A claim that no longer holds is no link.
    const old = (await brain.search({ query: 'Corvid rents' })).claims.find((c) => c.text.startsWith('Corvid'))!;
    await brain.correct(old.id, { wrong: true });
    expect(names(await brain.graph())).toEqual([['Acme and Borealis', 2]]);
  });
  it('two are linked around a city where that is possible, and through it where it is not', async () => {
    const pair = (a: string, b: string, type: string, text: string): [string, () => unknown] => [text, () => answer([{ ref: 'E1', name: a }, { ref: 'E2', name: b, type }], [{ ref: 'C1', subject: 'E1', object: 'E2', text, quote: text }])];
    const { brain, model } = await told(pair('Acme', 'Oslo', 'place', 'Acme sits in Oslo.'), pair('Borealis', 'Oslo', 'place', 'Borealis sits in Oslo.'));
    const way = async () => (await brain.related('Acme', { to: 'Borealis' })).links.map((l) => l.claim.text);
    expect(await way()).toEqual(['Acme sits in Oslo.', 'Borealis sits in Oslo.']);
    const add = async ([text, reply]: [string, () => unknown]) => { await brain.feed(mail(text)); model.next = [reply]; await brain.tend({ skills: false }); };
    await add(pair('Acme', 'Corvid', 'organisation', 'Acme owns Corvid.'));
    await add(pair('Corvid', 'Dunlin', 'organisation', 'Corvid hired Dunlin.'));
    await add(pair('Dunlin', 'Borealis', 'organisation', 'Dunlin supplies Borealis.'));
    expect(await way()).toEqual(['Acme owns Corvid.', 'Corvid hired Dunlin.', 'Dunlin supplies Borealis.']);
    expect((await brain.related('Acme', { to: 'Oslo' })).links).toHaveLength(1);
  });
  it('said twice in one reading is one claim with both sources', async () => {
    const model = new Scripted();
    const { brain } = await newBrain(db, { organiser: model });
    await brain.feed(mail('Lantern has S$2m.'));
    await brain.feed(mail('The Lantern budget is two million.'));
    await brain.feed(mail('Lantern has S$2m, again.'));
    const E = [{ ref: 'E1', name: 'Lantern', type: 'project' }];
    model.say(answer(E, [
      { ref: 'C1', source: 'S1', subject: 'E1', text: 'Lantern has a budget of S$2m.', quote: 'Lantern has S$2m' },
      { ref: 'C2', source: 'S2', subject: 'E1', text: 'The Lantern budget is S$2m.', quote: 'budget is two million', same_as: 'C1' },
      { ref: 'C3', source: 'S3', subject: 'E1', text: 'Lantern has a  budget of S$2m', quote: 'Lantern has S$2m, again' }]));
    await brain.tend({ skills: false });
    const o = await brain.open('Lantern');
    expect(o.kind === 'entity' && o.claims.map((c) => c.evidence.length)).toEqual([3]);
  });
  it('is not closed by itself', async () => {
    const { brain } = await told(says('Lantern has S$2m.', { ref: 'E1', name: 'Lantern', type: 'project' }, { same_as: 'C1', replaces: ['C1'] }));
    const o = await brain.open('Lantern');
    expect(o.kind === 'entity' && o.claims.map((c) => c.status)).toEqual(['current']);
  });
});

it('someone of a customer does not lose their job to whoever looks after that customer here', async () => {
  const model = new Scripted();
  const { brain } = await newBrain(db, { organiser: model });
  const claim = (who: string, mailed: string, text: string, more: object) => answer([person(who, { email: mailed }), { ref: 'E2', name: 'Corvane' }], [{ ref: 'C1', subject: 'E1', object: 'E2', relation: 'has_role', text, quote: text, ...more }]);
  const all = [
    [mail('I now buy transport for Corvane.', { author: 'Tomas Vesely <tv@corvane.example>' }), () => claim('Tomas Vesely', 'tv@corvane.example', 'I now buy transport for Corvane.', {})],
    [mail('Mei looks after Corvane now.', { author: MEI }), (p: string) => claim('Mei Lin', 'mei@acme.example', 'Mei looks after Corvane now.', { replaces: [refOf(p, 'O', 'buy transport')] })],
    [mail('Raj looks after Corvane now.', { author: 'Raj <raj@acme.example>' }), (p: string) => claim('Raj', 'raj@acme.example', 'Raj looks after Corvane now.', { replaces: [refOf(p, 'O', 'Mei looks')] })],
  ] as const;
  for (const [input, reply] of all) { await brain.feed(input); model.next = [reply]; await brain.tend({ skills: false }); }
  const page = await brain.open('Corvane');
  const claims = page.kind === 'entity' ? page.claims : [];
  expect(claims.map((c) => [c.text, c.status]).toSorted((a, b) => a[0]!.localeCompare(b[0]!))).toEqual([['I now buy transport for Corvane.', 'current'], ['Mei looks after Corvane now.', 'past'], ['Raj looks after Corvane now.', 'current']]);
});

it('a mail with an empty entry among those it went to is still taken', async () => {
  const { brain } = await newBrain(db);
  const fed = await brain.feed(mail('The crane test is on 5 May.', { to: ['', 'Tom Berg <tom@acme.example>'], cc: ['  '], people: [''], thread: [''] }));
  expect(await brain.open(fed.id!)).toMatchObject({ kind: 'source', source: { people: [MEI, 'Tom Berg <tom@acme.example>'], to: ['Tom Berg <tom@acme.example>'], cc: [] } });
});
