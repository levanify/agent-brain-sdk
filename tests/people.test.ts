/** Who is who when mail is as messy as it is. Each of these went wrong with a real model before it was a test. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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
  });
});

describe('people', () => {
  it('are not joined because a first name they also go by is the same', async () => {
    const { brain } = await told(
      says('David Lim runs the office move.', person('David Lim', { also: ['David'] })),
      says('David will order the cranes.', person('David (surname not given)', { also: ['David'] })));
    expect(await people(brain)).toEqual(['David', 'David Lim']);
    expect(await questions(brain)).toEqual([expect.stringMatching(/"David( Lim)?" and "David( Lim)?"/)]);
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
