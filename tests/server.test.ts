import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addMember, createBrain } from '../src/core/accounts.js';
import type { Db } from '../src/core/db.js';
import { createApp } from '../src/server/http.js';
import { due } from '../src/server/worker.js';
import { answer, newBrain, Scripted, testDb } from './helpers.js';

const ORIGIN = 'http://brain.test';
let db: Db;
let app: Awaited<ReturnType<typeof createApp>>;
const model = new Scripted();
const keys = { owner: '', editor: '', reader: '', stranger: '' };

beforeAll(async () => {
  db = await testDb();
  const webDir = await mkdtemp(join(tmpdir(), 'brain-web-'));
  await writeFile(join(webDir, 'index.html'), '<h1>hello</h1>');
  const made = await createBrain(db, { slug: 'emerging', name: 'Emerging tech', domains: ['acme.example'] }, 'Mei');
  keys.owner = made.key;
  keys.editor = (await addMember(db, made.brain.id, 'Arjun', 'editor')).key;
  keys.reader = (await addMember(db, made.brain.id, 'Sofia', 'reader')).key;
  keys.stranger = (await createBrain(db, { slug: 'other', name: 'Other' }, 'Zed')).key;
  app = await createApp({ db, models: { organiser: model, embedder: null }, origin: ORIGIN, webDir });
});
afterAll(() => db.close());

const send = (method: string, path: string, key?: string, body?: unknown, headers: Record<string, string> = {}) =>
  app.request(`${ORIGIN}${path}`, { method, headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), ...headers }, ...(body !== undefined ? { body: body instanceof Uint8Array ? new Uint8Array(body) : JSON.stringify(body) } : {}) });

async function agent(key: string) {
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${ORIGIN}/mcp`), { requestInit: { headers: { authorization: `Bearer ${key}` } }, fetch: async (url, init) => app.request(url, init) }));
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await client.callTool({ name, arguments: args });
    return { text: (r.content as { text: string }[]).map((c) => c.text).join('\n'), failed: !!r.isError };
  };
  return { client, call };
}

describe('an agent', () => {
  it('feeds, then finds what it fed, with the source', async () => {
    const { call } = await agent(keys.editor);
    const items = [
      { key: 'mail:<1@acme>', kind: 'email', title: 'Kestrel intro', author: 'Mei <mei@acme.example>', at: '2026-01-05T09:00:00Z', text: 'Kestrel Robotics makes inspection drones. Priya Nair is our contact.' },
      { key: 'mail:<2@acme>', kind: 'email', title: 'Bad date', at: '2026-01-05', url: 'not a url', text: 'x' }];
    const fed = (await call('feed', { items })).text;
    expect(fed).toMatch(/Kestrel intro: added \(s_/);
    expect(fed).toMatch(/Bad date: not taken \(url/);
    expect((await call('feed', { items: items.slice(0, 1) })).text).toMatch(/unchanged/);
    model.say(answer([{ ref: 'E1', name: 'Kestrel Robotics' }], [{ ref: 'C1', subject: 'E1', relation: 'makes', text: 'Kestrel Robotics makes inspection drones.', quote: 'makes inspection drones' }]));
    expect((await send('POST', '/v1/tend', keys.editor)).status).toBe(200);
    const found = (await call('search', { query: 'inspection drones' })).text;
    expect(found).toMatch(/Kestrel Robotics makes inspection drones\. .*Kestrel intro, 5 Jan 2026, s_/);
    expect((await call('open', { id: 'Kestrel Robotics' })).text).toContain('## Products');
  });
  it('can read every part of a source too long to show at once', async () => {
    const { call } = await agent(keys.editor);
    const long = Array.from({ length: 3000 }, (_, i) => (i === 2500 ? 'The mooring password is on the zebra card.' : `Line ${i} says nothing of note here at all.`)).join('\n\n');
    await call('feed', { items: [{ key: 'doc:long', kind: 'document', title: 'Harbour manual', text: long }] });
    const at = /s_[a-z0-9]+#\d+/i.exec((await call('search', { query: 'mooring zebra card' })).text)![0];
    const part = (await call('open', { id: at })).text;
    expect(part).toContain('zebra card');
    expect(part.length).toBeLessThan(61_000);
    // Following the pointers from the start reaches every line.
    const seen = new Set<string>();
    for (let next: string | undefined = `${at.split('#')[0]}#0`; next;) {
      const page: string = (await call('open', { id: next })).text;
      for (const [line] of page.matchAll(/Line \d+ says/g)) seen.add(line);
      next = /The next part: (\S+?)\.?$/m.exec(page)?.[1];
    }
    expect(seen.size).toBe(2999);
    expect((await call('open', { id: at.split('#')[0]! })).text).toMatch(/#n for what is around passage n, from 0 to \d+/);
  });
  it('is told what to feed by its own person only', async () => {
    await send('POST', '/v1/rules', keys.owner, { name: 'Owner rule', instructions: 'Everything from Mei' });
    const { id } = await (await send('POST', '/v1/rules', keys.editor, { name: 'Vendors', instructions: 'Mail about vendors' })).json() as { id: string };
    const { call } = await agent(keys.editor);
    const plan = (await call('feeding_plan')).text;
    expect(plan).toContain('Mail about vendors');
    expect(plan).not.toContain('Everything from Mei');
    expect((await call('feeding_plan', { check: ['mail:<1@acme>', 'mail:<9@acme>'] })).text).toBe('Not here yet:\nmail:<9@acme>');
    await call('feeding_plan', { done: id });
    expect((await call('feeding_plan')).text).toMatch(/last finished \d{4}-/);
  });
  it('that may only read is offered only reading, and cannot approve anything whoever it is', async () => {
    const names = async (key: string) => (await (await agent(key)).client.listTools()).tools.map((t) => t.name).sort();
    expect(await names(keys.reader)).toEqual(['open', 'related', 'search']);
    expect(await names(keys.owner)).toEqual(['correct', 'feed', 'feeding_plan', 'open', 'related', 'search']);
  });
  it('from another brain sees nothing of this one', async () => {
    const { call } = await agent(keys.stranger);
    expect((await call('search', { query: 'Kestrel drones' })).text).toMatch(/has nothing on this/);
    expect(await call('open', { id: 'Kestrel Robotics' })).toMatchObject({ failed: true });
  });
  it('needs a key, and a page on another site cannot borrow one', async () => {
    const res = await send('POST', '/mcp', undefined, {});
    expect([res.status, res.headers.get('www-authenticate')]).toEqual([401, 'Bearer']);
    expect((await send('POST', '/mcp', keys.owner, {}, { origin: 'https://evil.example' })).status).toBe(403);
  });
  it('corrects a claim, and the old one is kept as history', async () => {
    const { call } = await agent(keys.owner);
    const claim = /c_[0-9a-f]+/.exec((await call('search', { query: 'inspection drones' })).text)![0];
    expect((await call('correct', { claim, text: 'Kestrel Robotics makes harbour drones.', why: 'They told me' })).text).toMatch(/Corrected/);
    expect((await call('search', { query: 'Kestrel drones', history: true })).text).toMatch(/inspection drones\..*NO LONGER TRUE/);
    expect(await call('correct', { claim, text: 'Again' })).toMatchObject({ failed: true });
  });
});

describe('the dashboard', () => {
  it('signs in with a cookie scripts cannot read, and other sites cannot use', async () => {
    expect((await send('POST', '/v1/login', undefined, { key: keys.owner })).status).toBe(403);
    const res = await send('POST', '/v1/login', undefined, { key: keys.owner }, { origin: ORIGIN });
    const cookie = res.headers.get('set-cookie')!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    const as = { cookie: cookie.split(';')[0]! };
    expect((await send('GET', '/v1/overview', undefined, undefined, as)).status).toBe(200);
    expect((await send('POST', '/v1/terms', undefined, { of: 'entity', name: 'vessel', about: 'A ship' }, as)).status).toBe(403);
    expect((await send('POST', '/v1/terms', undefined, { of: 'entity', name: 'vessel', about: 'A ship' }, { ...as, origin: ORIGIN })).status).toBe(200);
    expect((await send('POST', '/mcp', undefined, {}, { ...as, origin: ORIGIN })).status).toBe(401);
  });
  it('serves only its own files', async () => {
    expect(await (await send('GET', '/')).text()).toContain('hello');
    expect((await send('GET', '/')).headers.get('content-security-policy')).toContain("default-src 'self'");
    for (const path of ['/../package.json', '/%2e%2e/package.json', '/nothing.js']) expect((await send('GET', path)).status).toBe(404);
  });
});

describe('people', () => {
  it('can do what their role allows', async () => {
    const tries = [['POST', '/v1/feed', { key: 'k', title: 't', text: 'x' }], ['POST', '/v1/members', { name: 'Eve', role: 'owner' }], ['POST', '/v1/review', { id: 'm_1', approve: true }], ['POST', '/v1/tend', {}]] as const;
    for (const [m, p, b] of tries) expect((await send(m, p, keys.reader, b)).status).toBe(403);
    expect((await send('POST', '/v1/members', keys.editor, { name: 'Eve', role: 'owner' })).status).toBe(403);
    expect((await send('GET', '/v1/overview')).status).toBe(401);
  });
  it('see what waits for a decision only if they can decide', async () => {
    expect((await send('GET', '/v1/review', keys.owner)).status).toBe(200);
    for (const key of [keys.editor, keys.reader]) expect((await send('GET', '/v1/review', key)).status).toBe(403);
  });
  it('lose access the moment they are removed', async () => {
    const { key, member } = await (await send('POST', '/v1/members', keys.owner, { name: 'Temp', role: 'reader' })).json() as { key: string; member: { id: string } };
    expect((await send('GET', '/v1/overview', key)).status).toBe(200);
    await send('DELETE', `/v1/members/${member.id}`, keys.owner);
    expect((await send('GET', '/v1/overview', key)).status).toBe(401);
  });
  it('upload files as they are', async () => {
    const eml = new TextEncoder().encode('From: Pat <pat@kestrel.example>\r\nTo: mei@acme.example\r\nSubject: Quote\r\nMessage-ID: <q1@kestrel>\r\nDate: Tue, 06 Jan 2026 10:00:00 +0000\r\n\r\nThe price is S$9,000.\r\n');
    const r = await (await send('POST', '/v1/files?name=q.eml', keys.editor, eml)).json() as { id: string; title: string; status: string };
    expect(r).toMatchObject({ title: 'Quote', status: 'added' });
    expect(await (await send('GET', `/v1/open/${r.id}`, keys.reader)).json()).toMatchObject({ source: { trust: 'external', key: 'mail:q1@kestrel' } });
    // The same email, brought by an agent that writes the id with its brackets.
    expect((await (await agent(keys.editor)).call('feeding_plan', { check: ['mail:<q1@kestrel>'] })).text).toMatch(/already here/);
    // Whichever way it came first, and whatever the case of its id.
    const mixed = new TextEncoder().encode('From: Pat <pat@kestrel.example>\r\nSubject: Terms\r\nMessage-ID: <CAFx9Q@Kestrel>\r\n\r\nThirty days.\r\n');
    await send('POST', '/v1/files?name=t.eml', keys.editor, mixed);
    expect((await (await agent(keys.editor)).call('feeding_plan', { check: ['mail:<CAFx9Q@Kestrel>'] })).text).toMatch(/already here/);
    expect((await send('POST', '/v1/files?name=x.exe', keys.editor, eml)).status).toBe(400);
  });
});

it('waits for a pause in feeding before organising, but not for ever', async () => {
  await db.admin.query(`update sources set organised_at = null, fed_at = now()`);
  expect(await due(db)).toEqual([]);
  await db.admin.query(`update sources set fed_at = now() - interval '1 minute'`);
  expect((await due(db)).map((b) => b.slug)).toEqual(['emerging']);
  await db.admin.query(`update sources set fed_at = now()`);
  await db.admin.query(`update sources set fed_at = now() - interval '11 minutes' where title = 'Quote'`);
  expect((await due(db)).map((b) => b.slug)).toEqual(['emerging']);
});
it('tends a brain when the last day of a claim has come, though nothing new was fed', async () => {
  await db.admin.query(`update sources set organised_at = now()`);
  expect(await due(db)).toEqual([]);
  const { brain, caller } = await newBrain(db);
  await db.inBrain(caller.brain.id, async (sql) => {
    await sql.query(`insert into entities (brain_id, id, type, name) values ($1, 'e_1', 'project', 'Lantern')`, [caller.brain.id]);
    await sql.query(`insert into claims (brain_id, id, subject, relation, text, trust, length, terms, valid_until) values ($1, 'c_1', 'e_1', 'has_role', 'Arjun leads Lantern.', 2, 3, '', now() - interval '1 hour')`, [caller.brain.id]);
  });
  expect((await due(db)).map((b) => b.slug)).toEqual([caller.brain.slug]);
  await brain.tend();
  expect(await due(db)).toEqual([]);
});
