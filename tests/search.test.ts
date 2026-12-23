import { afterAll, beforeAll, expect, it } from 'vitest';
import type { Brain } from '../src/core/brain.js';
import type { Db } from '../src/core/db.js';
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
