import { afterAll, beforeAll, expect, it } from 'vitest';
import type { Db } from '../src/index.js';
import { newBrain, testDb } from './helpers.js';

let db: Db;
beforeAll(async () => { db = await testDb(); });
afterAll(() => db.close());

it('uses sender, direct recipient, cc and attachment on the same message', async () => {
  const { brain } = await newBrain(db);
  const email = { kind: 'email' as const, title: 'Forecast', author: 'Alice <alice@example.com>',
    to: ['Bob <bob@example.com>'], cc: ['Sales <sales@example.com>'], at: '2024-01-01' };
  const first = await brain.feed({ ...email, key: 'mail:a', text: 'Attached for review.' });
  const second = await brain.feed({ ...email, key: 'mail:b', thread: ['a'], text: 'Bob copied.', to: email.cc, cc: email.to });
  await brain.feed({ ...email, key: 'mail:c', thread: ['c'], text: 'Wrong sender.', author: 'malice@example.com' });
  await brain.feed({ ...email, key: 'mail:d', thread: ['d'], text: 'Wrong recipient.', to: ['Other <notbob@example.com>'] });
  const file = await brain.feed({ key: 'file', attachedTo: 'mail:a', title: 'Budget_Q1.xlsx', text: 'Sales 55' });
  expect(new Set((await brain.every({ subject: 'foreCAST', threadOf: first.id! })).sources.map(p => p.sourceId))).toEqual(new Set([first.id, second.id]));
  expect((await brain.every({ subject: 'review' })).total).toBe(0);
  const filters = { kind: ['email' as const], from: 'ALICE@example.com', to: 'bob@example.com', cc: 'sales@example.com' };
  const list = await brain.every({ ...filters, metadataOnly: true });
  expect(list.total).toBe(1);
  expect(list.sources[0]).toMatchObject({ sourceId: first.id, text: '', to: email.to, cc: email.cc,
    attachments: [{ id: file.id, name: 'Budget_Q1.xlsx' }] });
  expect((await brain.every({ ...filters, attachment: ['xls'] })).total).toBe(0);
  expect((await brain.every({ ...filters, attachment: ['budget*'] })).total).toBe(1);
  expect((await brain.every({ ...filters, attachment: ['budgetX*'] })).total).toBe(0);
  expect((await brain.every({ ...filters, to: 'bob@example.com', cc: 'bob@example.com' })).total).toBe(0);
  expect((await brain.search({ query: 'review', to: 'Bob', attachment: ['XLSX'] })).passages[0]?.sourceId).toBe(first.id);
  expect((await brain.search({ cc: 'bob@example.com' })).passages.map(p => p.sourceId)).toEqual([second.id]);
  await brain.erase(file.id!);
  expect((await brain.every({ ...filters, attachment: ['*'] })).total).toBe(0);
});

it('detects an inventory changing between pages even at equal counts', async () => {
  const { brain } = await newBrain(db);
  const scope = { kind: ['document' as const], limit: 1, metadataOnly: true };
  for (const key of ['first', 'second']) await brain.feed({ key, title: key, text: key });
  expect((await brain.every({ metadataOnly: true })).total).toBe(2);
  const { snapshot, sources } = await brain.every(scope);
  const next = { ...scope, page: 2, snapshot };
  expect((await brain.every(next)).sources[0]?.sourceId).not.toBe(sources[0]?.sourceId);
  await expect(brain.every({ ...next, limit: 2 })).rejects.toMatchObject({ code: 'conflict' });
  await brain.feed({ key: 'first', title: 'first', text: 'changed' });
  await expect(brain.every(next)).rejects.toMatchObject({ code: 'conflict' });
});

it('reads real MIME roles and follows a file back to its message', async () => {
  const { brain } = await newBrain(db);
  const message = ['From: Jane Doe <jane@example.com>', 'To: Jon <jon@example.com>', 'Cc: Operations <ops@example.com>',
    'Message-ID: <q4@example.com>', 'Date: Tue, 1 Oct 2024 12:00:00 +0000', 'Subject: Q4', 'MIME-Version: 1.0',
    'Content-Type: multipart/mixed; boundary=report', '', '--report', 'Content-Type: text/plain', '', 'See report.',
    '--report', 'Content-Type: text/plain; name="report.txt"', 'Content-Disposition: attachment; filename="report.txt"',
    '', 'Twilight contingency', '--report--', ''].join('\r\n');
  await brain.feedFile('message.eml', Buffer.from(message));
  const result = await brain.every({ kind: ['email'], to: 'jon@example.com', cc: 'ops@example.com', attachment: ['txt'], after: '2024-10-01', before: '2025-01-01' });
  expect(result.total).toBe(1);
  const parent = result.sources[0]!;
  expect(parent.author).toContain('jane@example.com');
  const child = await brain.open(parent.attachments[0]!.id);
  expect(child).toMatchObject({ kind: 'source', cameWith: [{ id: parent.sourceId }] });
  if (child.kind === 'source') expect(child.text).toContain('Twilight');
});

it('preserves separate connector IDs and versions corrected email headers even when the body is identical', async () => {
  const { brain } = await newBrain(db);
  const msg = { kind: 'email' as const, title: 'Board', text: 'Approved.', author: 'cfo@acme.example',
    to: ['manager@acme.example'], cc: ['staff@acme.example'], at: '2025-01-31' };
  const first = await brain.feed({ ...msg, key: 'crm:100' });
  const second = await brain.feed({ ...msg, key: 'crm:101' });
  expect(second.id).not.toBe(first.id);
  const corrected = { ...msg, key: 'crm:100', cc: [], to: ['committee@acme.example'] };
  const version = await brain.feed(corrected);
  expect(version.status).toBe('updated');
  expect((await brain.feed(corrected)).status).toBe('unchanged');
  expect((await brain.every({ cc: 'staff@acme.example' })).sources.map(s => s.sourceId)).toEqual([second.id]);
  expect((await brain.every({ to: 'committee@acme.example' })).sources.map(s => s.sourceId)).toEqual([version.id]);
  expect(await brain.open(first.id!)).toMatchObject({ source: { replacedBy: version.id } });
});
