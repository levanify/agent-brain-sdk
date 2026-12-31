import { afterAll, beforeAll, it, expect } from 'vitest';
import { analysisWorkspace, searchVariants, type AnalysisTemplate, type Db } from '../src/index.js';
import { passages } from '../src/rules/text.js';
import { newBrain, testDb } from './helpers.js';

let db: Db;
beforeAll(async () => { db = await testDb(); });
afterAll(() => db.close());

const template: AnalysisTemplate = { question: 'What did we pay?', version: '1', cases: [{ key: 'North', aliases: ['Orion'] }], columns: { cost: 'number' } };
const scope = { kind: ['document' as const], limit: 1 };
const cost = (value: number) => ({ key: 'Orion', column: 'cost', value, quote: 'Paid ' + value });

it('preserves a long table header on later chunks without copying it into the row text', () => {
  const docs = passages('# Income\n\n| Deal | USD millions |\n| --- | --- |\n' + '| North | 88 |\n'.repeat(100) + '\n\nFootnote.', 100);
  expect(docs[2]?.heading).toBe('Income > | Deal | USD millions |');
  expect(docs[2]?.text).not.toContain('USD');
  expect(docs.at(-1)?.heading).toBe('Income');
});

it('validates quotations and never collapses conflicting or missing cells into a number', async () => {
  const { brain } = await newBrain(db);
  await brain.feed({ key: 'one', title: 'North', text: 'Paid 4' });
  const bad = analysisWorkspace(brain, template, async () => [cost(5)]);
  await expect(bad.run(scope)).rejects.toThrow(/Quotation/);
  const invalid = analysisWorkspace(brain, template, async () => [{ ...cost(4), value: 'four' }]);
  await expect(invalid.run(scope)).rejects.toThrow(/value type/);
  const work = analysisWorkspace(brain, template, async r => [cost(r.evidence.includes('Paid 4') ? 4 : 6)]);
  expect(await work.run(scope, { reuse: true })).toMatchObject({ complete: true, reused: 0 });
  const second = await brain.feed({ key: 'two', title: 'Orion', text: 'Paid 6' });
  const result = await work.run(scope, { reuse: true });
  expect(result).toMatchObject({ reviewed: 2, reused: 1, complete: false, gaps: ['North/cost conflicts'] });
  expect(result.rows[0]?.cells.cost?.value).toBeNull();
  expect(result.rows[0]?.cells.cost?.evidence).toHaveLength(2);
  expect((await work.run(scope, { maxDocuments: 1 })).complete).toBe(false);
  await brain.erase(second.id!);
  expect((await work.run(scope)).rows[0]?.cells.cost?.value).toBe(4);
  expect(() => analysisWorkspace(brain, { ...template, cases: [...template.cases, { key: 'ORION' }] }, async () => [])).toThrow(/alias/);
});

it('allows a reranker to reorder the union of searches without adding or dropping evidence', async () => {
  const { brain } = await newBrain(db);
  const a = await brain.feed({ key: 'one', title: 'North', text: 'A proposal' });
  const b = await brain.feed({ key: 'two', title: 'Orion', text: 'A conclusion' });
  const query = { query: 'North' };
  expect((await searchVariants(brain, query, ['Orion'])).map(p => p.id)).toEqual([a.id, b.id]);
  expect((await searchVariants(brain, query, ['Orion'], async () => [b.id, a.id])).map(p => p.id)).toEqual([b.id, a.id]);
  await expect(searchVariants(brain, query, ['Orion'], async () => [a.id, a.id])).rejects.toThrow(/exactly once/);
});

it('follows exact speaker labels and verified mailboxes in time order without joining people', async () => {
  const { brain } = await newBrain(db);
  const chat = { kind: 'chat' as const, title: 'Log', at: '2025-04-02' };
  await brain.feed({ ...chat, key: 'mention', text: 'Kai: Ask Ren Li: can you do this?\nRen Lin: yes.' });
  await brain.feed({ ...chat, key: 'old', text: '[09:01] Ren Li: Finished.' });
  await brain.feed({ ...chat, key: 'meeting', kind: 'meeting', at: '2025-04-03', text: 'Kai: Welcome\n\nren li: Started review.' });
  await brain.feed({ ...chat, key: 'new', kind: 'email', at: '2025-04-04', author: 'Ren <R+ops@firm.test>', text: 'Review complete.' });
  await brain.feed({ ...chat, key: 'other', kind: 'email', author: 'Ren Li <other@firm.test>', to: ['r+ops@firm.test'], text: 'Ren Li: review?' });
  const q = { by: ['Ren Li', 'r+ops@firm.test'], after: '2025-04-02', order: 'oldest' as const, metadataOnly: true };
  const other = await newBrain(db);
  await other.brain.feed({ ...chat, key: 'private', text: 'Ren Li: Confidential.' });
  const hits = await brain.search({ by: 'Ren Li', query: 'review' });
  expect(hits.passages.map(p => p.title)).toEqual(['Log']);
  const list = await brain.every(q);
  expect(list.sources.map(d => d.key)).toEqual(['old', 'meeting', 'new']);
  expect(list.sources.every(d => !d.text)).toBe(true);
  expect((await brain.every({ ...q, query: 'review' })).sources.map(d => d.key)).toEqual(['meeting', 'new']);
  expect((await brain.every({ ...q, order: 'newest', before: '2025-04-04' })).sources.map(d => d.key)).toEqual(['meeting', 'old']);
  expect((await brain.every({ ...q, by: 'Ren' })).total).toBe(0);
  const first = await brain.every({ ...q, limit: 1 });
  expect((await brain.every({ ...q, limit: 1, page: 2, snapshot: first.snapshot })).sources[0]?.key).toBe('meeting');
  await expect(brain.every({ ...q, limit: 1, order: 'newest', snapshot: first.snapshot })).rejects.toThrow(/changed/);
  await expect(brain.every({ ...q, limit: 1, by: 'Ren Li', snapshot: first.snapshot })).rejects.toThrow(/changed/);
  await brain.feed({ ...chat, key: 'old', text: 'Kai: Different speaker.' });
  expect((await brain.every({ by: 'Ren Li' })).total).toBe(1);
});
