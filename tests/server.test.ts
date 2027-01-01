import { AccessError, type People } from '@agent-access/client';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/index.js';
import { due } from './inside.js';
import { answer, newBrain, ORIGIN, Scripted } from './helpers.js';
import { office } from './office.js';

const { db, model, people, acme, joins, mei, arjun, sofia, zed, keys, emerging, send, as, by, at, made, shares, names, agent, log } = await office();
afterAll(() => db.close());

it('gives the map to whoever may read the brain, and refuses what makes no sense', async () => {
  const graph = await send('GET', at('/graph?sources=2&crowded=true'), as(sofia));
  expect(graph.status).toBe(200);
  expect(await graph.json()).toMatchObject({ sources: 2, crowded: [], nodes: [], links: [] });
  expect((await send('GET', at('/graph?sources=0'), as(sofia))).status).toBe(400);
  expect((await send('GET', at('/graph'), as(zed))).status).toBeGreaterThanOrEqual(403);
});

it('accepts typed metadata on a file upload and rejects a malformed header', async () => {
  const upload = (raw: string) => send('POST', at('/files?name=fund.tsv'), { ...as(mei), 'X-Brain-Metadata': raw },
    Buffer.from('Series\tAmount\nSage\t450'));
  expect((await upload('{')).status).toBe(400);
  expect((await upload('{"status":"fiction"}')).status).toBe(400);
  const file = await (await upload('{"series":"sage","quarter":3}')).json() as { id: string };
  const listed = await send('POST', at('/every'), as(mei), { metadata: { quarter: 3 }, metadataOnly: true });
  expect(await listed.json()).toMatchObject({ total: 1, sources: [{ sourceId: file.id, metadata: { series: 'sage' } }] });
});

it('says nothing of a rule of the database that is broken, and writes it down without what was sent', async () => {
  const id = await made(mei, { name: 'Broken' });
  await db.admin.query(`alter table sources add constraint picky check (title <> 'forbidden title')`);
  try {
    log.length = 0;
    const res = await send('POST', `/v1/brains/${id}/feed`, as(mei), { key: 'k', title: 'forbidden title', text: 'a secret text' });
    expect([res.status, await res.json()]).toEqual([500, { error: { code: 'internal', message: 'Something went wrong on the server.' } }]);
    const told = await (await agent(keys.owner, `/mcp/${id}`)).call('feed', { items: [{ key: 'k', kind: 'note', title: 'forbidden title', text: 'a secret text' }] });
    expect(told.text).toBe('Something went wrong on the server.');
    expect(log.filter((line) => line.includes('picky'))).toHaveLength(2);
    expect(log.join('\n')).not.toMatch(/secret text|forbidden title/);
  } finally {
    await db.admin.query('alter table sources drop constraint picky');
  }
});

it('answers only the addresses that it has, however else they are spelled', async () => {
  const [mine, agents] = [as(mei), by(keys.owner)];
  expect((await send('GET', '/v1/brains', mine)).status).toBe(200);
  for (const path of ['/V1/brains', '/v1/Brains', '/v1//brains', '//v1/brains', '/%761/brains', '/v1%2fbrains', '/v1/brains/', `/V1/brains/${emerging}/overview`, `/v1/brains//${emerging}/overview`, `/v1/brains/${emerging}/Overview`, `/v1/brains/${emerging}/%2e%2e/overview`, `/v1/brains/${emerging}/%6fverview`]) {
    for (const who of [{}, mine]) {
      const { status, headers } = await send('GET', path, who);
      // The last ones are below /v1, where whoever is not signed in hears that first.
      expect([404, 401], `${path} gave ${status}`).toContain(status);
      expect(headers.get('content-type')).not.toContain('html');
    }
    expect((await send('GET', path, mine)).status, path).toBe(404);
  }
  for (const path of ['/MCP', '//mcp', '/mcp/', '/%6dcp', `/MCP/${emerging}`, `/mcp//${emerging}`, `/mcp/${emerging}/`, `/%6Dcp/${emerging}`, `/mcp/${emerging}%2f..`]) for (const who of [{}, agents]) {
    const { status } = await send('POST', path, who, { jsonrpc: '2.0', id: 1, method: 'tools/list' });
    expect([404, 401], `${path} gave ${status}`).toContain(status);
  }
  // An id is a value, and may be encoded.
  const encoded = `%${emerging.charCodeAt(0).toString(16)}${emerging.slice(1)}`;
  expect((await send('GET', `/v1/brains/${encoded}/overview`, mine)).status).toBe(200);
});

describe('the dashboard', () => {
  it('cannot be used by other sites', async () => {
    const vessel = { of: 'entity', name: 'vessel', about: 'A ship' };
    expect((await send('GET', at('/overview'), { cookie: mei.cookie })).status).toBe(200);
    expect((await send('POST', at('/terms'), { cookie: mei.cookie }, vessel)).status).toBe(403);
    expect((await send('POST', at('/terms'), { ...as(mei), origin: 'https://evil.example' }, vessel)).status).toBe(403);
    expect((await send('POST', at('/terms'), as(mei), vessel)).status).toBe(200);
  });
  it('signs out', async () => {
    const cookie = people.signIn(mei.id);
    const out = await send('POST', '/access/signout', as({ cookie }));
    // Without the page's address the client cannot tell its own forms from those of others.
    expect([out.status, out.headers.get('referrer-policy')]).toEqual([303, 'same-origin']);
    expect((await send('GET', '/v1/brains', { cookie })).status).toBe(401);
  });
  it('serves only its own files', async () => {
    expect(await (await send('GET', '/')).text()).toContain('hello');
    expect((await send('GET', '/')).headers.get('content-security-policy')).toContain("default-src 'self'");
    for (const path of ['/../package.json', '/%2e%2e/package.json', '/nothing.js']) expect((await send('GET', path)).status).toBe(404);
    expect(await (await send('GET', '/access-client/share-element.js')).text()).toContain('agent-share');
    expect((await send('GET', '/access-client/share-words.js')).status).toBe(200);
  });
});

describe('people', () => {
  it('make a brain, see it in their list, and nobody else does until it is shared', async () => {
    const [ana, ben, cas] = [joins('Ana'), joins('Ben'), joins('Cas')];
    const id = await made(ana, { name: 'Vendors' });
    const opens = async (who: { cookie: string }) => (await send('GET', `/v1/brains/${id}/overview`, as(who))).status;
    expect(await names(as(ana))).toEqual(['Vendors']);
    // The same answer as for a brain that does not exist.
    const [hidden, none] = [await send('GET', `/v1/brains/${id}/overview`, as(ben)), await send('GET', '/v1/brains/nothing/overview', as(ben))];
    expect([hidden.status, await hidden.text()]).toEqual([404, await none.text()]);

    const dialog = await (await send('GET', `/v1/brains/${id}/sharing`, as(ana))).json() as { roles: string[]; rules: { sharePublicly: boolean }; warning: string };
    expect(dialog).toMatchObject({ roles: ['viewer', 'editor', 'owner'], rules: { sharePublicly: false }, warning: expect.stringContaining('everything in this brain') as string });
    expect((await shares(ana, id, ben.in(acme), 'viewer')).status).toBe(200);
    expect(await names(as(ben))).toEqual(['Vendors']);
    expect(await opens(cas)).toBe(404);
    expect((await shares(ben, id, cas.in(acme), 'viewer')).status).toBe(403);
    await shares(ana, id, ben.in(acme), null);
    expect(await opens(ben)).toBe(404);

    const group = people.group('Buyers', acme, cas.id);
    await shares(ana, id, group, 'editor');
    expect([await opens(cas), await opens(ben)]).toEqual([200, 404]);
    expect((await send('POST', `/v1/brains/${id}/feed`, as(cas), { key: 'k', title: 't', text: 'From Cas.' })).status).toBe(200);
    await shares(ana, id, `organization:${acme}`, 'viewer');
    expect(await opens(ben)).toBe(200);
    expect((await send('POST', `/v1/brains/${id}/feed`, as(ben), { key: 'k', title: 't', text: 'x' })).status).toBe(403);
    // Whoever is in it in several ways has the most that any of them gives.
    expect(((await (await send('GET', '/v1/brains', as(cas))).json()) as { brains: { id: string; role: string }[] }).brains.find((b) => b.id === id)!.role).toBe('editor');
    expect((await shares(ana, id, 'everyone', 'viewer')).status).toBe(403);
    people.leave(cas.id, acme);
    expect(await opens(cas)).toBe(404);
    await send('DELETE', `/v1/brains/${id}`, as(ana));
  });
  it('from outside open the one brain they were invited to, and nothing else', async () => {
    const guest = people.person('Guest');
    const id = await made(mei, { name: 'With guest' });
    const { share } = await (await send('POST', `/v1/brains/${id}/sharing`, as(mei), { email: 'guest@example.com', role: 'viewer' })).json() as { share: { principal: `invite:${string}` } };
    expect(await names(as(guest))).toEqual([]);
    people.accept(share.principal, guest.id);
    expect(await names(as(guest))).toEqual(['With guest']);
    expect((await (await send('GET', `/v1/brains/${id}/sharing`, as(guest))).json())).toMatchObject({ roles: [], shares: [] });
  });
  it('cannot share what belongs to one person alone, or leave a brain without an owner', async () => {
    const alone = people.person('Alone');
    expect((await shares(alone, await made(alone, { name: 'Mine' }), mei.in(acme), 'viewer')).status).toBe(403);
    expect((await shares(mei, emerging, mei.in(acme), null)).status).toBe(409);
    // Two owners who remove each other at the same moment.
    const [ida, jon] = [joins('Ida'), joins('Jon')];
    const id = await made(ida, { name: 'Two owners' });
    await shares(ida, id, jon.in(acme), 'owner');
    const both = await Promise.all([shares(ida, id, jon.in(acme), null), shares(jon, id, ida.in(acme), null)]);
    // The other is refused as the last owner, or is out already. Who asks last decides which.
    expect(both.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, expect.toBeOneOf([404, 409]) as unknown]);
    expect((await db.admin.query(`select 1 from shares where brain_id = $1 and role = 'owner'`, [id])).rows).toHaveLength(1);
  });
  it('can do what their role allows', async () => {
    const tries = [['POST', '/feed', { key: 'k', title: 't', text: 'x' }], ['POST', '/tend', {}], ['GET', '/review'], ['POST', '/review', { id: 'm_1', approve: true }], ['DELETE', '']] as const;
    for (const [m, p, b] of tries) expect((await send(m, at(p), as(sofia), b)).status).toBe(403);
    for (const [m, p, b] of tries.slice(2)) expect((await send(m, at(p), as(arjun), b)).status).toBe(403);
    expect((await send('GET', at('/review'), as(mei))).status).toBe(200);
    expect((await send('GET', at('/overview'))).status).toBe(401);
  });
  it('and their connected agents are out the moment they are removed', async () => {
    const temp = joins('Temp');
    await shares(mei, emerging, temp.in(acme), 'viewer');
    const token = people.allow(temp.id);
    const { call } = await agent(token);
    expect((await call('search', { query: 'drones' })).failed).toBe(false);
    await shares(mei, emerging, temp.in(acme), null);
    expect(await call('search', { query: 'drones' })).toMatchObject({ failed: true });
    expect((await send('GET', at('/overview'), as(temp))).status).toBe(404);
    // No line stays open that would have to be closed.
    expect((await send('GET', '/mcp', { ...by(token), accept: 'text/event-stream' })).status).toBe(405);
    people.disallow(token);
    await expect(call('search', { query: 'drones' })).rejects.toThrow();
  });
  it('are named beside what they brought, also after they left', async () => {
    const lee = joins('Lee');
    await shares(mei, emerging, lee.in(acme), 'editor');
    const { id } = await (await send('POST', at('/feed'), as(lee), { key: 'lee:1', title: 'Lee was here', text: 'The gate code changed.' })).json() as { id: string };
    people.remove(lee.id);
    expect(await (await send('GET', at(`/open/${id}`), as(sofia))).json()).toMatchObject({ source: { fedBy: lee.id, fedByName: 'Lee' } });
  });
  it('applies the same scope and input contract to HTTP batch reads', async () => {
    const { id } = await (await send('POST', at('/feed'), as(mei), { key: 'http-batch', title: 'Permit', text: 'Signed.' })).json() as { id: string };
    const read = (key: string, ids: string[]) => send('POST', at('/open'), by(key), { ids });
    const result = await read(keys.viewer, [id]);
    expect(result.status).toBe(200);
    expect(await result.json()).toMatchObject({ kind: 'batch', items: [{ id, status: 'read' }] });
    expect((await read(keys.viewer, [id, id])).status).toBe(400);
    expect([403, 404]).toContain((await read(keys.stranger, [id])).status);
  });
  it('delete a brain with everything in it', async () => {
    const id = await made(mei, { name: 'Old' });
    model.say(answer([{ ref: 'E1', name: 'Kestrel' }], [{ ref: 'C1', subject: 'E1', text: 'Kestrel is old.', quote: 'Kestrel is old' }]));
    await send('POST', `/v1/brains/${id}/feed`, as(mei), { key: 'k', title: 't', text: 'Kestrel is old news.' });
    await send('POST', `/v1/brains/${id}/tend`, as(mei));
    expect((await send('DELETE', `/v1/brains/${id}`, as(mei))).status).toBe(200);
    expect((await send('GET', `/v1/brains/${id}/overview`, as(mei))).status).toBe(404);
    for (const table of ['shares', 'sources', 'claims', 'people']) expect((await db.admin.query(`select 1 from ${table} where brain_id = $1`, [id])).count).toBe(0);
  });
  it('look through what is there, set rules for what they bring, and remove it with what is linked', async () => {
    const id = await made(mei, { name: 'Looked after', domains: ['acme.example'] });
    await shares(mei, id, arjun.in(acme), 'editor');
    await shares(mei, id, sofia.in(acme), 'viewer');
    const here = (path: string) => `/v1/brains/${id}${path}`;
    const get = async <T>(who: { cookie: string }, path: string) => await (await send('GET', here(path), as(who))).json() as T;
    const eml = (n: number, more = '') => new TextEncoder().encode(`From: Pat <pat@kestrel.example>\r\nSubject: Part ${n}\r\nMessage-ID: <p${n}@kestrel>\r\n${more}\r\nPart ${n} is here.\r\n`);
    const first = await (await send('POST', here('/files?name=1.eml'), as(arjun), eml(1))).json() as { id: string };
    await send('POST', here('/files?name=2.eml'), as(arjun), eml(2, 'In-Reply-To: <p1@kestrel>\r\nReferences: <p1@kestrel>\r\n'));
    interface Seen { total: number; sources: { title: string; fedByName: string }[]; leftOut: { key: string; reason: string }[] }
    expect(await get<Seen>(mei, '/look?show=emails&words=part')).toMatchObject({ total: 2, sources: [{ fedByName: 'Arjun' }, {}] });
    expect((await get<Seen>(mei, '/look?mine=true')).total).toBe(0);

    expect((await send('PUT', here('/policies/brain'), as(arjun), { filters: [] })).status).toBe(403);
    expect((await send('PUT', here('/policies/mine'), as(sofia), { filters: [] })).status).toBe(403);
    expect((await send('PUT', here('/policies/mine'), as(arjun), { filters: [{ do: 'leave_out', from: ['kestrel.example'] }] })).status).toBe(200);
    expect(await (await send('POST', here('/files?name=3.eml'), as(arjun), eml(3))).json()).toMatchObject({ status: 'left_out', id: null });
    const [out] = (await get<Seen>(arjun, '/look?show=left_out')).leftOut;
    expect((await get<Seen>(sofia, '/look?show=left_out')).leftOut).toEqual([]);
    await send('POST', here('/allow'), as(arjun), { key: out!.key });
    expect(await (await send('POST', here('/files?name=3.eml'), as(arjun), eml(3))).json()).toMatchObject({ status: 'added' });

    expect((await get<{ around: unknown[] }>(arjun, `/sources/${first.id}/linked`)).around).toHaveLength(1);
    expect((await send('DELETE', here(`/sources/${first.id}`), as(sofia))).status).toBe(403);
    expect((await send('DELETE', here(`/sources/${first.id}`), as(arjun))).status).toBe(200);
    expect((await get<Seen>(mei, '/look')).sources.map((x) => x.title)).toEqual(['Part 3']);
    await send('DELETE', here(''), as(mei));
  });
  it('upload files as they are', async () => {
    const eml = new TextEncoder().encode('From: Pat <pat@kestrel.example>\r\nTo: mei@acme.example\r\nSubject: Quote\r\nMessage-ID: <q1@kestrel>\r\nDate: Tue, 06 Jan 2026 10:00:00 +0000\r\n\r\nThe price is S$9,000.\r\n');
    const r = await (await send('POST', at('/files?name=q.eml'), as(arjun), eml)).json() as { id: string; title: string; status: string };
    expect(r).toMatchObject({ title: 'Quote', status: 'added' });
    expect(await (await send('GET', at(`/open/${r.id}`), as(sofia))).json()).toMatchObject({ source: { trust: 'external', key: 'mail:q1@kestrel' } });
    // The same email, brought by an agent that writes the id with its brackets.
    expect((await (await agent(keys.editor)).call('feeding_plan', { check: ['mail:<q1@kestrel>'] })).text).toMatch(/already here/);
    // Whichever way it came first, and whatever the case of its id.
    const mixed = new TextEncoder().encode('From: Pat <pat@kestrel.example>\r\nSubject: Terms\r\nMessage-ID: <CAFx9Q@Kestrel>\r\n\r\nThirty days.\r\n');
    await send('POST', at('/files?name=t.eml'), as(arjun), mixed);
    expect((await (await agent(keys.editor)).call('feeding_plan', { check: ['mail:<CAFx9Q@Kestrel>'] })).text).toMatch(/already here/);
    // Named wrongly, and read for what it is.
    expect(await (await send('POST', at('/files?name=x.exe'), as(arjun), eml)).json()).toMatchObject({ title: 'Quote', status: 'unchanged' });
  });
});

it('waits for a pause in feeding before organising, but not for ever', async () => {
  await db.admin.query(`update sources set organised_at = null, fed_at = now()`);
  expect(await due(db)).toEqual([]);
  await db.admin.query(`update sources set fed_at = now() - interval '1 minute'`);
  expect((await due(db)).map((b) => b.id)).toContain(emerging);
  await db.admin.query(`update sources set fed_at = now()`);
  await db.admin.query(`update sources set fed_at = now() - interval '11 minutes' where title = 'Quote'`);
  expect((await due(db)).map((b) => b.id)).toEqual([emerging]);
});
it('tends a brain when the last day of a claim has come, though nothing new was fed', async () => {
  await db.admin.query(`update sources set organised_at = now()`);
  expect(await due(db)).toEqual([]);
  const { brain, caller } = await newBrain(db);
  await db.inBrain(caller.brain.id, async (sql) => {
    await sql.query(`insert into entities (brain_id, id, type, name) values ($1, 'e_1', 'project', 'Lantern')`, [caller.brain.id]);
    await sql.query(`insert into claims (brain_id, id, subject, relation, text, trust, length, terms, valid_until) values ($1, 'c_1', 'e_1', 'has_role', 'Arjun leads Lantern.', 2, 3, '', now() - interval '1 hour')`, [caller.brain.id]);
  });
  expect((await due(db)).map((b) => b.id)).toEqual([caller.brain.id]);
  await brain.tend();
  expect(await due(db)).toEqual([]);
});

describe('credits', () => {
  const quote = { key: 'k', title: 'Crane', text: 'The crane is late.' };
  /** A bill that takes what it is told, until it is told not to. */
  async function shop(refuse?: AccessError) {
    const bill: { held: number[]; paid: number[]; by: (string | null)[] } = { held: [], paid: [], by: [] };
    const paying: People = { ...people, credits: {
      reserve: async (r) => { if (refuse) throw refuse; bill.held.push(r.credits); bill.by.push(r.person); return { id: 'r1', available: null }; },
      settle: async (r) => { bill.paid.push(r.credits); return { available: null }; },
    } };
    const shopApp = await createApp({ db, models: { organiser: new Scripted(), embedder: null }, people: paying, creditsPerMillionTokens: 1000, origin: ORIGIN, webDir: 'web' });
    const id = await made(mei, { name: 'Paid', facts: true });
    await send('POST', `/v1/brains/${id}/feed`, as(mei), quote);
    return { bill, id, tend: () => shopApp.request(`${ORIGIN}/v1/brains/${id}/tend`, { method: 'POST', headers: as(mei) }) };
  }
  it('are held before the model is asked, and settled with what it used', async () => {
    const { bill, tend } = await shop();
    expect((await tend()).status).toBe(200);
    expect(bill.held[0]).toBeGreaterThan(10);
    expect(bill).toMatchObject({ paid: [0.011], by: [mei.id] });
  });
  it('that are used up stop what was asked for, and do not hold up what the brain does by itself', async () => {
    const { id, tend } = await shop(new AccessError('no_credits', 'Your organization has 0 left.'));
    const res = await tend();
    expect([res.status, await res.json()]).toEqual([402, { error: { code: 'no_credits', message: 'Your organization has 0 left.' } }]);
    expect((await db.admin.query('select last_error, retry_at, lease_until from brains where id = $1', [id])).rows).toEqual([{ last_error: null, retry_at: null, lease_until: null }]);
  });
});

it('frees a brain that somebody was having read when the server stops, so that it goes on at once when it is back', async () => {
  const stop = new AbortController();
  const slow = new Scripted().say(() => { stop.abort(); return answer([], []); });
  const start = (signal?: AbortSignal) => createApp({ db, models: { organiser: slow, embedder: null }, people, origin: ORIGIN, webDir: 'web', signal });
  const id = await made(mei, { name: 'Stopping', facts: true });
  for (let i = 0; i < 6; i++) await send('POST', `/v1/brains/${id}/feed`, as(mei), { key: `${i}`, title: `${i}`, text: `Crane ${i} came. ${'It lifts boxes all day long. '.repeat(900)}` });
  const tend = async (signal?: AbortSignal) => { const r = await (await start(signal)).request(`${ORIGIN}/v1/brains/${id}/tend`, { method: 'POST', headers: as(mei) }); return { status: r.status, body: await r.json() as { organised?: { sources: number } } }; };
  expect((await tend(stop.signal)).status).toBe(409);
  const again = await tend();
  expect(again.status).toBe(200);
  expect(again.body.organised!.sources).toBeGreaterThan(0);
});
it('says what is wrong when a model counts half a token, and keeps the work', async () => {
  const halves = { name: 'halves', complete: async () => ({ json: answer([], []), inputTokens: 1.5, outputTokens: 1 }) };
  const app = await createApp({ db, models: { organiser: halves, embedder: null }, people, origin: ORIGIN, webDir: 'web' });
  const id = await made(mei, { name: 'Halves', facts: true });
  await send('POST', `/v1/brains/${id}/feed`, as(mei), { key: 'a', title: 'A', text: 'The crane is due in May.' });
  const res = await app.request(`${ORIGIN}/v1/brains/${id}/tend`, { method: 'POST', headers: as(mei) });
  expect(res.status).toBe(409);
  expect(JSON.stringify(await res.json())).toContain('Not finished: The model said that it took 1.5 and 1 tokens');
  expect((await db.admin.query('select count(*)::int as pending from sources where brain_id = $1 and organised_at is null', [id])).rows).toEqual([{ pending: 1 }]);
});
it('does not wait for a model when the server stops, and an answer that comes later changes nothing', async () => {
  const stop = new AbortController();
  let answers: (() => void) | undefined;
  const slow = { name: 'slow', complete: () => new Promise<{ json: unknown; inputTokens: number; outputTokens: number }>((done) => { answers = () => { done({ json: answer([], []), inputTokens: 5, outputTokens: 5 }); }; }) };
  const id = await made(mei, { name: 'Slow', facts: true });
  await send('POST', `/v1/brains/${id}/feed`, as(mei), { key: 'a', title: 'A', text: 'The crane is due in May.' });
  const app = await createApp({ db, models: { organiser: slow, embedder: null }, people, origin: ORIGIN, webDir: 'web', signal: stop.signal });
  const reading = app.request(`${ORIGIN}/v1/brains/${id}/tend`, { method: 'POST', headers: as(mei) });
  await expect.poll(() => answers).toBeDefined();
  stop.abort();
  expect((await reading).status).toBe(409);
  const now = async () => (await db.admin.query('select lease_until, failures, (select count(*)::int from model_usage where brain_id = b.id) as counted, (select count(*)::int from sources where brain_id = b.id and organised_at is null) as pending from brains b where id = $1', [id])).rows[0];
  const left = { lease_until: null, failures: 0, counted: 0, pending: 1 };
  expect(await now()).toEqual(left);
  answers!();
  await new Promise((done) => { setTimeout(done, 100); });
  expect(await now()).toEqual(left);
});
