/** Files that take a document parser, read through the client that ships, against a service that behaves badly. */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { docParser } from '@agent-doc-parser/client';
import { strToU8, zipSync } from 'fflate';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { Brain } from '../src/index.js';
import type { Opened } from '../src/types.js';
import type { Db } from '../src/index.js';
import { filesFrom } from '../src/index.js';
import { due } from './inside.js';
import { answer, newBrain, Scripted, testDb } from './helpers.js';

let db: Db;
let folder: string;
beforeAll(async () => { db = await testDb(); folder = await mkdtemp(join(tmpdir(), 'brain-parser-')); });
afterAll(async () => { await db.close(); await rm(folder, { recursive: true, force: true }); });

/** Answers as Docling does. A picture is read as the text in it, and "POISON" is a file it never finishes. */
class Service {
  up = true;
  key = 'right';
  /** What its worker does not survive takes the whole service down. */
  fragile = false;
  /** What it could not finish it can now. */
  healed = false;
  sent: string[] = [];
  private texts = new Map<string, string | null>();
  fetch: typeof fetch = async (input, init) => {
    const { pathname } = new URL(String(input));
    if (!this.up) throw new TypeError('fetch failed');
    if (pathname === '/ready') return new Response('ok');
    if (new Headers(init?.headers).get('x-api-key') !== this.key) return new Response('no', { status: 401 });
    const id = pathname.split('/').at(-1)!;
    if (pathname.startsWith('/v1/result/')) return Response.json({ status: 'success', document: { md_content: this.texts.get(id) }, errors: [] });
    const form = init!.body as FormData;
    const file = form.get('files') as File;
    const text = await file.text();
    const task = `t${this.sent.push(file.name)}`;
    if (text.includes('POISON') && !this.healed) {
      if (this.fragile) this.up = false;
      return Response.json({ task_id: task, task_status: 'failure', error_message: 'The worker stopped.' });
    }
    this.texts.set(task, text.slice(text.indexOf(':') + 1).replaceAll('<break>', String(form.get('md_page_break_placeholder') ?? ' ')));
    return Response.json({ task_id: task, task_status: 'success' });
  };
}
let service: Service;
let model: Scripted;
let brain: Brain;
const parserFor = (key: string, timeoutMs?: number) => docParser({ url: 'http://parser.example', key, fetch: service.fetch, timeoutMs });
beforeEach(async () => {
  service = new Service();
  model = new Scripted();
  ({ brain } = await newBrain(db, { files: filesFrom(folder), parser: parserFor('right'), organiser: model }));
});
const picture = (text: string) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...strToU8(`:${text}`)]);
const scan = (text: string) => new Uint8Array([0x49, 0x49, 0x2a, 0x00, ...strToU8(`:${text}`)]);
const poison = new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...strToU8('POISON')]);
const open = async (id: string | null) => await brain.open(id!) as Opened & { kind: 'source' };
const finds = async (query: string) => (await brain.search({ query })).passages.map((p) => p.title);
/** The parser reads something else in between, so it is not the parser. */
const works = async (n: number) => { await brain.feedFile(`works ${n}.png`, picture(`Other ${n}`)); return brain.tend(); };
/** The wait before the next try is over. */
const later = () => db.admin.query(`update sources set reading_until = case when reading_until is not null then now() - interval '1 second' end, fed_at = fed_at - interval '1 hour' where brain_id = $1`, [brain.caller.brain.id]);
const isDue = async () => (await due(db, { facts: false, labels: false })).some((b) => b.id === brain.caller.brain.id);

it('a service that is down is not waited for, and holds up nothing else', async () => {
  service.up = false;
  const r = await brain.feedFile('scan.png', picture('Permit PX-7731'));
  await brain.feed({ key: 'n', title: 'Note', text: 'Kestrel sells cranes.' });
  model.say(answer([{ ref: 'E1', name: 'Kestrel' }], [{ ref: 'C1', subject: 'E1', text: 'Kestrel sells cranes.', quote: 'Kestrel sells cranes' }]));
  expect(await brain.tend()).toMatchObject({ read: 0, notRead: expect.stringMatching(/not ready.*down.*address/) as string, organised: { sources: 1 } });
  expect((await open(r.id)).source).toMatchObject({ waiting: 'reading' });
  service.up = true;
  expect(await brain.tend()).toMatchObject({ read: 1, notRead: null });
});
it('a key that is refused is told as something to change, and with the right one the files are read', async () => {
  service.key = 'changed';
  const r = await brain.feedFile('scan.png', picture('Permit PX-7731'));
  for (let n = 0; n < 7; n++) expect(await brain.tend()).toMatchObject({ read: 0, notRead: expect.stringMatching(/does not accept the key.*Someone has to change/) as string });
  expect((await open(r.id)).source).toMatchObject({ waiting: 'reading' });
  const right = new Brain(db, { organiser: null, embedder: null, files: filesFrom(folder), parser: parserFor('changed') }, brain.caller);
  expect(await right.tend()).toMatchObject({ read: 1, notRead: null });
  expect(await finds('permit')).toEqual(['scan.png']);
});
it('a file it never finishes holds up none behind it, is tried less and less, and is then given up', async () => {
  brain = new Brain(db, { organiser: null, embedder: null, files: filesFrom(folder), parser: parserFor('right') }, brain.caller);
  const bad = await brain.feedFile('budget.ods', poison);
  for (let n = 0; n < 9; n++) await brain.feedFile(`scan ${n}.png`, picture(`Permit number ${n}`));
  expect(await brain.tend()).toMatchObject({ read: 9, notRead: expect.stringContaining('The worker stopped.') as string });
  expect((await open(bad.id)).source).toMatchObject({ waiting: 'reading' });
  const sent = service.sent.length;
  expect(await isDue()).toBe(false);
  expect(await brain.tend()).toMatchObject({ read: 0, notRead: null });
  expect(service.sent).toHaveLength(sent);
  // The first try counts if one of those read at the same time was done before it failed.
  let more = 0;
  while ((await open(bad.id)).source.waiting && more < 9) { await works(++more); await later(); expect(await isDue()).toBe(true); await brain.tend(); }
  expect([4, 5]).toContain(more);
  expect((await open(bad.id)).source).toMatchObject({ waiting: null, unread: expect.stringMatching(/did not finish it in 5 tries.*The worker stopped/) as string });
  const all = service.sent.length;
  await later(); await brain.tend();
  expect(service.sent).toHaveLength(all);
  expect((await brain.file(bad.id!)).bytes).toEqual(poison);
  // Whoever feeds it again asks for another try.
  service.healed = true;
  expect(await brain.feedFile('budget.ods', poison)).toMatchObject({ status: 'unchanged', id: bad.id });
  await brain.tend();
  expect((await open(bad.id)).source).toMatchObject({ waiting: null, unread: null });
});
it('a file it never finishes waits longer each time, also in a brain where nothing else is read', async () => {
  const bad = await brain.feedFile('budget.ods', poison);
  const waits: number[] = [];
  for (let n = 0; n < 5; n++) {
    await brain.tend();
    const { rows: [r] } = await db.admin.query<{ minutes: number }>('select extract(epoch from reading_until - now())::float / 60 as minutes from sources where id = $1', [bad.id]);
    waits.push(r!.minutes);
    await later();
  }
  for (const [n, least] of [10, 60, 360, 2160, 2160].entries()) { expect(waits[n]).toBeGreaterThan(least * 0.99); expect(waits[n]).toBeLessThan(least * 1.51); }
  expect((await open(bad.id)).source).toMatchObject({ waiting: 'reading' });
});
it('a file is to blame as well when the parser read one of another brain in between', async () => {
  const bad = await brain.feedFile('budget.ods', poison);
  const { brain: other } = await newBrain(db, { files: filesFrom(folder), parser: parserFor('right') });
  for (let n = 0; n < 6; n++) { await other.feedFile(`other ${n}.png`, picture(`Other ${n}`)); await other.tend(); await brain.tend(); await later(); }
  expect((await open(bad.id)).source).toMatchObject({ waiting: null, unread: expect.stringMatching(/did not finish it in 5 tries/) as string });
});
it('files are not to blame for a parser that is up and finishes nothing', async () => {
  const [one, two] = [await brain.feedFile('one.ods', poison), await brain.feedFile('two.ods', new Uint8Array([...poison, 1]))];
  for (let n = 0; n < 9; n++) { expect(await brain.tend()).toMatchObject({ read: 0, notRead: expect.stringContaining('The worker stopped.') as string }); await later(); }
  service.healed = true;
  expect(await brain.tend()).toMatchObject({ read: 2, notRead: null });
  expect([(await open(one.id)).source.unread, (await open(two.id)).source.unread]).toEqual([null, null]);
});
it('an original that the store does not give holds up nothing, waits, and can be fed again', async () => {
  const store = filesFrom(folder);
  let fault: 'refused' | 'missing' | null = null;
  let bad = '';
  const patchy = { ...store, name: store.name, put: store.put.bind(store), remove: store.remove.bind(store), removeAll: store.removeAll.bind(store),
    get: async (key: string) => { if (!key.endsWith(bad) || !fault) return store.get(key); if (fault === 'refused') throw new Error('403 AccessDenied'); return null; } };
  brain = new Brain(db, { organiser: null, embedder: null, files: patchy, parser: parserFor('right') }, brain.caller);
  const r = await brain.feedFile('scan.png', picture('Permit PX-7731'));
  bad = r.id!;
  for (let n = 0; n < 9; n++) await brain.feedFile(`scan ${n}.png`, picture(`Number ${n}`));
  fault = 'refused';
  expect(await brain.tend()).toMatchObject({ read: 9, notRead: expect.stringContaining('403 AccessDenied') as string });
  expect((await open(r.id)).source).toMatchObject({ waiting: 'reading' });
  // The folder is not mounted for a while.
  fault = 'missing'; await later();
  expect(await brain.tend()).toMatchObject({ notRead: expect.stringContaining('missing from the store') as string });
  expect((await open(r.id)).source).toMatchObject({ waiting: 'reading' });
  for (let n = 1; n <= 5; n++) { await works(n); await later(); await brain.tend(); }
  expect((await open(r.id)).source).toMatchObject({ waiting: null, unread: 'The original file is missing from the store.' });
  // It is really gone. Whoever has the file feeds it again.
  fault = null; await store.remove(`${brain.caller.brain.id}/${bad}`);
  expect(await brain.feedFile('scan.png', picture('Permit PX-7731'))).toMatchObject({ status: 'unchanged' });
  await brain.tend();
  expect(await finds('permit PX-7731')).toEqual(['scan.png']);
});
it('a file is not to blame for a service that goes down', async () => {
  service.fragile = true;
  const hasty = new Brain(db, { organiser: null, embedder: null, files: filesFrom(folder), parser: parserFor('right', 300) }, brain.caller);
  const r = await hasty.feedFile('budget.ods', poison);
  for (let n = 0; n < 7; n++) { service.up = true; expect((await hasty.tend()).notRead).toMatch(/did not finish in time/); }
  expect((await open(r.id)).source).toMatchObject({ waiting: 'reading' });
});
it.each([['letter.doc', '.docx'], ['prices.xls', '.xlsx'], ['talk.ppt', '.pptx'], ['memo.rtf', '.docx']])('%s without text says what to do, and is not sent', async (name, better) => {
  const broken = name.endsWith('.rtf') ? strToU8('{\\rtf1 {\\pict 0102}}') : new Uint8Array(Buffer.concat([Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.alloc(600, 1)]));
  const r = await brain.feedFile(name, broken);
  expect(r.unread).toContain(`save it as ${better} or PDF`);
  // As an older version left it: sent to the parser, which blamed the file.
  await db.admin.query(`update sources set unread = 'The document parser could not read it: ConversionError' where brain_id = $1`, [brain.caller.brain.id]);
  await brain.tend(); await brain.tend();
  expect((await open(r.id)).source).toMatchObject({ waiting: null, unread: r.unread });
  expect(service.sent).toEqual([]);
});
it('an archive with the name of a document is unpacked', async () => {
  const zip = zipSync({ 'a.txt': strToU8('The crane is late.'), 'b.txt': strToU8('The ferry is early.') });
  const r = await brain.feedFile('both.docx', zip);
  expect([r.unread, r.inside.map((f) => f.title)]).toEqual([null, ['a', 'b']]);
  expect(await finds('ferry early')).toEqual(['b']);
  // As an older version left it: still waiting for the parser, which can only say no.
  await db.admin.query(`update sources set text = '', to_read = true where brain_id = $1 and id = $2`, [brain.caller.brain.id, r.id]);
  await brain.tend();
  expect((await open(r.id)).source).toMatchObject({ waiting: null, unread: null, readWarning: expect.stringContaining('Feed the file again') as string });
  expect(service.sent).toEqual([]);
  expect((await brain.feedFile('both.docx', zip)).inside).toHaveLength(2);
});
it('a recording is kept without a parser that cannot hear', async () => {
  const r = await brain.feedFile('call.mp3', new Uint8Array([0x49, 0x44, 0x33, 0, 0, 0]));
  expect(await brain.tend()).toMatchObject({ notRead: null });
  expect((await open(r.id)).source).toMatchObject({ waiting: null, unread: 'Nothing here can read ".mp3" files.' });
  expect(service.sent).toEqual([]);
});
it('pages are named where the parser knows them, and not for slides', async () => {
  const pages = await brain.feedFile('scan.tiff', scan('First<break>Second'));
  const slides = await brain.feedFile('talk.pptx', new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...strToU8(':First<break>Second')]));
  await brain.tend();
  expect((await open(pages.id)).text).toBe('# Page 1\n\nFirst\n\n# Page 2\n\nSecond');
  expect((await open(slides.id)).text).toBe('First Second');
});
