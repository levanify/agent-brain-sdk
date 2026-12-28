/** Can a reader reconcile cash across the right messages and only those messages?
 * Includes misleading body text, lookalike addresses, wrong headers, dates and files. */
import assert from 'node:assert/strict';
import { Brain, createBrain, openDb } from '../../src/index.js';
import { bench } from '../bench.js';
import { benchmarkDatabase } from '../database.js';

const db = await openDb(await benchmarkDatabase());
try {
  const brain = new Brain(db, { organiser: null, embedder: null }, await createBrain(db, bench, { name: 'Mail' }));
  const expected = new Set<string>();
  const samples = ['keep', 'from', 'to', 'cc', 'subject', 'file', 'date'];
  for (let i = 0; i < 21; i++) {
    const change = samples[i % samples.length];
    const filename = change === 'file' ? 'draft.txt' : 'cash.txt';
    const rows = [
      'From: Accounts <' + (change === 'from' ? 'not' : '') + 'cash+deals@example.org>',
      'To: Sales <sales@example.org>, ' + (change === 'to' ? 'not' : '') + 'review@example.org',
      'Cc: ' + (change === 'cc' ? 'outside' : 'audit') + '@example.org',
      'Date: ' + (change === 'date' ? '1 Apr' : '1 Jan') + ' 2025 00:00:00 +0000',
      'Subject: ' + (change === 'subject' ? 'Preview' : 'Final') + ' ' + i,
      'Message-ID: <case-' + i + '@example.org>', 'MIME-Version: 1.0',
      'Content-Type: multipart/mixed; boundary=part', '', '--part', 'Content-Type: text/plain', '',
      'Final. cash+deals@example.org review@example.org audit@example.org cash.txt',
      '--part', 'Content-Type: text/plain; name="' + filename + '"',
      'Content-Disposition: attachment; filename="' + filename + '"', '',
      'Deal ' + i + ' returned USD ' + (i + 1) + 'm.', '--part--', '',
    ];
    const message = await brain.feedFile(i + '.eml', Buffer.from(rows.join('\r\n')));
    assert.ok(message.id);
    if (change === 'keep') expected.add(message.id);
  }
  const scope = { kind: ['email' as const], from: 'CASH+DEALS@example.org', to: 'review@example.org',
    cc: 'audit@example.org', subject: 'final', after: '2025-01-01', before: '2025-04-01',
    attachment: ['cash.txt'], limit: 2, metadataOnly: true };
  const first = await brain.every(scope);
  assert.equal(first.pages, 2);
  const second = await brain.every({ ...scope, snapshot: first.snapshot, page: 2 });
  const matches = [...first.sources, ...second.sources];
  assert.equal(matches.length, 3);
  assert.deepEqual(new Set(matches.map(m => m.sourceId)), expected);
  let cash = 0;
  for (const mail of matches) {
    assert.equal(mail.text, '');
    const file = await brain.open(mail.attachments[0]!.id);
    assert.equal(file.kind, 'source');
    assert.ok(file.cameWith.some(parent => parent.id === mail.sourceId));
    cash += Number(/returned USD (\d+)m/.exec(file.text)?.[1]);
  }
  assert.equal(cash, 24);
  console.log(JSON.stringify({ messages: 21, matched: matches.length, falsePositives: 0, missing: 0, cashUSDmillions: cash }));
} finally { await db.close(); }
