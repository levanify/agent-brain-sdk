import { afterAll, beforeAll, expect, it } from 'vitest';
import { analysisWorkspace, searchLinked, type Db } from '../src/index.js';
import { newBrain, testDb } from './helpers.js';

let db: Db;
beforeAll(async () => { db = await testDb(); });
afterAll(() => db.close());

it('keeps approval, validity, authorship and version history separate from authority', async () => {
  const { brain } = await newBrain(db);
  const info = { key: 'award', title: 'Approval', at: '2024-11-15', text: 'Orchard won the tender.', external: true };
  const metadata = { lot: 42, active: true, status: 'approved', reviewedBy: 'Arun', approvedBy: 'Mai',
    effectiveAt: '2025-01-01', effectiveUntil: '2026-01-01' };
  const draft = await brain.feed({ ...info, metadata: { status: 'draft' } });
  const award = await brain.feed({ ...info, metadata });
  expect(award.status).toBe('updated');
  expect((await brain.feed({ ...info, metadata: { ...metadata, effectiveAt: '2025-01-01T01:00:00+01:00' } })).status).toBe('unchanged');
  expect(await brain.open(award.id!)).toMatchObject({ source: { previousId: draft.id, trust: 'external', metadata: { lot: 42 } } });
  expect(await brain.open(draft.id!)).toMatchObject({ source: { replacedBy: award.id, metadata: { status: 'draft' } } });
  const scope = { metadata: { lot: 42, active: true }, effectiveOn: '2025-01-01' };
  expect(await brain.every({ ...scope, metadataOnly: true })).toMatchObject({ total: 1, sources: [{ version: 2, metadata: { approvedBy: 'Mai' } }] });
  expect((await brain.search({ ...scope, query: 'Orchard' })).passages[0]?.sourceId).toBe(award.id);
  for (const filter of [{ effectiveOn: '2026-01-01' }, { effectiveOn: '2024-12-31' }, { metadata: { lot: '42' } }, { metadata: { active: false } }])
    expect((await brain.every({ ...filter, metadataOnly: true })).total).toBe(0);
  for (const data of [{ effectiveAt: 'bad' }, { ...metadata, effectiveUntil: '2022-01-01' }, { status: 'owner' }, { reviewedBy: 123 }])
    await expect(brain.feed({ ...info, metadata: data })).rejects.toThrow();
});

it('includes unique direct files, flags partial coverage and catches attachments changed during extraction', async () => {
  const { brain } = await newBrain(db);
  const mail = { kind: 'email' as const, title: 'Tender', text: 'See file' };
  const parents = new Map<string, string>();
  for (const key of ['mail:a', 'mail:b']) {
    parents.set((await brain.feed({ ...mail, key })).id!, key);
    await brain.feed({ key: 'shared', title: 'Tender.csv', text: 'Bid 7', attachedTo: key });
  }
  const plan = { question: 'Bid?', version: '1', cases: [{ key: 'x' }], columns: { bid: 'number' as const } };
  const scope = { kind: ['email' as const], limit: 1 };
  const work = analysisWorkspace(brain, plan, async ({ evidence }) => evidence.includes('Bid 7')
    ? [{ key: 'x', column: 'bid', value: 7, quote: 'Bid 7' }] : []);
  expect((await work.run(scope)).complete).toBe(false);
  expect(await work.run(scope, { followAttachments: true })).toMatchObject({ complete: true, reviewed: 3, attachments: 1, visited: 2, total: 2 });
  expect(await work.run(scope, { followAttachments: true, maxDocuments: 2 })).toMatchObject({ complete: false, reviewed: 2 });
  let changed = false;
  const race = analysisWorkspace(brain, plan, async ({ id }) => {
    // Equal dates sort by generated ID. Change the page just read, whichever message came first.
    if (!changed) await brain.feed({ key: 'extra', attachedTo: parents.get(id)!, title: 'Another', text: 'Bid 8' });
    changed = true;
    return [];
  });
  await expect(race.run(scope, { followAttachments: true })).rejects.toThrow(/changed/i);
});

it('follows bounded references without trusting invented identifiers or widening scope', async () => {
  const { brain } = await newBrain(db);
  const from = await brain.feed({ key: 'a', title: 'Letter', text: 'Northbank quote FC-201.', metadata: { book: 'A' } });
  const to = await brain.feed({ key: 'b', title: 'Invoice', text: 'FC-201 was paid.', metadata: { book: 'A' } });
  const wrong = await brain.feed({ key: 'c', title: 'Unrelated', text: 'FC-201 is delinquent.', metadata: { book: 'B' } });
  const scope = { query: 'Northbank', metadata: { book: 'A' } };
  const linked = await searchLinked(brain, scope, async () => ({ from: from.id, reference: 'FC-201' }));
  expect(linked.direct).toEqual([from.id]);
  expect(linked.steps).toHaveLength(1);
  expect(linked.steps[0]!.sources).toContain(to.id);
  expect(linked.steps[0]!.sources).not.toContain(wrong.id);
  await expect(searchLinked(brain, scope, async () => ({ from: from.id, reference: 'invented' }))).rejects.toThrow(/occur/);
});

it('withholds totals on gaps and stops a cached review if access is revoked', async () => {
  const { brain } = await newBrain(db);
  const { brain: another } = await newBrain(db);
  await brain.feed({ key: 'p', title: 'Paid', text: 'Paid 9' });
  const work = analysisWorkspace(brain, { question: 'How much?', version: '1', cases: [{ key: 'p' }], columns: { paid: 'number' } },
    async () => [{ key: 'p', column: 'paid', value: 9, quote: 'Paid 9' }]);
  expect((await work.run({}, { reuse: true })).totals.paid?.total).toBe(9);
  let checks = 0;
  await expect(work.run({}, { reuse: true, refresh: async () => ++checks === 1 ? brain : another })).rejects.toThrow(/caller/);
  await brain.feedFile('no.png', Buffer.from(''));
  expect((await work.run({})).totals.paid).toMatchObject({ subtotal: 9, total: null });
});

it('versions identical file bytes when their metadata changes and scopes metadata to one brain', async () => {
  const { brain } = await newBrain(db);
  const { brain: other } = await newBrain(db);
  const file = Buffer.from('Deal,Capital\r\nRye,230');
  const start = await brain.feedFile('first.csv', file, { metadata: { tranche: 1, status: 'draft' } });
  const second = await brain.feedFile('first.csv', file, { metadata: { tranche: 1, status: 'approved' } });
  expect(second.status).toBe('updated');
  expect(await brain.open(second.id!)).toMatchObject({ source: { previousId: start.id, version: 2 } });
  await brain.feedFile('second.csv', file, { metadata: { tranche: 2, status: 'approved' } });
  const filter = { metadataOnly: true, metadata: { status: 'approved' } };
  expect((await brain.every(filter)).total).toBe(2);
  expect((await other.every(filter)).total).toBe(0);
  await expect(other.open(start.id!)).rejects.toMatchObject({ code: 'not_found' });
  await brain.erase(second.id!);
  expect((await brain.every(filter)).total).toBe(1);
  await expect(brain.open(start.id!)).rejects.toMatchObject({ code: 'not_found' });
});

it('never promotes explicitly external files attached to an internal message', async () => {
  const { brain } = await newBrain(db);
  await brain.feed({ key: 'mail:minutes', kind: 'email', title: 'Minutes', author: 'ic@acme.example', text: 'Forwarding the vendor estimate.' });
  const attachment = await brain.feed({ key: 'vendor', attachedTo: 'mail:minutes', title: 'Estimate', text: 'Paid 9', external: true });
  expect(await brain.open(attachment.id!)).toMatchObject({ source: { trust: 'external' } });
  const work = analysisWorkspace(brain, { question: 'How much?', version: '1', cases: [{ key: 'p' }], columns: { paid: 'number' } },
    async ({ evidence }) => {
      expect(evidence).not.toContain('Paid 9');
      return [];
    });
  const review = await work.run({ kind: ['email'], internal: true }, { followAttachments: true });
  expect(review.complete).toBe(false);
  expect(review.gaps.join(' ')).toContain('External attachment excluded');
});
