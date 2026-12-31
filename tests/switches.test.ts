import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite-pgvector';
import type { Db } from '../src/index.js';
import { MIGRATIONS } from '../src/schema.js';
import { createBrain } from '../src/index.js';
import { Brain } from '../src/index.js';
import type { Organiser } from '../src/index.js';
import type { Request } from '../src/core/models.js';
import { due } from './inside.js';
import { answer, crew, newBrain, Scripted, testDb } from './helpers.js';

let db: Db;
beforeAll(async () => { db = await testDb(); });
afterAll(() => db.close());

/** Labels every part with Lantern, until it is told to fail. */
class Labels implements Organiser {
  name = 'labels';
  down = false;
  asked = 0;
  async complete(input: Request) {
    this.asked++;
    if (this.down) throw new Error('no answer today');
    return { json: { documents: [...input.user.matchAll(/<source ref="(D\d+)">/g)].map(([, ref]) => ({ ref, labels: [], same: [], new_topic: null, written: null })) }, inputTokens: 1, outputTokens: 1 };
  }
}
async function fresh(input: { facts?: boolean; labels?: boolean } = {}) {
  const { people, join } = crew();
  const caller = await createBrain(db, (await people.identity(join('Mei').id))!, { name: 'Test', domains: ['acme.example'], ...input });
  const [facts, labels] = [new Scripted(), new Labels()];
  const embedder = { name: 'e', embed: async (all: string[]) => all.map(() => [1, 0]) };
  const brain = new Brain(db, { organiser: facts, labeller: labels, embedder }, caller);
  await brain.feed({ key: 'd', title: 'Boats', text: 'The ferry leaves at nine.' });
  await db.admin.query(`update sources set fed_at = now() - interval '5 minutes' where brain_id = $1`, [caller.brain.id]);
  const waits = async () => (await due(db, { embedder: 'e' })).some((b) => b.id === caller.brain.id);
  return { brain, caller, facts, labels, waits };
}
const says = () => answer([{ ref: 'E1', name: 'Ferry', type: 'product' }], [{ ref: 'C1', subject: 'E1', text: 'The ferry leaves at nine.', quote: 'The ferry leaves at nine.' }]);

describe('a new brain', () => {
  it('can be searched, and asks no model for anything until somebody wants it to', async () => {
    const { brain, caller, facts, labels, waits } = await fresh();
    expect(await waits()).toBe(true);
    expect(await brain.tend()).toMatchObject({ organised: null, labelled: null, embedded: 1, skillsProposed: 0 });
    expect([facts.asked.length, labels.asked]).toEqual([0, 0]);
    expect((await brain.search({ query: 'ferry' })).passages.map((p) => p.title)).toEqual(['Boats']);
    expect(await brain.overview()).toMatchObject({ on: { facts: false, labels: false }, pending: 0, model: { organiser: 'scripted', labeller: 'labels' } });
    // Done, so the background leaves it alone until something is fed.
    expect(await waits()).toBe(false);
    await brain.feed({ key: 'e', title: 'Trains', text: 'The train leaves at ten.' });
    await db.admin.query(`update sources set fed_at = now() - interval '5 minutes' where brain_id = $1 and key = 'e'`, [caller.brain.id]);
    expect(await waits()).toBe(true);
  });
  it('still looks at mail with a filter that somebody wrote', async () => {
    const { brain, facts } = await fresh();
    await brain.setPolicy('brain', { filters: [], screen: 'Only work.', extract: '' });
    await brain.feed({ key: 'm', kind: 'email', title: 'Lunch', text: 'Pizza?', author: 'bo@acme.example' });
    await brain.tend().catch(() => {});
    expect(facts.asked).toHaveLength(1);
  });
});

describe('facts', () => {
  it('are made of everything here once an owner switches them on, and stay when it is switched off', async () => {
    const { brain, facts, waits } = await fresh();
    await brain.tend();
    await brain.turn({ facts: true });
    expect([await waits(), (await brain.overview()).pending]).toEqual([true, 1]);
    facts.say(says());
    expect((await brain.tend()).organised).toMatchObject({ sources: 1, claims: 1 });
    await brain.turn({ facts: false });
    await brain.feed({ key: 'e', title: 'Trains', text: 'The train leaves at ten.' });
    expect((await brain.tend()).organised).toBeNull();
    expect((await brain.search({ query: 'ferry' })).claims.map((c) => c.text)).toEqual(['The ferry leaves at nine.']);
    expect(await brain.overview()).toMatchObject({ on: { facts: false, labels: false }, pending: 0 });
  });
  it('switched off, no longer hold up the rest after a failure', async () => {
    const { brain, waits } = await fresh({ facts: true });
    const down = new Brain(db, { organiser: { name: 'x', complete: async () => { throw new Error('server down'); } }, embedder: null }, brain.caller);
    await expect(down.tend()).rejects.toThrow('server down');
    expect(await waits()).toBe(false);
    await brain.turn({ facts: false });
    expect([await waits(), (await brain.overview()).model.lastError]).toEqual([true, null]);
  });
});

describe('labels', () => {
  it('start when an owner defines a kind or a topic, and not for a kind of link', async () => {
    const { brain, labels } = await fresh();
    await brain.addTerm({ of: 'relation', name: 'insures', about: 'organisation -> product' });
    expect((await brain.overview()).on.labels).toBe(false);
    await brain.addTerm({ of: 'entity', name: 'vessel', about: 'A ship we insure.' });
    expect((await brain.overview()).on).toEqual({ facts: false, labels: true });
    expect((await brain.tend()).labelled).toMatchObject({ sources: 1 });
    expect(labels.asked).toBe(1);
  });
  it('stay off when an owner said so', async () => {
    const { brain } = await fresh();
    await brain.turn({ labels: false });
    await brain.addTerm({ of: 'topic', name: 'insurance', about: 'Cover for ships.' });
    expect((await brain.overview()).on.labels).toBe(false);
    await expect(brain.relabel()).rejects.toThrow(/switched off/);
  });
  it('that failed once and then worked leave no error behind', async () => {
    const { brain, labels } = await fresh({ labels: true });
    labels.down = true;
    await expect(brain.tend()).rejects.toThrow('no answer today');
    expect((await brain.overview()).model.lastError).toBe('no answer today');
    labels.down = false;
    await brain.tend();
    expect((await brain.overview()).model.lastError).toBeNull();
  });
});

describe('the switches', () => {
  it('are for owners, and never for an agent', async () => {
    const { caller, brain } = await fresh();
    const as = (member: object) => new Brain(db, { organiser: new Scripted(), embedder: null }, { ...caller, member: { ...caller.member, ...member } });
    await expect(as({ role: 'editor' }).turn({ facts: true })).rejects.toThrow(/Only an owner/);
    await expect(as({ role: 'editor', agent: 'a' }).turn({ facts: true })).rejects.toThrow(/An agent cannot/);
    expect((await brain.overview()).on.facts).toBe(false);
  });
  it('cannot be put on without a model', async () => {
    const { caller } = await fresh();
    const none = new Brain(db, { organiser: null, embedder: null }, caller);
    await expect(none.turn({ facts: true })).rejects.toThrow(/AGENT_BRAIN_LLM/);
    await expect(none.turn({ labels: true })).rejects.toThrow(/AGENT_BRAIN_LLM/);
    await none.turn({ facts: false, labels: false });
  });
  it('are on after an upgrade for what a brain already had, and for nothing else', async () => {
    const old = new PGlite({ extensions: { vector } });
    const at = MIGRATIONS.findIndex((m) => m.includes('add column facts boolean'));
    await old.exec(`create role agent_brain_app nologin`).catch(() => {});
    for (const m of MIGRATIONS.slice(0, at)) await old.exec(m);
    const [facts, labels, neither] = ['1', '2', '3'].map((n) => `00000000-0000-0000-0000-00000000000${n}`);
    for (const id of [facts, labels, neither]) {
      await old.query(`insert into brains (id, name, purpose, domains) values ($1, 'B', '', '{}')`, [id]);
      await old.query(`insert into sources (brain_id, id, key, kind, title, at, text, text_hash, trust, labelled_at) values ($1, 's_1', 'k', 'note', 'T', now(), 'x', 'h', 2, $2)`, [id, id === labels ? new Date() : null]);
    }
    await old.query(`insert into entities (brain_id, id, type, name) values ($1, 'e_1', 'project', 'Lantern')`, [facts]);
    await old.query(`insert into claims (brain_id, id, subject, relation, text, trust, length, terms) values ($1, 'c_1', 'e_1', 'risk', 'Late.', 2, 1, '')`, [facts]);
    await old.exec(MIGRATIONS[at]!);
    expect((await old.query('select facts, labels from brains order by id')).rows).toEqual([{ facts: true, labels: null }, { facts: false, labels: true }, { facts: false, labels: null }]);
    await old.close();
  });
});

it('has texts embedded in the order of the document, wherever the database keeps them', async () => {
  const asked: string[][] = [];
  const { brain } = await newBrain(db);
  const embedding = new Brain(db, { organiser: null, embedder: { name: 'e', embed: (all) => { asked.push(all); return Promise.resolve(all.map(() => [1, 0])); } } }, brain.caller);
  await brain.feed({ key: 'boats', title: 'Boats', text: '# Ferries\n\nThe ferry sails at nine.\n\n# Tugs\n\nTugs wait.\n\n# Rafts\n\nRafts drift.' });
  // Older models embedded them, the last one first, so they stand the other way round on the disk and in the index.
  for (const [i, n] of [2, 1, 0].entries()) await db.admin.query('update passages set embedding_model = $3 where brain_id = $1 and n = $2', [brain.caller.brain.id, n, `old ${i}`]);
  await embedding.tend();
  expect(asked.map((texts) => texts.map((t) => t.split('\n')[0]))).toEqual([['Ferries', 'Tugs', 'Rafts']]);
});
