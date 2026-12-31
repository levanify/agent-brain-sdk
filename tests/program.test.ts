/** A program that uses the package as a library: what it hands in is used as it is then, and what goes wrong with it ends nothing. */
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { Brain, createApp, createBrain, embedderFrom, listBrains, mcpServer, openDb, startWorker, type Db, type Embedder, type Models } from '../src/index.js';
import { crew, newBrain, ORIGIN, Scripted, testDb } from './helpers.js';

let db: Db;
beforeAll(async () => { db = await testDb(); });
afterAll(() => db.close());
const none: Models = { organiser: null, embedder: null };
/** What Node would end the program for. */
const unheard: unknown[] = [];
const hear = (error: unknown) => { unheard.push(error); };
beforeAll(() => { process.on('unhandledRejection', hear); });
afterAll(() => { process.off('unhandledRejection', hear); });
const pause = (ms: number) => new Promise((done) => { setTimeout(done, ms); });

/** Notes every statement, and in which part of the `Db` it was. */
function noting(all: string[]): Db {
  return {
    ...db,
    admin: { query: (text, params) => { all.push(`admin ${text}`); return db.admin.query(text, params); } },
    inBrain: (id, run) => db.inBrain(id, (sql) => run({ brainId: sql.brainId, query: (text, params) => { all.push(`inBrain ${text}`); return sql.query(text, params); } })),
    adminTx: (run) => db.adminTx((sql) => run({ query: (text, params) => { all.push(`adminTx ${text}`); return sql.query(text, params); } })),
  };
}

describe('a client over MCP that has gone', () => {
  const search = { jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'search', arguments: { query: 'cranes' } } };
  const gone = (): never => { throw new Error('Not connected'); };
  const refuses = () => Promise.reject(new Error('Not connected'));
  it.each<[string, () => Promise<void>]>([['throws', gone], ['rejects', refuses]])('ends nothing when `send` %s, nor when `report` and `log` do', async (_, send) => {
    const { caller } = await newBrain(db);
    const told: string[] = [];
    // A function of a program may give a promise, whatever its type says.
    const broken = <T>(said: (told: T) => string): ((given: T) => void) => (given) => { told.push(said(given)); return send() as unknown as undefined; };
    const server = await mcpServer([new Brain(db, none, caller)], ORIGIN, { report: broken((done) => done.action), log: broken((line) => line) });
    const line: { start(): Promise<void>; send(): Promise<void>; close(): Promise<void>; onmessage?: (message: object) => void } = { start: () => Promise.resolve(), send, close: () => Promise.resolve() };
    await server.connect(line);
    line.onmessage?.(search);
    await expect.poll(() => told).toEqual(['search', 'mcp: the answer did not arrive: Error: Not connected']);
    await pause(20);
    expect(unheard).toEqual([]);
  });
  it('is answered when the database is closed', async () => {
    const own = await testDb();
    const { caller } = await newBrain(own);
    const server = await mcpServer([new Brain(own, none, caller)], ORIGIN);
    const sent: object[] = [];
    const line: { start(): Promise<void>; send(message: object): Promise<void>; close(): Promise<void>; onmessage?: (message: object) => void } = { start: () => Promise.resolve(), send: (message) => { sent.push(message); return Promise.resolve(); }, close: () => Promise.resolve() };
    await server.connect(line);
    await own.close();
    line.onmessage?.(search);
    await expect.poll(() => sent).toEqual([expect.objectContaining({ id: 7 })]);
  });
});

describe('a `Db` that a program has wrapped', () => {
  it('is asked everything through what the program put there', async () => {
    const all: string[] = [];
    const wrapped = noting(all);
    const { people, join } = crew();
    const who = (await people.identity(join('Mei').id))!;
    const caller = await createBrain(wrapped, who, { name: 'Wrapped' });
    const brain = new Brain(wrapped, none, caller);
    expect(await brain.feed({ key: 'a', title: 'A', text: 'Kestrel supplies the cranes.' })).toMatchObject({ status: 'added' });
    expect((await brain.search({ query: 'cranes' })).passages).toHaveLength(1);
    expect((await listBrains(wrapped, who)).map((one) => one.brain.id)).toContain(caller.brain.id);
    for (const part of ['admin select', 'adminTx insert into brains', 'inBrain insert into sources']) expect(all.some((line) => line.replace(/\s+/g, ' ').startsWith(part)), part).toBe(true);
    // The rules on rows hold there too.
    const { caller: other } = await newBrain(db);
    expect((await new Brain(wrapped, none, other).search({ query: 'cranes' })).passages).toEqual([]);
  });
  it('takes everything back when something in it fails, and tells the same error', async () => {
    const { caller } = await newBrain(db);
    const why = new Error('The disk of the log is full.');
    const wrapped: Db = { ...db, inBrain: (id, run) => db.inBrain(id, (sql) => run({ brainId: id, query: (text, params) => (/insert into passages/.test(text) ? Promise.reject(why) : sql.query(text, params)) })) };
    await expect(new Brain(wrapped, none, caller).feed({ key: 'a', title: 'A', text: 'Kestrel supplies the cranes.' })).rejects.toBe(why);
    expect(await new Brain(db, none, caller).sources()).toEqual([]);
    await expect(new Brain(wrapped, none, caller).open('s_0000000000000000')).rejects.toMatchObject({ code: 'not_found' });
  });
  it('is used by the upkeep, which says when it cannot go on', async () => {
    const all: string[] = [];
    const { caller } = await newBrain(db, { organiser: new Scripted() });
    await new Brain(db, none, caller).feed({ key: 'a', title: 'A', text: 'Kestrel supplies the cranes.' });
    await db.admin.query("update sources set fed_at = now() - interval '1 hour'");
    const model = new Scripted();
    const models: Models = { ...none, organiser: model };
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const stop = startWorker(noting(all), models, () => { throw new Error('A log that is broken.'); });
    vi.advanceTimersByTime(30_000);
    vi.useRealTimers();
    await expect.poll(() => model.asked.length, { timeout: 10_000 }).toBeGreaterThan(0);
    await stop();
    expect(all.length).toBeGreaterThan(0);
    expect(unheard).toEqual([]);
  });
});

describe('models that a program changes later', () => {
  const embedder = (name: string): Embedder => ({ name, embed: (texts) => Promise.resolve(texts.map(() => Array.from({ length: 1024 }, () => 0.1))) });
  it('are used by a brain that is there already, and so is a limit', async () => {
    const { caller } = await newBrain(db, { organiser: new Scripted() });
    const models: Models = { ...none };
    const brain = new Brain(db, models, caller);
    await brain.feed({ key: 'a', title: 'A', text: 'Kestrel supplies the cranes.' });
    expect((await brain.tend()).organised).toBeNull();
    const model = new Scripted();
    models.organiser = model;
    models.monthlyTokenLimit = 0;
    await expect(brain.tend()).rejects.toThrow();
    expect(model.asked).toEqual([]);
    models.monthlyTokenLimit = null;
    models.embedder = embedder('late');
    await db.admin.query('update brains set retry_at = null');
    expect(await brain.tend()).toMatchObject({ organised: { sources: 1 }, embedded: 1 });
    expect(model.asked.length).toBeGreaterThan(0);
    expect((await brain.overview()).model).toMatchObject({ organiser: 'scripted', embedder: 'late' });
  });
  it('are used with what a program has put into one of ours', async () => {
    const { caller } = await newBrain(db);
    const embedder = embedderFrom('openai/some', { OPENAI_API_KEY: 'none', OPENAI_BASE_URL: 'http://127.0.0.1:9' })!;
    const asked: string[] = [];
    embedder.embed = (texts) => { asked.push(...texts); return Promise.resolve(texts.map(() => Array.from({ length: 1024 }, () => 0.1))); };
    await new Brain(db, { ...none, embedder }, caller).search({ query: 'cranes' });
    expect(asked).toEqual(['cranes']);
  });
  it('are used by an app that is there already, which also takes a path', async () => {
    const { people, join } = crew();
    const mei = join('Mei');
    const models: Models = { ...none };
    const all: string[] = [];
    const app = await createApp({ db: noting(all), models, people, origin: ORIGIN, webDir: 'web' });
    expect((await app.request('/healthz')).status).toBe(200);
    expect((await app.request(new URL('/healthz', ORIGIN))).status).toBe(200);
    const headers = { cookie: mei.cookie, origin: ORIGIN, 'content-type': 'application/json' };
    const made = await (await app.request('/v1/brains', { method: 'POST', headers, body: JSON.stringify({ name: 'Late' }) })).json() as { brain: { id: string } };
    const named = async () => (await (await app.request(`/v1/brains/${made.brain.id}/overview`, { headers })).json() as { model: { embedder: string | null } }).model.embedder;
    expect(await named()).toBeNull();
    models.embedder = embedder('late');
    expect(await named()).toBe('late');
    expect(all.length).toBeGreaterThan(0);
  });
});

describe('closing a `Db`', () => {
  it.each<[string, (own: Db) => Db]>([['as it was given', (own) => own], ['that a program has wrapped', (own) => ({ ...own, admin: { query: (text, params) => own.admin.query(text, params) } })]])('%s waits for what is under way, and takes nothing new', async (_, wrap) => {
    const own = wrap(await testDb());
    const { caller } = await newBrain(own);
    const brain = new Brain(own, none, caller);
    const feeds = ['a', 'b', 'c'].map((key) => brain.feed({ key, title: key, text: `Kestrel supplies the ${key}.` }));
    const later = own.adminTx(async (sql) => { await pause(300); return (await sql.query<{ n: number }>('select 1 as n')).rows; });
    const closed = own.close();
    await expect(brain.sources()).rejects.toThrow('This is closed already.');
    expect((await Promise.all(feeds)).map((fed) => fed.status)).toEqual(['added', 'added', 'added']);
    expect(await later).toEqual([{ n: 1 }]);
    await closed;
  });
  it('has saved it all, for whoever opens the folder next', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'brain-closing-'));
    const own = await openDb(folder, { snapshot: new Blob([new Uint8Array(await readFile(inject('snapshot')))]) });
    const { caller } = await newBrain(own);
    const feeds = ['a', 'b', 'c'].map((key) => new Brain(own, none, caller).feed({ key, title: key, text: `Kestrel supplies the ${key}.` }));
    await own.close();
    await Promise.all(feeds);
    const again = await openDb(folder);
    expect(await new Brain(again, none, caller).sources()).toHaveLength(3);
    await again.close();
    await rm(folder, { recursive: true });
  }, 30_000);
  it('is not needed for a program to end, with three feeds under way', async () => {
    const program = `
      const { readFile } = await import('node:fs/promises');
      const { Brain, createBrain, openDb } = await import(${JSON.stringify(new URL('../src/index.ts', import.meta.url).href)});
      const db = await openDb('memory:', { snapshot: new Blob([new Uint8Array(await readFile(${JSON.stringify(inject('snapshot'))}))]) });
      const mei = { id: 'usr_mei', name: 'Mei', email: 'mei@acme.example', confirmed: true };
      const caller = await createBrain(db, { person: mei, organizations: [], principals: ['person:usr_mei'] }, { name: 'Short' });
      const brain = new Brain(db, { organiser: null, embedder: null }, caller);
      for (const key of ['a', 'b', 'c']) brain.feed({ key, title: key, text: 'Kestrel supplies ' + key }).then((fed) => { console.log(fed.status); });`;
    const { stdout } = await promisify(execFile)(process.execPath, ['--import', 'tsx', '--input-type=module', '--eval', program]);
    expect(stdout.trim().split('\n')).toEqual(['added', 'added', 'added']);
  }, 30_000);
  it('does not wait for ever for a transaction that never ends', async () => {
    const own = await testDb();
    let hasBegun = false;
    const hangs = own.adminTx(() => { hasBegun = true; return new Promise<never>(() => {}); });
    hangs.catch(() => {});
    await expect.poll(() => hasBegun).toBe(true);
    await own.close();
  }, 30_000);
  it('ends the upkeep, and does not wait for a model that never answers', async () => {
    const own = await testDb();
    const { caller } = await newBrain(own, { organiser: new Scripted() });
    await new Brain(own, none, caller).feed({ key: 'a', title: 'A', text: 'Kestrel supplies the cranes.' });
    await own.admin.query("update sources set fed_at = now() - interval '1 hour'");
    const log: string[] = [];
    let asked = 0;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    startWorker(own, { ...none, organiser: { name: 'silent', complete: () => { asked++; return new Promise(() => {}); } } }, (line) => log.push(line));
    vi.advanceTimersByTime(30_000);
    vi.useRealTimers();
    await expect.poll(() => asked, { timeout: 10_000 }).toBeGreaterThan(0);
    const began = Date.now();
    await own.close();
    expect(Date.now() - began).toBeLessThan(5000);
    expect(log).toEqual([]);
  });
});
