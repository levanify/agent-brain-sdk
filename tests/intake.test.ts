/** Mail and files as they really come: threads, files in files, pictures, broken things, any size. And what goes when one is removed. */
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DocParserError, type DocParser } from '@agent-doc-parser/client';
import { utils, write } from '@e965/xlsx';
import { strToU8, zipSync } from 'fflate';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Brain, type Models } from '../src/core/brain.js';
import type { Db } from '../src/core/db.js';
import { filesFrom } from '../src/core/files.js';
import type { Opened } from '../src/core/brain.js';
import type { FileResult } from '../src/types.js';
import { answer, newBrain, Scripted, testDb } from './helpers.js';

let db: Db;
let folder: string;
beforeAll(async () => { db = await testDb(); folder = await mkdtemp(join(tmpdir(), 'brain-files-')); });
afterAll(async () => { await db.close(); await rm(folder, { recursive: true, force: true }); });

/** Reads "picture" files as the text in them, unless it is told to be down. */
class Parser implements DocParser {
  down = false;
  missing: string | null = null;
  seen: string[] = [];
  reads(name: string) { return /\.(?:pdf|png|jpg|docx)$/i.test(name); }
  async parse(name: string, bytes: Uint8Array) {
    if (this.down) throw new DocParserError('unavailable', 'No answer from the service.');
    this.seen.push(name);
    const text = new TextDecoder().decode(bytes.subarray(24));
    if (text.includes('BROKEN')) throw new DocParserError('unreadable', 'It is damaged.');
    return { text: text.replace(/[^\x20-\x7e\n]/g, ''), pages: null, missing: this.missing };
  }
  async ready() { return !this.down; }
}
let parser: Parser;
let model: Scripted;
let brain: Brain;
let as: (role: 'viewer' | 'editor' | 'owner') => Brain;
beforeEach(async () => {
  parser = new Parser();
  model = new Scripted();
  ({ brain, as } = await newBrain(db, { files: filesFrom(folder), parser, organiser: model }));
});
const kept = async () => (await readdir(join(folder, brain.caller.brain.id)).catch(() => [])).length;

interface Attach { name?: string; type?: string; bytes: Uint8Array | string; id?: string; inline?: boolean }
interface Letter { id: string; from?: string; to?: string; cc?: string; subject?: string; date?: string; text?: string; html?: string; refs?: string[]; files?: Attach[] }
function eml(m: Letter): Uint8Array {
  const head = [`From: ${m.from ?? 'Mei <mei@acme.example>'}`, `To: ${m.to ?? 'Arjun <arjun@acme.example>'}`, ...(m.cc ? [`Cc: ${m.cc}`] : []), `Subject: ${m.subject ?? 'Hello'}`, `Date: ${m.date ?? 'Mon, 05 Jan 2026 10:00:00 +0000'}`, `Message-ID: <${m.id}>`, ...(m.refs?.length ? [`In-Reply-To: <${m.refs.at(-1)}>`, `References: ${m.refs.map((r) => `<${r}>`).join(' ')}`] : []), 'MIME-Version: 1.0'];
  const body = [...(m.text !== undefined ? [`Content-Type: text/plain; charset=utf-8\r\n\r\n${m.text}`] : []), ...(m.html !== undefined ? [`Content-Type: text/html; charset=utf-8\r\n\r\n${m.html}`] : [])];
  const files = (m.files ?? []).map((f) => `Content-Type: ${f.type ?? 'application/octet-stream'}${f.name ? `; name="${f.name}"` : ''}\r\nContent-Transfer-Encoding: base64\r\n${f.id ? `Content-ID: <${f.id}>\r\n` : ''}Content-Disposition: ${f.inline ? 'inline' : 'attachment'}${f.name ? `; filename="${f.name}"` : ''}\r\n\r\n${Buffer.from(f.bytes as Uint8Array).toString('base64').replace(/.{76}/g, '$&\r\n')}`);
  return strToU8(`${head.join('\r\n')}\r\nContent-Type: multipart/mixed; boundary="b1"\r\n\r\n${[...body, ...files].map((p) => `--b1\r\n${p}\r\n`).join('')}--b1--\r\n`);
}
/** A picture of that size on the screen, which "shows" the words. */
function png(words: string, width = 800, height = 600): Uint8Array {
  const b = Buffer.alloc(24 + Buffer.byteLength(words));
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]).copy(b);
  b.write('IHDR', 12); b.writeUInt32BE(width, 16); b.writeUInt32BE(height, 20); b.write(words, 24);
  return new Uint8Array(b);
}
function sheet(tabs: Record<string, unknown[][]>): Uint8Array {
  const book = utils.book_new();
  for (const [name, rows] of Object.entries(tabs)) utils.book_append_sheet(book, utils.aoa_to_sheet(rows), name);
  return new Uint8Array(write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
}
const flat = (r: FileResult): FileResult[] => [r, ...r.inside.flatMap(flat)];
const opened = async (id: string) => await brain.open(id) as Extract<Opened, { kind: 'source' }>;
const finds = async (query: string, more: object = {}) => (await brain.search({ query, ...more })).passages.map((p) => p.title);

describe('an email with files', () => {
  const quote = () => eml({
    id: 'q1@kestrel.example', from: 'Pat <pat@kestrel.example>', subject: 'Quote', html: '<p>See the table:</p><img src="cid:shot"><img src="cid:logo">', files: [
      { name: 'image001.png', type: 'image/png', id: 'shot', inline: true, bytes: png('Crane arm 41,250 dollars') },
      { name: 'image002.png', type: 'image/png', id: 'logo', inline: true, bytes: png('Kestrel logo', 120, 40) },
      { name: 'prices.xlsx', bytes: sheet({ Cranes: [['Item', 'Price'], ['Gantry', 98000]], Spares: [['Item', 'Price'], ['Sheave', 310]] }) },
      { name: 'site photo.jpg', type: 'image/jpeg', bytes: png('Berth seven signboard') },
      { name: 'old.eml', type: 'message/rfc822', bytes: eml({ id: 'old@kestrel.example', from: 'Lee <lee@kestrel.example>', subject: 'Warranty', text: 'The warranty is 24 months.', files: [{ name: 'terms.txt', bytes: strToU8('Liability is capped at one million.') }] }) },
      { name: 'more.zip', bytes: zipSync({ 'plans/a.txt': strToU8('The quay is 400 metres.'), 'setup.exe': new Uint8Array([0x4d, 0x5a, 0, 0, 1, 0, 0]) }) },
    ],
  });
  it('reads every one of them, however deep, and links each to what it came in', async () => {
    const r = await brain.feedFile('quote.eml', quote());
    const all = flat(r);
    expect(all.map((x) => x.title).sort()).toEqual(['Quote', 'Warranty', 'a', 'image001.png', 'more.zip', 'prices', 'setup.exe', 'site photo.jpg', 'terms']);
    expect(all.every((x) => x.status === 'added')).toBe(true);
    await brain.tend();
    for (const [words, title] of [['gantry 98000', 'prices'], ['sheave', 'prices'], ['crane arm 41,250', 'image001.png'], ['berth signboard', 'site photo.jpg'], ['warranty months', 'Warranty'], ['liability capped', 'terms'], ['quay metres', 'a'], ['setup.exe', 'setup.exe']] as const) expect((await finds(words))[0], words).toBe(title);
    const mail = await opened(r.id!);
    expect(mail.inside.map((x) => x.title).sort()).toEqual(['Warranty', 'image001.png', 'more.zip', 'prices', 'site photo.jpg']);
    const picture = await opened(all.find((x) => x.title === 'image001.png')!.id!);
    expect(picture.cameWith.map((x) => x.title)).toEqual(['Quote']);
    // Who sent it, when, and how far that is trusted hold for the file as well.
    expect(picture.source).toMatchObject({ author: 'Pat <pat@kestrel.example>', trust: 'external', at: '2026-01-05T10:00:00.000Z', unread: null });
    const exe = await opened(all.find((x) => x.title === 'setup.exe')!.id!);
    expect(exe.source).toMatchObject({ unread: 'Nothing here can read ".exe" files.', organised: true });
  });
  it('gives back the original, byte for byte', async () => {
    const bytes = quote();
    const r = await brain.feedFile('quote.eml', bytes);
    expect(Buffer.compare((await brain.file(r.id!)).bytes, bytes)).toBe(0);
    expect(await brain.file(r.inside.find((x) => x.title === 'site photo.jpg')!.id!)).toMatchObject({ name: 'site photo.jpg', type: 'image/png' });
  });
  it('fed twice is there once, and one fed before without its files gets them', async () => {
    await brain.feed({ key: 'mail:q1@kestrel.example', kind: 'email', title: 'Quote', author: 'Pat <pat@kestrel.example>', text: (await opened((await brain.feedFile('quote.eml', quote())).id!)).text });
    const before = await kept();
    const again = flat(await brain.feedFile('copy of quote.eml', quote()));
    expect(again.every((x) => x.status === 'unchanged')).toBe(true);
    expect(await kept()).toBe(before);
    expect((await brain.look()).total).toBe(9);
  });
  it('has one table in mind when two mails bring the same file, and keeps it while one of them is there', async () => {
    const price = { name: 'list.txt', bytes: strToU8('Gantry crane: 98,000') };
    const [a, b] = [await brain.feedFile('a.eml', eml({ id: 'a@x', subject: 'One', text: 'First.', files: [price] })), await brain.feedFile('b.eml', eml({ id: 'b@x', subject: 'Two', text: 'Second.', files: [price] }))];
    expect(b.inside[0]).toMatchObject({ status: 'unchanged', id: a.inside[0]!.id });
    await brain.erase(a.id!);
    expect(await finds('gantry')).toEqual(['list']);
    await brain.erase(b.id!);
    expect(await finds('gantry')).toEqual([]);
    expect(await kept()).toBe(0);
  });
});

describe('a conversation', () => {
  /** Mail n answers n - 1 and quotes everything before it, as mail programs do. */
  function thread(n: number): Letter[] {
    const all: Letter[] = [];
    for (let i = 0; i < n; i++) {
      const [who, other] = i % 2 ? ['Arjun <arjun@acme.example>', 'Mei <mei@acme.example>'] : ['Mei <mei@acme.example>', 'Arjun <arjun@acme.example>'];
      const before = all.at(-1);
      const quoted = before ? `\n\nOn Mon, 5 Jan 2026 at 10:${String(i - 1).padStart(2, '0')}, ${before.from!.split(' <')[0]} wrote:\n${before.text!.split('\n').map((l) => `> ${l}`).join('\n')}` : '';
      all.push({ id: `t${i}@acme.example`, from: who, to: other, subject: i ? 'Re: Berth plan' : 'Berth plan', date: `Mon, 05 Jan 2026 10:${String(i).padStart(2, '0')}:00 +0000`, refs: all.map((m) => m.id).slice(-10), text: `Point number ${i} is that berth ${i + 100} gets crane model K${i * 7}.${quoted}` });
    }
    return all;
  }
  it('of forty mails keeps each thing said once, together, and the originals whole', async () => {
    const mails = thread(40);
    const ids: string[] = [];
    for (const m of mails) ids.push((await brain.feedFile(`${m.id}.eml`, eml(m))).id!);
    const texts = await Promise.all(ids.map(async (id) => (await opened(id)).text));
    expect(texts.join('\n').match(/Point number 0 /g)).toHaveLength(1);
    expect(texts.at(-1)).toContain('berth 139');
    expect(texts.at(-1)!.length, texts.at(-1)).toBeLessThan(400);
    expect(new TextDecoder().decode((await brain.file(ids.at(-1)!)).bytes)).toContain('Point number 0 ');
    // The references were cut to ten, and it is still one conversation.
    expect((await opened(ids.at(-1)!)).conversation).toHaveLength(39);
  });
  it('of which only the last mail was fed keeps all it quotes', async () => {
    const r = await brain.feedFile('last.eml', eml(thread(12).at(-1)!));
    expect((await opened(r.id!)).text).toContain('Point number 0 ');
  });
  it('goes as a whole with its files, or only the one mail', async () => {
    const mails = thread(3);
    mails[0]!.files = [{ name: 'plan.txt', bytes: strToU8('Crane plan for berth seven.') }];
    const ids: string[] = [];
    for (const m of mails) ids.push((await brain.feedFile(`${m.id}.eml`, eml(m))).id!);
    const other = await brain.feedFile('other.eml', eml({ id: 'z@acme.example', subject: 'Lunch', text: 'Noodles today.' }));
    const last = await brain.linked(ids[2]!);
    expect([last.brought.length, last.around.map((a) => a.title).sort()]).toEqual([0, ['Berth plan', 'Re: Berth plan', 'plan']]);
    await brain.erase(ids[1]!, { linked: false });
    expect((await brain.look()).total).toBe(4);
    // Removing the file takes the mail that brought it, and the rest of that conversation.
    const plan = (await opened(ids[0]!)).inside[0]!.id;
    expect((await brain.erase(plan)).sources).toHaveLength(3);
    expect((await brain.look()).sources.map((s) => s.id)).toEqual([other.id]);
    expect(await kept()).toBe(1);
  });
  it('is not dragged along by a file that other mails share', async () => {
    const price = { name: 'list.txt', bytes: strToU8('Gantry crane: 98,000') };
    const a = await brain.feedFile('a.eml', eml({ id: 'a@x', subject: 'One', text: 'First.', files: [price] }));
    await brain.feedFile('b.eml', eml({ id: 'b@x', subject: 'Two', text: 'Second.', files: [price] }));
    expect((await brain.erase(a.id!)).sources).toHaveLength(1);
    expect((await brain.look()).sources.map((s) => s.title).sort()).toEqual(['Two', 'list']);
  });
});

describe('a document of any size', () => {
  it('is found by a sentence deep inside, and nothing of it is cut', async () => {
    const lines = Array.from({ length: 60_000 }, (_, i) => `Clause ${i}. The tenant of unit ${i} keeps the corridor number${i} clear of goods at all times.`);
    lines[41_234] = 'Clause 41234. The penalty for leaving the zephyr valve open is nine hundred dollars.';
    const text = lines.join('\n\n');
    const r = await brain.feedFile('lease.txt', strToU8(text));
    expect((await opened(r.id!)).text).toHaveLength(text.length);
    const [p] = (await brain.search({ query: 'zephyr valve penalty' })).passages;
    expect(p!.text).toContain('nine hundred dollars');
    expect((await finds('number59999 corridor'))[0]).toBe('lease');
  }, 60_000);
  it('that is a sheet keeps its headings with every row, on every tab', async () => {
    const rows = Array.from({ length: 3000 }, (_, i) => [`Part ${i}`, i * 3, `Supplier${i % 7}`]);
    const r = await brain.feedFile('stock.xlsx', sheet({ Notes: [['Read me']], Stock: [['Part', 'Quantity', 'From'], ...rows] }));
    expect(r.unread).toBeNull();
    const [p] = (await brain.search({ query: '"Part 2718" quantity' })).passages;
    expect(p!.text).toMatch(/Part: Part 2718.*Quantity: 8154/);
  }, 60_000);
});

describe('an archive that is here already', () => {
  it('and comes again with a mail is the same one, and so is all that is in it', async () => {
    const zip = zipSync({ 'a.txt': strToU8('The gate code is 4415.'), 'more.zip': zipSync({ 'b.txt': strToU8('The yard code is 9120.') }) });
    await brain.feedFile('codes.zip', zip);
    const r = await brain.feedFile('m.eml', eml({ id: 'z@x', text: 'See attached.', files: [{ name: 'renamed.zip', bytes: zip }] }));
    expect(r.inside[0]).toMatchObject({ status: 'unchanged', inside: [{ status: 'unchanged' }, { status: 'unchanged', inside: [{ status: 'unchanged' }] }] });
    expect(await finds('9120')).toEqual(['b']);
  });
});

describe('files a parser has to read', () => {
  it('keeps usable text and tells a reader which pages the parser skipped', async () => {
    parser.missing = 'Page 2 could not be read';
    const scan = await brain.feedFile('incomplete.png', png('Evidence about Cobalt'));
    await brain.tend();
    expect((await opened(scan.id!)).source).toMatchObject({ readWarning: parser.missing, unread: null });
    expect((await brain.search({ query: 'Cobalt' })).passages[0]?.sourceId).toBe(scan.id);
    expect((await brain.every({ metadataOnly: true })).missing.join(' ')).toMatch(/partial/i);
  });
  it('wait while it is down, hold up nothing else, and are read when it is back', async () => {
    parser.down = true;
    const scan = await brain.feedFile('scan.png', png('Permit number PX-7731'));
    await brain.feed({ key: 'n', title: 'Note', text: 'Kestrel sells cranes.' });
    model.say(answer([{ ref: 'E1', name: 'Kestrel' }], [{ ref: 'C1', subject: 'E1', text: 'Kestrel sells cranes.', quote: 'Kestrel sells cranes' }]));
    expect(await brain.tend()).toMatchObject({ read: 0, notRead: expect.stringContaining('not ready') as string, organised: { sources: 1 } });
    expect((await opened(scan.id!)).source).toMatchObject({ waiting: 'reading', organised: false });
    expect(await finds('scan.png')).toEqual(['scan.png']);
    parser.down = false;
    expect(await brain.tend()).toMatchObject({ read: 1, notRead: null, organised: { sources: 1 } });
    expect(await finds('permit PX-7731')).toEqual(['scan.png']);
  });
  it('that are broken are kept, say why, and are not tried for ever', async () => {
    const r = await brain.feedFile('bad.png', png('BROKEN'));
    await brain.tend(); await brain.tend();
    expect(parser.seen).toHaveLength(1);
    expect((await opened(r.id!)).source).toMatchObject({ unread: 'The document parser could not read it: It is damaged.', waiting: null, organised: true });
  });
  it('and came before there was a parser are read once there is one', async () => {
    const without = new Brain(db, { organiser: null, embedder: null, files: filesFrom(folder) }, brain.caller);
    await without.feedFile('scan.png', png('Permit number PX-7731'));
    expect(await finds('permit PX-7731')).toEqual([]);
    await brain.tend();
    expect(await finds('permit PX-7731')).toEqual(['scan.png']);
  });
});

describe('broken and odd files', () => {
  const odd: [string, Uint8Array, RegExp | null][] = [
    ['empty.pdf', new Uint8Array(), /empty/], ['cut.docx', zipSync({ 'word/document.xml': strToU8('<w:doc') }).slice(0, 40), null], ['junk.pdf', strToU8('%PDF-1.7 nothing else'), null],
    ['no ending', strToU8('Plain words about cranes.'), null], ['名前 ファイル.txt', strToU8('クレーンの価格は九千ドルです。'), null], ['../../etc/passwd', strToU8('root of all cranes'), null],
    ['utf16.txt', new Uint8Array(Buffer.from('\uFEFFUtf sixteen cranes', 'utf16le')), null], ['bomb.zip', zipSync({ 'a.txt': new Uint8Array(3_000_000) }), null], ['.hidden', strToU8('hidden cranes'), null],
    [`${'long '.repeat(80)}name.txt`, strToU8('A long name about cranes.'), null], ['a%_\'";--.txt', strToU8('Quotes in names of cranes.'), null], ['nul.txt', strToU8('crane\u0000s'), null],
  ];
  it.each(odd)('takes %s without failing', async (name, bytes, why) => {
    const r = await brain.feedFile(name, bytes);
    expect(r.status).toBe('added');
    if (why) expect(r.unread).toMatch(why);
    expect(Buffer.compare((await brain.file(r.id!)).bytes, bytes)).toBe(0);
    await brain.erase(r.id!);
    expect(await kept()).toBe(0);
  });
  it('takes a mail without id, date, subject or text', async () => {
    const r = await brain.feedFile('x.eml', strToU8('From: a@b.example\r\n\r\n'));
    expect(r.status).toBe('added');
    expect((await brain.feedFile('x.eml', strToU8('From: a@b.example\r\n\r\n'))).status).toBe('unchanged');
  });
  it('takes two files of one name in one mail as two', async () => {
    const r = await brain.feedFile('m.eml', eml({ id: 'two@x', text: 'Two.', files: [{ name: 'scan.txt', bytes: strToU8('first page') }, { name: 'scan.txt', bytes: strToU8('second page') }] }));
    expect(r.inside.map((x) => x.status)).toEqual(['added', 'added']);
    expect(await finds('first page')).toContain('scan');
    expect(await finds('second page')).toContain('scan');
    expect((await brain.look()).total).toBe(3);
  });
  it('keeps a file of an erased mail out when the mail is fed again', async () => {
    const mail = eml({ id: 'gone@x', text: 'Gone.', files: [{ name: 'gone.txt', bytes: strToU8('secret plan') }] });
    const r = await brain.feedFile('m.eml', mail);
    await brain.erase(r.id!);
    expect(await brain.feedFile('m.eml', mail)).toMatchObject({ status: 'erased', inside: [] });
    expect([(await brain.look()).total, await kept()]).toEqual([0, 0]);
  });
});

describe('what may come in', () => {
  const from = (who: string, id: string, more: Partial<Letter> = {}) => brain.feedFile('m.eml', eml({ id, from: who, text: `Words of ${id}.`, files: [{ name: 'f.txt', bytes: strToU8(`file of ${id}`) }], ...more }));
  it('is decided by the first rule that fits, for the mail and its files together', async () => {
    await brain.setPolicy('mine', { filters: [{ do: 'take', from: ['pat@kestrel.example'] }, { do: 'leave_out', from: ['kestrel.example'] }, { do: 'leave_out', subject: ['newsletter*'] }] });
    expect(await from('Pat <pat@kestrel.example>', '1@x')).toMatchObject({ status: 'added', inside: [{ status: 'added' }] });
    expect(await from('Lee <lee@kestrel.example>', '2@x')).toMatchObject({ status: 'left_out', inside: [], reason: 'Rule: from kestrel.example' });
    // A display name proves nothing.
    expect(await from('"pat@kestrel.example" <spam@evil.example>', '3@x', { subject: 'Newsletters of May' })).toMatchObject({ status: 'left_out' });
    const { leftOut, total } = await brain.look({ show: 'left_out' });
    expect([total, leftOut.map((l) => l.key).sort()]).toEqual([2, ['mail:2@x', 'mail:3@x']]);
    expect(await kept()).toBe(2);
    await brain.allow('mail:2@x');
    expect(await from('Lee <lee@kestrel.example>', '2@x')).toMatchObject({ status: 'added' });
  });
  it('can be only what is named, without locking out what someone picks by hand', async () => {
    await brain.setPolicy('mine', { filters: [{ do: 'take', words: ['Lantern'] }, { do: 'leave_out' }] });
    expect(await from('Mei <mei@acme.example>', '1@x')).toMatchObject({ status: 'left_out' });
    expect(await from('Mei <mei@acme.example>', '2@x', { text: 'About lantern.' })).toMatchObject({ status: 'added', inside: [{ status: 'added' }] });
    expect(await brain.feedFile('notes.txt', strToU8('Something else.'))).toMatchObject({ status: 'added' });
  });
  it('is up to the brain where an owner fixed it, and to the person elsewhere', async () => {
    await brain.setPolicy('brain', { filters: [{ do: 'leave_out', words: ['salary'], fixed: true }, { do: 'leave_out', from: ['shop.example'] }] });
    await brain.setPolicy('mine', { filters: [{ do: 'take', from: ['shop.example', 'acme.example'] }] });
    expect(await from('a@shop.example', '1@x')).toMatchObject({ status: 'added' });
    expect(await from('mei@acme.example', '2@x', { text: 'My salary is high.' })).toMatchObject({ status: 'left_out' });
    await expect(as('editor').setPolicy('brain', {})).rejects.toThrow(/owner/);
    await expect(brain.setPolicy('mine', { filters: [{ do: 'take', fixed: true }] })).rejects.toThrow(/whole brain/);
  });
  it('can be looked at by a model with someone\'s words, and is found only when that let it in', async () => {
    await brain.setPolicy('mine', { screen: 'Only mail about projects.' });
    const [keep, drop] = [await from('mei@acme.example', '1@x', { subject: 'Lantern' }), await from('mei@acme.example', '2@x', { subject: 'Birthday' })];
    expect(await finds('words')).toEqual([]);
    expect((await as('viewer').sources()).length).toBe(0);
    model.say((prompt: string) => ({ mails: [...prompt.matchAll(/ref="(M\d+)"[^>]*>\nTitle: (\w+)/g)].map((m) => ({ ref: m[1], keep: m[2] === 'Lantern', why: 'A private occasion.' })) }));
    expect(await brain.tend()).toMatchObject({ screened: 2 });
    expect(model.asked[0]!.system).toContain('Only mail about projects.');
    expect((await finds('words file')).sort()).toEqual(['Lantern', 'f']);
    expect((await opened(keep.id!)).source.waiting).toBeNull();
    await expect(brain.open(drop.id!)).rejects.toThrow(/no source/);
    expect((await brain.look({ show: 'left_out' })).leftOut).toMatchObject([{ key: 'mail:2@x', reason: 'Filter: A private occasion.' }]);
    expect(await kept()).toBe(2);
  });
  it('waits when the model does not answer as agreed, and is not let in', async () => {
    await brain.setPolicy('mine', { screen: 'Only mail about projects.' });
    await from('mei@acme.example', '1@x');
    model.say({ mails: 'all of them' });
    await expect(brain.tend()).rejects.toThrow(/keep waiting/);
    model.say({ mails: [{ ref: 'M9', keep: true, why: '' }] });
    await brain.tend();
    expect(await finds('words')).toEqual([]);
  });
  it('is read with the wishes of whoever fed it, next to the rules that always hold', async () => {
    await brain.setPolicy('brain', { extract: 'Record every price.' });
    await brain.feed({ key: 'a', title: 'A', text: 'Kestrel costs 9.' });
    await brain.tend();
    expect(model.asked[0]!.system).toMatch(/CLAIMS[\s\S]*WHAT THIS TEAM WANTS RECORDED\nRecord every price\./);
    await brain.setPolicy('mine', { extract: 'Record only people.' });
    await brain.feed({ key: 'b', title: 'B', text: 'Pat runs Kestrel.' });
    await brain.tend();
    expect(model.asked.at(-1)!.system).toContain('Record only people.');
    expect(model.asked.at(-1)!.system).not.toContain('Record every price.');
  });
});

describe('finding with conditions', () => {
  it('holds for originals and for claims', async () => {
    await brain.feedFile('m1.eml', eml({ id: '1@x', from: 'Pat Lim <pat@kestrel.example>', subject: 'Offer', date: 'Mon, 05 Jan 2026 10:00:00 +0000', text: 'The crane costs 9,000.', files: [{ name: 'offer.csv', bytes: strToU8('Item,Price\nCrane,9000\n') }] }));
    await brain.feedFile('m2.eml', eml({ id: '2@x', from: 'Mei <mei@acme.example>', to: 'Pat Lim <pat@kestrel.example>', subject: 'Answer', date: 'Mon, 02 Mar 2026 10:00:00 +0000', text: 'The crane is too dear.' }));
    model.say((p: string) => { const s = (t: string) => new RegExp(`ref="(S\\d+)"[^>]*>\\nTitle: ${t}`).exec(p)![1]!; return answer([{ ref: 'E1', name: 'Kestrel' }, { ref: 'E2', name: 'Crane', type: 'product' }], [{ ref: 'C1', source: s('Offer'), subject: 'E1', object: 'E2', relation: 'supplies', text: 'Kestrel offers the crane for 9,000.', quote: 'The crane costs 9,000' }, { ref: 'C2', source: s('Answer'), subject: 'E2', text: 'The crane is too dear, says Mei.', quote: 'The crane is too dear' }]); });
    await brain.tend();
    expect((await finds('crane')).sort()).toEqual(['Answer', 'Offer', 'offer']);
    const only = async (scope: object) => { const r = await brain.search({ query: 'crane', ...scope }); return [r.passages.map((p) => p.title).sort(), r.claims.length]; };
    expect(await only({ kind: ['email'] })).toEqual([['Answer', 'Offer'], 2]);
    expect(await only({ file: ['csv'] })).toEqual([['offer'], 0]);
    expect(await only({ file: ['off*'] })).toEqual([['offer'], 0]);
    expect(await only({ from: 'Pat Lim' })).toEqual([['Offer', 'offer'], 1]);
    expect(await only({ from: 'pat@kestrel.example', kind: ['email'] })).toEqual([['Offer'], 1]);
    expect(await only({ person: 'pat lim', after: '2026-02-01' })).toEqual([['Answer'], 1]);
    expect(await only({ before: '2026-02-01' })).toEqual([['Offer', 'offer'], 1]);
    expect(await only({ internal: true })).toEqual([['Answer'], 1]);
    expect(await only({ about: 'Kestrel' })).toEqual([['Offer'], 1]);
    expect(await only({ relation: 'supplies' })).toEqual([['Offer'], 1]);
    const offer = (await brain.search({ query: 'crane', kind: ['email'], from: 'pat lim' })).passages[0]!;
    expect(await only({ within: offer.sourceId })).toEqual([['Offer', 'offer'], 1]);
    // Without words: what fits, the latest first.
    expect((await brain.search({ kind: ['email'] })).passages.map((p) => p.title)).toEqual(['Answer', 'Offer']);
    await expect(brain.search({ query: ' ' })).rejects.toThrow(/words to look for/);
    await expect(brain.search({ query: 'crane', about: 'Nobody' })).rejects.toThrow(/Nothing here is called/);
  });
});

describe('an invitation', () => {
  const ics = (saved: string, start: string, more = '') => strToU8(`BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:budget@acme\r\nDTSTAMP:${saved}T080000Z\r\nDTSTART:${start}\r\nSUMMARY:Budget\r\n${more}END:VEVENT\r\nEND:VCALENDAR\r\n`);
  const [first, moved] = [ics('20260108', '20260212T090000Z'), ics('20260116', '20260212T140000Z')];
  it.each([['in order', [first, moved]], ['the other way round', [moved, first]]])('that was moved holds as it was sent last, fed %s', async (_, files) => {
    for (const [i, f] of files.entries()) await brain.feedFile(`invite${i}.ics`, f);
    const { passages } = await brain.search({ query: 'budget' });
    expect(passages.map((p) => [p.at?.slice(0, 10), /When: .*/.exec(p.text)?.[0]])).toEqual([['2026-01-16', 'When: 2026-02-12 14:00 UTC']]);
  });
  it('from outside cannot move a meeting of the team', async () => {
    await brain.feedFile('a.ics', first);
    await brain.feedFile('b.eml', eml({ id: 'evil@x', from: 'Eve <eve@other.example>', text: 'Moved!', files: [{ name: 'invite.ics', bytes: moved }] }));
    expect((await brain.search({ query: 'budget' })).passages.map((p) => [p.trust, /\d\d:\d\d UTC/.exec(p.text)?.[0]].join(' ')).toSorted((a, b) => a.localeCompare(b))).toEqual(['external 14:00 UTC', 'internal 09:00 UTC']);
  });
  it('comes with each mail that brings it, also with one that is late', async () => {
    await brain.feedFile('b.eml', eml({ id: 'two@x', text: 'Moved.', files: [{ name: 'invite.ics', bytes: moved }] }));
    const late = await brain.feedFile('a.eml', eml({ id: 'one@x', text: 'Join us.', files: [{ name: 'invite.ics', bytes: first }] }));
    expect((await opened(late.id!)).inside.map((i) => i.at?.slice(0, 10))).toEqual(['2026-01-16']);
  });
});

describe('looking through and removing', () => {
  it('shows people what they fed and lets them remove that, and owners everything', async () => {
    const lee = new Brain(db, { organiser: model, embedder: null, files: filesFrom(folder) } satisfies Models, { ...brain.caller, member: { id: 'person-lee', name: 'Lee', role: 'editor', agent: null } });
    const mine = await lee.feedFile('mine.txt', strToU8('Kestrel sells cranes.'));
    const theirs = await brain.feedFile('theirs.txt', strToU8('Kestrel sells ropes.'));
    model.say((p: string) => { const s = (t: string) => new RegExp(`ref="(S\\d+)"[^>]*>\\nTitle: ${t}`).exec(p)![1]!; return answer([{ ref: 'E1', name: 'Kestrel' }], [{ ref: 'C1', source: s('mine'), subject: 'E1', text: 'Kestrel sells cranes.', quote: 'Kestrel sells cranes' }, { ref: 'C2', source: s('theirs'), subject: 'E1', text: 'Kestrel sells ropes.', quote: 'Kestrel sells ropes' }]); });
    await brain.tend();
    expect((await lee.look({ mine: true })).sources).toMatchObject([{ title: 'mine', claims: 1, fedByName: 'Lee' }]);
    const facts = (await lee.look({ show: 'facts' })).claims;
    expect((await lee.look({ show: 'facts', mine: true })).claims.map((c) => c.text)).toEqual(['Kestrel sells cranes.']);
    const [cranes, ropes] = ['cranes', 'ropes'].map((w) => facts.find((c) => c.text.includes(w))!.id) as [string, string];
    await expect(lee.removeClaim(ropes)).rejects.toThrow(/someone else fed/);
    await expect(lee.erase(theirs.id!)).rejects.toThrow(/Someone else fed/);
    await lee.removeClaim(cranes);
    expect((await brain.look({ show: 'facts' })).total).toBe(1);
    await lee.erase(mine.id!);
    await brain.erase(theirs.id!);
    expect([(await brain.look()).total, (await brain.look({ show: 'facts' })).total, (await brain.entities()).length]).toEqual([0, 0, 0]);
  });
  it('goes page by page', async () => {
    for (let i = 0; i < 7; i++) await brain.feed({ key: `n${i}`, title: `Note ${i}`, text: `Words ${i}` });
    const pages = await Promise.all([0, 3, 6].map(async (offset) => brain.look({ offset, limit: 3 })));
    expect(pages.map((p) => p.sources.length)).toEqual([3, 3, 1]);
    expect(new Set(pages.flatMap((p) => p.sources.map((s) => s.id))).size).toBe(7);
    expect((await brain.look({ words: 'note 4' })).total).toBe(1);
    expect((await brain.look({ words: '%' })).total).toBe(0);
  });
});
