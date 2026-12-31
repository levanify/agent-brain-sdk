import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Brain } from '../src/index.js';
import type { Db } from '../src/index.js';
import type { LabelAnswer } from '../src/core/labeller.js';
import { UnusableAnswer } from '../src/core/models.js';
import { due } from './inside.js';
import { newBrain, Scripted, testDb } from './helpers.js';

let db: Db;
beforeAll(async () => { db = await testDb(); });
afterAll(() => db.close());

type Doc = Partial<LabelAnswer['documents'][number]>;
const label = (type: string, value: string, parts: number[] = [0]) => ({ type, value, parts });
/** The answer for each document by its title, whatever order they are asked in. */
class Labeller extends Scripted {
  constructor(private readonly by: Record<string, Doc>) { super(); }
  override async complete(input: { system: string; user: string; schema: object }) {
    this.asked.push(input);
    const documents = [...input.user.matchAll(/<source ref="(D\d+)">\nTitle: (.*)/g)].map(([, ref, title]) => ({ ref: ref!, labels: [], same: [], new_topic: null, written: null, ...this.by[title!] }));
    return { json: { documents }, inputTokens: 10, outputTokens: 1 };
  }
}
async function told(by: Record<string, Doc>) {
  const model = new Labeller(by);
  const made = await newBrain(db, { labeller: model });
  const feed = async (title: string, text: string, more: object = {}) => (await made.brain.feed({ key: `d:${title}`, title, text, at: '2026-03-01', ...more })).id!;
  return { ...made, model, feed };
}
const about = async (brain: Brain, name: string | string[]) => (await brain.search({ about: name })).passages.map((p) => p.title).sort();
const names = async (brain: Brain, type?: string) => (await brain.entities({ type })).map((e) => e.name).sort();

describe('what a model says about a text', () => {
  it('is kept only where the names really stand there, and in parts there are', async () => {
    const { brain, feed } = await told({ Offer: { labels: [label('organisation', 'Kestrel Robotics'), label('organisation', 'Globex'), label('organisation', 'the Supplier'), label('ship', 'Kestrel Robotics'), label('project', 'Lantern', [7]), label('person', 'Mei Tan', [9])] } });
    await feed('Offer', 'Kestrel Robotics, the Supplier, offers four drones for Lantern.');
    expect((await brain.tend()).labelled).toMatchObject({ sources: 1, dropped: 4 });
    expect((await brain.search({ query: 'drones' })).passages[0]!.labels).toEqual(['organisation: Kestrel Robotics', 'project: Lantern']);
    expect(await names(brain)).toEqual(['Kestrel Robotics', 'Lantern']);
  });
  it('is completed by code, which finds the name in the other parts, and never by the likes of it', async () => {
    const { brain, feed } = await told({ Handbook: { labels: [label('organisation', 'Harbour Fund', [1])] } });
    const id = await feed('Handbook', ['# One\n\nHarbour Fund pays.', '# Two\n\nThey pay late.', '# Three\n\nThe fund in the harbour is another one.', '# Four\n\nWrite to HARBOUR FUND.'].join('\n\n'));
    await brain.tend();
    const r = await brain.search({ query: 'pay fund harbour write late', within: id });
    expect(Object.fromEntries(r.passages.map((p) => [p.heading, p.labels.length]))).toEqual({ One: 1, Two: 1, Three: 0, Four: 1 });
  });
  it('is not taken for a text that changed meanwhile, and a new version gets its own', async () => {
    const { brain, feed, model } = await told({ Plan: { labels: [label('project', 'Lantern'), label('project', 'Orchard')] } });
    await feed('Plan', 'Lantern starts in May.');
    await brain.tend();
    await feed('Plan', 'Orchard starts in May.');
    expect(await brain.search({ query: 'starts May' })).toMatchObject({ passages: [{ labels: [] }] });
    await brain.tend();
    expect(model.asked).toHaveLength(2);
    expect((await brain.search({ query: 'starts May' })).passages.map((p) => p.labels)).toEqual([['project: Orchard']]);
    // Nothing names the old project any more.
    expect(await names(brain)).toEqual(['Orchard']);
  });
  it('includes the day it was written, if that is really there and nobody gave another', async () => {
    const said = (date: string, quote: string) => ({ written: { date, quote } });
    const { brain, feed } = await told({
      Lease: said('2026-01-10', 'signed on 10 January 2026'), Made: said('2026-01-10', 'signed on 10 January 2026'), Wrong: said('2026-02-11', 'signed on 10 January 2026'), Given: said('2026-01-10', 'signed on 10 January 2026'),
    });
    await feed('Lease', 'Between us and the baker, signed on 10 January 2026.', { at: undefined });
    await feed('Made', 'A paper without a day.', { at: undefined });
    await feed('Wrong', 'Between us and the tailor, signed on 10 January 2026.', { at: undefined });
    await feed('Given', 'A copy of what was signed on 10 January 2026.', { at: '2026-05-05' });
    await brain.tend();
    expect(Object.fromEntries((await brain.look()).sources.map((s) => [s.title, s.at?.slice(0, 10) ?? null]))).toEqual({ Lease: '2026-01-10', Made: null, Wrong: null, Given: '2026-05-05' });
  });
  it('goes with the source, and so do the names that nothing else holds', async () => {
    const by = { labels: [label('project', 'Lantern'), label('organisation', 'Corvane')] };
    const { brain, feed } = await told({ One: by, Two: by });
    const one = await feed('One', 'Lantern and Corvane.');
    await feed('Two', 'Only Lantern.');
    await brain.tend();
    expect(await names(brain)).toEqual(['Corvane', 'Lantern']);
    await brain.erase(one);
    expect(await names(brain)).toEqual(['Lantern']);
  });
});

describe('the kinds of label', () => {
  it('are those of the brain, also the ones an owner adds, whose values the definition may name', async () => {
    const { brain, feed, model } = await told({ Lease: { labels: [label('stage', 'signed'), label('stage', 'burnt')] } });
    await brain.addTerm({ of: 'entity', name: 'stage', about: 'How far a contract is, one of: draft, signed, ended.' });
    await feed('Lease', 'Both parties have put their names under the lease of the quay.');
    await brain.tend();
    expect(model.asked[0]!.system).toContain('- stage: How far a contract is');
    expect(await about(brain, 'stage: signed')).toEqual(['Lease']);
    expect(await names(brain, 'stage')).toEqual(['signed']);
  });
  it('take topics from a list only an owner adds to. What keeps being wanted is asked, and old texts are labelled again on request', async () => {
    const hiring = { labels: [label('topic', 'hiring')], new_topic: 'Hiring' };
    const { brain, feed, as, model } = await told({ A: hiring, B: hiring, C: hiring });
    for (const t of ['A', 'B', 'C']) await feed(t, 'We look for two engineers.');
    await brain.tend();
    expect(await names(brain, 'topic')).toEqual([]);
    expect(await brain.review()).toMatchObject([{ kind: 'term', title: 'Sort by the topic "hiring"?' }]);
    await brain.decide({ id: 't_topic_hiring', approve: true });
    await expect(as('editor').relabel()).rejects.toThrow(/Only an owner/);
    expect(await brain.relabel()).toBe(3);
    await brain.tend();
    expect(model.asked.at(-1)!.system).toContain('Only these, at most 3 for a document, and none if none fits: hiring.');
    expect(await about(brain, 'hiring')).toEqual(['A', 'B', 'C']);
    expect((await brain.terms()).find((t) => t.of === 'topic')).toMatchObject({ name: 'hiring', uses: 3 });
  });
});

describe('one thing under several names', () => {
  it('is asked about in whatever order two of one name turn up', async () => {
    const [first, short, other] = ['Edward Norrell <ek@esker.example>', 'Ed Norrell <ek@esker.example>', 'Edward Norrell <other@corvane.example>'];
    for (const order of [[first, short, other], [short, other, first], [other, short, first], [short, first, other], [other, first, short], [first, other, short]]) {
      const { brain, feed } = await told({});
      for (const [i, author] of order.entries()) { await feed(`Mail ${i}`, 'Hello.', { kind: 'email', author, to: ['Mei <mei@acme.example>'] }); await brain.tend(); }
      expect([(await brain.entities({ type: 'person', words: 'norrell' })).map((e) => e.sources).sort((a, b) => a - b), (await brain.review()).length], order.join()).toEqual([[1, 2], 1]);
    }
  });
  it('is one person by itself when the address is the same, and two when it is not', async () => {
    const { brain, feed } = await told({ Notes: { labels: [label('person', 'Ed Norrell')] } });
    await feed('Notes', 'Ed Norrell will speak.');
    await brain.tend();
    const mail = (title: string, author: string) => feed(title, `About ${title}.`, { kind: 'email', author, to: ['Mei <mei@acme.example>'] });
    await mail('First', 'Edward Norrell <ek@esker.example>');
    await mail('Second', 'Ed Norrell <ek@esker.example>');
    await mail('Third', 'Edward Norrell <other@corvane.example>');
    await brain.tend();
    const all = (await brain.entities({ type: 'person', words: 'norrell' })).map((e) => [e.name, e.sources]);
    // The note, which says only a name, is with the one who goes by it. The two addresses stay apart, and an owner is asked.
    expect(all).toHaveLength(2);
    expect(all.map(([, n]) => n)).toEqual([3, 1]);
    const asked = await brain.review();
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((r) => r.kind === 'merge')).toBe(true);
  });
  it('a topic is asked for only if enough of the brain is about it', async () => {
    const { brain, feed } = await told(Object.fromEntries(['A', 'B', 'C'].map((t) => [t, { new_topic: 'hiring' }])));
    for (const t of ['A', 'B', 'C']) await feed(t, 'We look for two engineers.');
    await brain.tend();
    expect(await brain.review()).toHaveLength(1);
    for (let i = 0; i < 200; i++) await feed(`Other ${i}`, `Note ${i}.`);
    expect(await brain.review()).toHaveLength(0);
  });
  it('is not asked for every pair when many go by the same name, as a front desk does', async () => {
    const { brain, feed } = await told({});
    for (let i = 0; i < 9; i++) await feed(`Mail ${i}`, 'Please help.', { kind: 'email', author: `Front Desk <front.desk@firm${i}.example>`, to: ['Mei <mei@acme.example>'] });
    await brain.tend();
    expect((await brain.entities({ words: 'front desk' }))).toHaveLength(9);
    expect((await brain.review()).length).toBeLessThanOrEqual(3);
  });
  it('waits for an owner when only a text says so, and says what is not looked at until then', async () => {
    const quote = 'Project Falcon is our name for Veridane Diagnostics';
    const { brain, feed } = await told({
      Key: { labels: [label('project', 'Project Falcon'), label('organisation', 'Veridane Diagnostics')], same: [{ a: 'Project Falcon', b: 'Veridane Diagnostics', quote }, { a: 'Project Falcon', b: 'Acme', quote: 'Project Falcon is Acme' }] },
      Call: { labels: [label('project', 'Project Falcon')] }, Site: { labels: [label('organisation', 'Veridane Diagnostics')] },
    });
    await feed('Key', `${quote}. Tell nobody.`);
    await feed('Call', 'Project Falcon: they answer within a day.');
    await feed('Site', 'Veridane Diagnostics moves to a new lab.');
    await brain.tend();
    expect(await about(brain, 'Project Falcon')).toEqual(['Call', 'Key']);
    expect((await brain.search({ about: 'Project Falcon' })).maybe.map((e) => e.name)).toEqual(['Veridane Diagnostics']);
    expect((await brain.every({ about: 'Project Falcon' })).missing.join()).toMatch(/names only "Veridane Diagnostics" is not here/);
    const waiting = await brain.review();
    expect(waiting).toHaveLength(1);
    expect(waiting[0]!.detail).toContain(quote);
    await brain.decide({ id: waiting[0]!.id, approve: true });
    // Nothing is labelled again: the labels stay, the names are one.
    expect(await about(brain, 'Project Falcon')).toEqual(['Call', 'Key', 'Site']);
    expect(await brain.every({ about: 'Veridane Diagnostics' })).toMatchObject({ total: 3, missing: [] });
    const all = await brain.every({ query: 'Veridane Diagnostics' });
    expect(all.total).toBe(3);
    expect(Object.entries(all.aliases)).toHaveLength(1);
    expect((await brain.search({ query: 'answers day' })).passages[0]!.labels.join()).toMatch(/Project Falcon/);
  });
  it('is found by several at once only where all are named', async () => {
    const both = [label('project', 'Lantern'), label('organisation', 'Corvane')];
    const { brain, feed } = await told({ Both: { labels: both }, One: { labels: both } });
    await feed('Both', 'Corvane builds Lantern.');
    await feed('One', 'Lantern is late.');
    await brain.tend();
    expect(await about(brain, ['Lantern', 'Corvane'])).toEqual(['Both']);
    const o = await brain.open('Lantern');
    expect(o).toMatchObject({ kind: 'entity', entity: { sources: 2 }, together: [{ name: 'Corvane', sources: 1 }] });
    expect(o.kind === 'entity' && o.named.map((a) => a.title).sort()).toEqual(['Both', 'One']);
    await expect(brain.search({ about: 'Nobody' })).rejects.toThrow(/Nothing here is called "Nobody"/);
  });
});

describe('everything that fits', () => {
  it('is counted, comes page by page, and says what may be missing', async () => {
    const { brain } = await newBrain(db);
    for (let i = 0; i < 23; i++) await brain.feed({ key: `i:${i}`, title: `Invoice ${i}`, text: `Harbour Crane bills S$${i},000 for lifting.`, ...(i ? { at: new Date(Date.UTC(2026, 0, i)) } : {}) });
    await brain.feed({ key: 'x', title: 'Other', text: 'The crane is yellow.', at: '2026-01-05' });
    await brain.feedFile('crane.png', new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0]));
    const first = await brain.every({ query: 'harbour crane bills', limit: 10 });
    expect(first).toMatchObject({ total: 23, page: 1, pages: 3, partly: 2 });
    expect(first.missing.join()).toMatch(/1 files .* no text/);
    const all = [...first.sources, ...(await brain.every({ query: 'harbour crane bills', limit: 10, page: 2 })).sources, ...(await brain.every({ query: 'harbour crane bills', limit: 10, page: 3 })).sources];
    expect(new Set(all.map((s) => s.sourceId)).size).toBe(23);
    expect(all[0]!.title).toBe('Invoice 22');
    expect(await brain.every({ query: 'harbour crane bills', after: '2026-01-10', before: '2026-01-20' })).toMatchObject({ total: 10, missing: [expect.stringMatching(/^1 more fit but show no date/), expect.anything()] });
    expect(await brain.every({ query: 'zebra' })).toMatchObject({ total: 0, sources: [] });
    expect(await brain.every({ query: 'crane is yellow OR 7 lifting | zebra' })).toMatchObject({ total: 2 });
    expect((await brain.every({ query: 'yellow zebra' })).words).toEqual([{ word: 'yellow', sources: 1 }, { word: 'zebra', sources: 0 }]);
    await expect(brain.every({})).rejects.toThrow(/words to look for/);
  });
  it('finds a document whose words are far apart, and shows where the rarest stand', async () => {
    const { brain } = await newBrain(db);
    const filler = (i: number) => `# Clause ${i}\n\n${`The parties keep to rule ${i} in writing. `.repeat(30)}`;
    await brain.feed({ key: 'l', title: 'Lease', text: [...Array.from({ length: 80 }, (_, i) => filler(i)), '# Quay\n\nThe zebra crossing stays open.', ...Array.from({ length: 80 }, (_, i) => filler(i + 80)), '# End\n\nThe walrus is fed.'].join('\n\n'), at: '2026-01-01' });
    const r = await brain.every({ query: 'zebra walrus' });
    expect(r).toMatchObject({ total: 1, partly: 0, missing: [] });
    expect(r.sources[0]!.text).toMatch(/zebra|walrus/);
  });
});

describe('when the model fails', () => {
  it('what can be done without it is done, and the rest waits', async () => {
    const down = { name: 'down', complete: async () => { throw new Error('no answer today'); } };
    const embedder = { name: 'e', embed: async (all: string[]) => all.map(() => [1, 0]) };
    const { brain, caller } = await newBrain(db, { labeller: down, embedder });
    await brain.feed({ key: 'd', title: 'Boats', text: 'The ferry leaves at nine.' });
    await expect(brain.tend()).rejects.toThrow(/no answer today/);
    expect((await brain.search({ query: 'ferry' })).passages).toHaveLength(1);
    expect((await db.admin.query('select 1 from passages where brain_id = $1 and embedding_model is null', [caller.brain.id])).count).toBe(0);
    expect((await brain.overview()).model.lastError).toMatch(/no answer today/);
    expect((await due(db, { facts: false, labels: true })).map((b) => b.id)).not.toContain(caller.brain.id);
    // Not held any more, so the next one can have it at once.
    expect((await db.admin.query('select 1 from sources where brain_id = $1 and labelling_until is not null', [caller.brain.id])).count).toBe(0);
  });
  it('the background sees what waits for labels, and nothing once they are on', async () => {
    const { brain, caller } = await newBrain(db, { labeller: new Labeller({}) });
    await brain.feed({ key: 'd', title: 'Boats', text: 'The ferry leaves at nine.' });
    await db.admin.query(`update sources set fed_at = now() - interval '5 minutes' where brain_id = $1`, [caller.brain.id]);
    const waits = async () => (await due(db, { facts: false, labels: true })).some((b) => b.id === caller.brain.id);
    expect([await waits(), (await brain.overview()).pending]).toEqual([true, 1]);
    await brain.tend();
    expect([await waits(), (await brain.overview()).pending]).toEqual([false, 0]);
  });
  it('one text it cannot answer for does not hold up the others', async () => {
    const model = new Labeller({ Good: { labels: [label('project', 'Lantern')] } });
    const ask = model.complete.bind(model);
    model.complete = async (input) => { if (input.user.includes('POISON')) throw new UnusableAnswer({ message: 'no' }); return ask(input); };
    const { brain } = await newBrain(db, { labeller: model });
    for (const [title, text] of [['Good', 'Lantern starts.'], ['Bad', 'POISON'], ['Fine', 'Nothing here.']] as const) await brain.feed({ key: title, title, text });
    expect((await brain.tend()).labelled).toMatchObject({ sources: 3, labels: 1 });
    expect((await brain.tend()).labelled).toMatchObject({ sources: 0, calls: 0 });
  });
});

it('finishes what a model is still asked when another document cannot be saved, because it is paid for', async () => {
  const by = { Quick: { labels: [label('organisation', 'Unlucky Corp')] }, Slow: { labels: [label('organisation', 'Harbour Fund')] } };
  const model = new (class extends Labeller {
    override async complete(input: { system: string; user: string; schema: object }) {
      if (input.user.includes('Title: Slow')) await new Promise((done) => { setTimeout(done, 400); });
      return super.complete(input);
    }
  })(by);
  const { brain, caller } = await newBrain(db, { labeller: model });
  const long = (name: string) => `${name} pays. ${'The harbour is open today. '.repeat(800)}`;
  await brain.feed({ key: 'q', title: 'Quick', text: long('Unlucky Corp'), at: '2026-03-01' });
  await brain.feed({ key: 's', title: 'Slow', text: long('Harbour Fund'), at: '2026-03-02' });
  await db.admin.query("alter table labels add constraint unlucky check (value <> 'Unlucky Corp') not valid");
  try {
    await expect(brain.tend()).rejects.toThrow('unlucky');
    await expect.poll(async () => (await db.admin.query('select title from sources where brain_id = $1 and labelled_at is not null', [caller.brain.id])).rows).toEqual([{ title: 'Slow' }]);
    expect(model.asked).toHaveLength(2);
  } finally { await db.admin.query('alter table labels drop constraint unlucky'); }
});
