/**
 * Every address of the server: that it does what it is for, who may use it, and what a second try does.
 * An address without an entry here fails the first test, so nothing is added without saying who may.
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { Role } from '../src/index.js';
import { VERSION } from '../src/version.js';
import { answer, ORIGIN } from './helpers.js';
import { office } from './office.js';
import { eml, stock, type Stock } from './stock.js';

const o = await office();
const { db, app, model, people, acme, mei, arjun, olga, sofia, zed, as, by, send } = o;
const s = await stock(o);
beforeEach(() => s.back());
afterAll(() => db.close());

interface Asked { path?: string; body?: unknown; headers?: Record<string, string> }
interface Endpoint {
  /** What Agent Access calls it when an agent did it: as the tool that does the same, if there is one. Null where no agent gets that far. */
  told: string | null;
  /** The least role that may. */
  needs: Role;
  /** Never for an agent, whoever it works for. */
  person?: true;
  /** An editor may only touch what they brought. */
  own?: true;
  ask(s: Stock): Asked | Promise<Asked>;
  /** What it answers. */
  says(s: Stock): object;
  /** What is different afterwards. Without it, nothing may be. */
  leaves?(s: Stock, said: unknown): Promise<void>;
  /** What the same request comes to a second time. By default the same, and nothing more changes. */
  again?: number | 'more';
}
const TRACE = '0b9b6a3e-6a53-4a0e-9d8e-0123456789ab';
const ok = { ok: true };
const has = (...parts: object[]) => expect.arrayContaining(parts.map((p) => expect.objectContaining(p) as object)) as object[];
const titles = async (s: Stock) => (await s.ask<{ sources: { title: string }[] }>(mei, 'GET', '/sources')).sources.map((x) => x.title).sort();
const NOTE = { key: 'gate', kind: 'note', title: 'Gate', text: 'The gate opens at nine.' };

/** All that stand under one brain: `/v1/brains/:brain` comes before each path. */
const ENDPOINTS: Record<string, Endpoint> = {
  'PATCH /': { told: 'update', needs: 'owner', ask: () => ({ body: { name: 'Renamed', domains: ['kestrel.example'] } }), says: () => ok,
    leaves: async (s) => expect(await s.ask(mei, 'GET', '/overview')).toMatchObject({ brain: { name: 'Renamed', purpose: 'Suppliers', domains: ['kestrel.example'] } }) },
  'POST /switches': { told: 'turn', needs: 'owner', ask: () => ({ body: { facts: false, labels: true } }), says: () => ok, again: 'more',
    leaves: async (s) => expect(await s.ask(mei, 'GET', '/overview')).toMatchObject({ on: { facts: false, labels: true } }) },
  'DELETE /': { told: 'delete', needs: 'owner', ask: () => ({}), says: () => ok, again: 404, leaves: async (s) => expect(await s.holds()).toEqual([]) },
  'GET /sharing': { told: null, needs: 'viewer', person: true, ask: () => ({}), says: () => ({ shares: has({ role: 'owner' }) }) },
  'POST /sharing': { told: null, needs: 'owner', ask: () => ({ body: { principal: zed.in(acme), role: 'viewer' } }), says: () => ({}),
    leaves: async (s) => expect((await send('GET', s.at('/overview'), as(zed))).status).toBe(200) },
  'DELETE /sharing': { told: null, needs: 'owner', ask: () => ({ body: { principal: sofia.in(acme) } }), says: () => ({}),
    leaves: async (s) => expect((await send('GET', s.at('/overview'), as(sofia))).status).toBe(404) },
  'GET /overview': { told: 'search', needs: 'viewer', ask: () => ({}), says: (s) => ({ brain: { id: s.id, name: 'Stock' }, on: { facts: true, labels: false } }) },
  'POST /search': { told: 'search', needs: 'viewer', ask: () => ({ body: { query: 'Kestrel supplies cranes' } }), says: (s) => ({ weak: false, claims: has({ id: s.ids.claim }), passages: has({ sourceId: s.ids.note }) }) },
  'POST /every': { told: 'search', needs: 'viewer', ask: () => ({ body: { query: 'quote' } }), says: (s) => ({ total: 2, sources: has({ sourceId: s.ids.file }, { sourceId: s.ids.reply }) }) },
  'POST /open': { told: 'open', needs: 'viewer', ask: (s) => ({ body: { ids: [s.ids.note, s.ids.file] } }), says: (s) => ({ kind: 'batch', items: [{ id: s.ids.note, status: 'read' }, { id: s.ids.file, status: 'read' }] }) },
  'GET /open/:id': { told: 'open', needs: 'viewer', ask: (s) => ({ path: `/open/${s.ids.claim}` }), says: (s) => ({ kind: 'claim', claim: { id: s.ids.claim, text: 'Kestrel supplies the cranes.' } }) },
  'GET /related': { told: 'related', needs: 'viewer', ask: () => ({ path: '/related?from=Kestrel&hops=1' }), says: (s) => ({ from: [{ id: s.ids.kestrel }], links: has({ claim: expect.objectContaining({ id: s.ids.claim }) as object }) }) },
  'GET /entities': { told: 'entities', needs: 'viewer', ask: () => ({ path: '/entities?type=organisation' }), says: () => ({ total: 2, entities: has({ name: 'Kestrel' }, { name: 'Skylark' }) }) },
  'GET /graph': { told: 'entities', needs: 'viewer', ask: () => ({ path: '/graph?sources=1' }), says: () => ({ nodes: has({ name: 'Kestrel' }), links: expect.any(Array) as unknown }) },
  'GET /sources': { told: 'search', needs: 'viewer', ask: () => ({}), says: (s) => ({ sources: has({ id: s.ids.note, title: 'Cranes' }, { id: s.ids.file }) }) },
  'GET /skills': { told: 'open', needs: 'viewer', ask: () => ({}), says: (s) => ({ skills: [{ id: s.ids.skill, name: 'check-a-crane' }] }) },
  'GET /gaps': { told: 'feeding_plan', needs: 'viewer', ask: () => ({}), says: (s) => ({ gaps: [{ id: s.ids.gap, question: 'zebra migration' }] }) },
  'DELETE /gaps/:id': { told: 'close_gap', needs: 'editor', ask: (s) => ({ path: `/gaps/${s.ids.gap}` }), says: () => ok, leaves: async (s) => expect(await s.ask(mei, 'GET', '/gaps')).toEqual({ gaps: [] }) },
  'GET /terms': { told: 'entities', needs: 'viewer', ask: () => ({}), says: () => ({ terms: has({ of: 'entity', name: 'person' }) }) },
  'POST /terms': { told: 'add_term', needs: 'owner', ask: () => ({ body: { of: 'entity', name: 'vessel', about: 'A ship' } }), says: () => ok,
    leaves: async (s) => expect(await s.ask(mei, 'GET', '/terms')).toMatchObject({ terms: has({ name: 'vessel', status: 'active', origin: 'owner' }) }) },
  'POST /relabel': { told: 'relabel', needs: 'owner', ask: async (s) => {
    await db.admin.query('update brains set labels = true where id = $1', [s.id]);
    await db.admin.query('update sources set labelled_at = now() where brain_id = $1', [s.id]);
    return {};
  }, says: () => ({ sources: 3 }), again: 'more', leaves: async (s) => expect((await s.holds()).filter((r) => r.startsWith('sources') && r.includes('"labelled_at": null'))).toHaveLength(3) },
  'POST /feed': { told: 'feed', needs: 'editor', ask: () => ({ body: NOTE }), says: () => ({ status: 'added' }), leaves: async (s) => expect(await titles(s)).toContain('Gate') },
  'POST /files': { told: 'feed', needs: 'editor', ask: () => ({ path: '/files?name=9.eml', body: eml(9), headers: { 'X-Brain-Metadata': '{"quarter":3}' } }), says: () => ({ status: 'added', title: 'Quote 9' }),
    leaves: async (s) => expect(await s.ask(mei, 'POST', '/every', { metadata: { quarter: 3 }, metadataOnly: true })).toMatchObject({ total: 1, sources: [{ title: 'Quote 9' }] }) },
  'GET /sources/:id/file': { told: 'open', needs: 'viewer', ask: (s) => ({ path: `/sources/${s.ids.file}/file` }), says: () => ({ bytes: new TextDecoder().decode(eml(1)) }) },
  'GET /sources/:id/linked': { told: 'open', needs: 'viewer', ask: (s) => ({ path: `/sources/${s.ids.file}/linked` }), says: (s) => ({ brought: [], around: [{ id: s.ids.reply }] }) },
  'DELETE /sources/:id': { told: 'erase', needs: 'editor', person: true, own: true, ask: (s) => ({ path: `/sources/${s.ids.file}` }), says: (s) => ({ sources: expect.arrayContaining([s.ids.file, s.ids.reply]) as unknown }), again: 404,
    leaves: async (s) => { expect(await titles(s)).toEqual(['Cranes']); expect((await s.holds()).join('\n')).not.toMatch(/9,000|Quote 1/); } },
  'DELETE /claims/:id': { told: 'remove_claim', needs: 'editor', person: true, own: true, ask: (s) => ({ path: `/claims/${s.ids.claim}` }), says: () => ok, again: 404,
    leaves: async (s) => expect((await send('GET', s.at(`/open/${s.ids.claim}`), as(mei))).status).toBe(404) },
  'GET /look': { told: 'search', needs: 'viewer', ask: () => ({ path: '/look?show=emails' }), says: () => ({ total: 2, sources: has({ title: 'Quote 1', fedByName: 'Arjun' }) }) },
  'GET /policies': { told: 'policies', needs: 'viewer', ask: () => ({}), says: () => ({ brain: { filters: [] }, mine: { screen: '' } }) },
  'PUT /policies/:whose': { told: 'set_policy', needs: 'editor', person: true, ask: () => ({ path: '/policies/mine', body: { filters: [{ do: 'leave_out', from: ['osprey.example'] }] } }), says: () => ok, again: 'more',
    leaves: async (s) => expect((await s.holds()).filter((r) => r.startsWith('policies') && r.includes('osprey.example'))).toHaveLength(1) },
  'POST /allow': { told: 'allow', needs: 'editor', person: true, own: true, ask: (s) => ({ body: { key: s.leftOut } }), says: () => ok,
    leaves: async (s) => expect(await s.ask(arjun, 'POST', '/files?name=3.eml', eml(3, '', 'win@spam.example'))).toMatchObject({ status: 'added' }) },
  'POST /claims/:id/correct': { told: 'correct', needs: 'editor', ask: (s) => ({ path: `/claims/${s.ids.claim}/correct`, body: { text: 'Kestrel leases the cranes.', why: 'The contract says so.' } }), says: () => ({ claimId: expect.stringMatching(/^c_/) as unknown }), again: 409,
    leaves: async (s, said) => expect(await s.ask(sofia, 'GET', `/open/${(said as { claimId: string }).claimId}`)).toMatchObject({ claim: { text: 'Kestrel leases the cranes.', status: 'current' }, history: [{ id: s.ids.claim, status: 'past' }] }) },
  'GET /rules': { told: 'feeding_plan', needs: 'viewer', ask: () => ({}), says: (s) => ({ rules: [{ id: s.ids.rule, name: 'Cranes', ownerName: 'Arjun' }] }) },
  'POST /rules': { told: 'add_rule', needs: 'editor', ask: () => ({ body: { name: 'Gates', instructions: 'Bring what is said about gates.' } }), says: () => ({ id: expect.stringMatching(/^r_/) as unknown }), again: 'more',
    leaves: async (s) => expect(await s.ask(sofia, 'GET', '/rules')).toMatchObject({ rules: has({ name: 'Gates', instructions: 'Bring what is said about gates.' }) }) },
  'DELETE /rules/:id': { told: 'remove_rule', needs: 'editor', own: true, ask: (s) => ({ path: `/rules/${s.ids.rule}` }), says: () => ok, again: 404, leaves: async (s) => expect(await s.ask(mei, 'GET', '/rules')).toEqual({ rules: [] }) },
  'GET /review': { told: 'review', needs: 'owner', ask: () => ({}), says: (s) => ({ items: [{ id: s.ids.open, title: expect.stringContaining('Skylark') as unknown }] }) },
  'POST /review': { told: 'decide', needs: 'owner', ask: (s) => ({ body: { id: s.ids.open, approve: true } }), says: () => ok, again: 409,
    leaves: async (s) => expect(await s.ask(mei, 'GET', `/open/${s.ids.skylark}`)).toMatchObject({ kind: 'entity', entity: { id: s.ids.kestrel } }) },
  'GET /entities/:id/merged': { told: 'open', needs: 'viewer', ask: (s) => ({ path: `/entities/${s.ids.kestrel}/merged` }), says: (s) => ({ merged: [{ id: s.ids.osprey, name: 'Osprey' }] }) },
  'POST /entities/:id/separate': { told: 'separate', needs: 'owner', ask: (s) => ({ path: `/entities/${s.ids.osprey}/separate` }), says: () => ok, again: 404,
    leaves: async (s) => expect(await s.ask(mei, 'GET', `/open/${s.ids.osprey}`)).toMatchObject({ entity: { id: s.ids.osprey, name: 'Osprey' } }) },
  'POST /tend': { told: 'tend', needs: 'editor', ask: async (s) => {
    await s.ask(arjun, 'POST', '/feed', { key: 'heron', title: 'Heron', text: 'Heron sells boats.' });
    model.next.length = 0;
    model.say(answer([{ ref: 'E1', name: 'Heron' }], [{ ref: 'C1', subject: 'E1', text: 'Heron sells boats.', quote: 'Heron sells boats' }]));
    return {};
  }, says: () => ({ organised: { claims: 1 } }), again: 'more', leaves: async (s) => expect(await s.ask(sofia, 'GET', '/open/Heron')).toMatchObject({ claims: [{ text: 'Heron sells boats.' }] }) },
  'GET /export': { told: 'export', needs: 'viewer', ask: () => ({}), says: () => ({ files: has({ text: expect.stringContaining('Kestrel supplies the cranes.') as unknown }) }) },
};
const names = Object.keys(ENDPOINTS);

async function use(name: string, s: Stock, headers: Record<string, string>, asked?: Asked) {
  const ask = asked ?? await ENDPOINTS[name]!.ask(s);
  const [method = '', path = ''] = name.split(' ');
  const r = await send(method, s.at(ask.path ?? (path === '/' ? '' : path)), { ...headers, ...ask.headers }, ask.body);
  const text = await r.text();
  return { status: r.status, said: r.headers.get('content-disposition') ? { bytes: text } : JSON.parse(text) as unknown };
}
/** Everything kept about a brain but the list of who did what. */
const kept = async (s: Stock) => (await s.holds()).filter((r) => !r.startsWith('audit '));

it('every address is in the table, with who may use it', () => {
  // Those for everything (ALL ... *) stand in front of the others, or refuse what is not there.
  const there = app.routes.filter((r) => !(r.method === 'ALL' && r.path.endsWith('*'))).map((r) => `${r.method} ${r.path}`);
  const under = names.map((n) => n.replace(' /', ' /v1/brains/:brain/').replace(/\/$/, ''));
  expect([...there].sort()).toEqual([...under, ...Object.keys(FRONT)].sort());
});

describe('under one brain', () => {
  it.each(names)('%s does what it says', async (name) => {
    const e = ENDPOINTS[name]!;
    // By the least who may: whatever they brought is their own.
    const who = { viewer: sofia, editor: arjun, owner: mei }[e.needs];
    const ask = await e.ask(s);
    const before = await kept(s);
    const { status, said } = await use(name, s, as(who), ask);
    expect({ status, said }).toMatchObject({ status: 200, said: e.says(s) });
    const after = await kept(s);
    if (e.leaves) { expect(after).not.toEqual(before); await e.leaves(s, said); } else expect(after).toEqual(before);

    const settled = await kept(s);
    const second = await use(name, s, as(who), ask);
    expect(second.status).toBe(typeof e.again === 'number' ? e.again : 200);
    if (e.again !== 'more') expect(await kept(s)).toEqual(settled);
  });

  interface Asks { headers: Record<string, string>; /** The most they may do here. Null for nothing. */ as: Role | null; agent?: true; fedNothing?: true }
  const elsewhere = people.person('Yara', people.organization('Globex'));
  const ASKERS: Record<string, Asks> = {
    nobody: { headers: { origin: ORIGIN }, as: null },
    'a colleague it is not shared with': { headers: as(zed), as: null },
    'someone of another organisation': { headers: as(elsewhere), as: null },
    'a viewer': { headers: as(sofia), as: 'viewer' },
    'an editor': { headers: as(arjun), as: 'editor' },
    'another editor': { headers: as(olga), as: 'editor', fedNothing: true },
    'an owner': { headers: as(mei), as: 'owner' },
    'the agent of a viewer': { headers: by(people.allow(sofia.id)), as: 'viewer', agent: true },
    'the agent of an editor': { headers: by(people.allow(arjun.id)), as: 'editor', agent: true },
    'the agent of an owner': { headers: by(people.allow(mei.id)), as: 'editor', agent: true, fedNothing: true },
    'an agent that may only read': { headers: by(people.allow(mei.id, { scopes: ['read'] })), as: 'viewer', agent: true },
    'an agent that may not read': { headers: by(people.allow(mei.id, { scopes: [] })), as: null, agent: true },
    'the agent of a stranger': { headers: by(people.allow(zed.id)), as: null, agent: true },
    'the agent of another organisation': { headers: by(people.allow(elsewhere.id)), as: null, agent: true },
  };
  const RANK: Record<Role, number> = { viewer: 0, editor: 1, owner: 2 };
  const may = (e: Endpoint, { as: role, agent, fedNothing }: Asks) => role !== null && RANK[role] >= RANK[e.needs] && !(e.person && agent) && !(e.own && fedNothing);

  it.each(names)('%s is refused to everyone who may not, and changes nothing for them', async (name) => {
    const e = ENDPOINTS[name]!;
    const ask = await e.ask(s);
    const before = await s.holds();
    for (const [asker, a] of Object.entries(ASKERS)) {
      if (may(e, a)) continue;
      const { status, said } = await use(name, s, a.headers, ask);
      expect({ asker, status }).toEqual({ asker, status: expect.toBeOneOf(a.as === null ? [401, 403, 404] : [403, 404]) as unknown });
      expect(JSON.stringify(said), asker).not.toMatch(/Kestrel|Osprey|9,000/);
    }
    // A page on another site can make the browser of an owner send its cookie. What it reads that way the browser keeps from it.
    if (!name.startsWith('GET')) expect((await use(name, s, { cookie: mei.cookie, origin: 'https://evil.example' }, ask)).status).toBe(403);
    expect(await s.holds()).toEqual(before);
  });
  it.each(names.filter((n) => ENDPOINTS[n]!.own))('%s is refused to whoever brought it and may only read by now', async (name) => {
    const ask = await ENDPOINTS[name]!.ask(s);
    expect((await o.shares(mei, s.id, arjun.in(acme), 'viewer')).status).toBe(200);
    const before = await s.holds();
    expect((await use(name, s, as(arjun), ask)).status).toBe(403);
    expect(await s.holds()).toEqual(before);
  });
  it.each(names)('%s works for everyone who may', async (name) => {
    const e = ENDPOINTS[name]!;
    for (const [asker, a] of Object.entries(ASKERS)) {
      if (!may(e, a)) continue;
      const { status, said } = await use(name, s, a.headers);
      expect({ asker, status, said }).toMatchObject({ asker, status: 200, said: e.says(s) });
      if (e.leaves) await s.back();
    }
  });
  it.each(names)('%s is told to Agent Access once when an agent asks, and never when a person does', async (name) => {
    const e = ENDPOINTS[name]!;
    const ask = await e.ask(s);
    const id = /[a-z]_[0-9a-f]{16}/.exec(`${ask.path} ${JSON.stringify(ask.body)}`)?.[0];
    people.actions.length = 0;
    const { status } = await use(name, s, { ...ASKERS['the agent of an editor']!.headers, 'x-kit-trace': TRACE }, ask);
    expect(people.actions).toEqual(e.told === null ? [] : [{ action: e.told, outcome: status === 200 ? 'ok' : 'refused', item: id ?? s.id, person: arjun.id, organization: acme, trace: TRACE, ms: expect.any(Number) as unknown }]);
    await s.back();
    people.actions.length = 0;
    await use(name, s, as(mei), await e.ask(s));
    expect(people.actions).toEqual([]);
  });
  it.each(names)('%s gives nothing of another brain, and changes nothing there', async (name) => {
    const e = ENDPOINTS[name]!;
    const mine = await o.made(arjun, { name: 'Mine', facts: true });
    const ask = await e.ask(s);
    const before = await s.holds();
    const { said } = await use(name, { ...s, at: (path) => `/v1/brains/${mine}${path}` }, as(arjun), ask);
    expect(await s.holds()).toEqual(before);
    expect(JSON.stringify(said)).not.toMatch(/Osprey|Kestrel supplies|9,000|zebra|check-a-crane/);
  });
});

/** Those that stand by themselves, each with its own test. */
const FRONT: Record<string, () => Promise<void>> = {
  'GET /healthz': async () => {
    const r = await send('GET', '/healthz');
    expect([r.status, await r.json()]).toEqual([200, { ok: true, version: VERSION }]);
  },
  'GET /files/:token': async () => {
    const link = await o.agent(people.allow(sofia.id)).then((a) => a.call('open', { brain: s.id, id: s.ids.file }));
    const path = /\/files\/[\w-]+/.exec(link.text)?.[0] ?? 'no link';
    const r = await send('GET', path);
    expect([r.status, new Uint8Array(await r.arrayBuffer()), r.headers.get('content-disposition')]).toEqual([200, eml(1), expect.stringContaining('attachment')]);
    // It fetches one file and does nothing else, and only while it is fresh.
    expect((await send('POST', `${path}?name=9.eml`, {}, eml(9))).status).toBe(400);
    await db.admin.query(`update tickets set expires_at = now() where brain_id = $1`, [s.id]);
    expect((await send('GET', path)).status).toBe(404);
    expect((await send('GET', '/files/nonsense')).status).toBe(404);
  },
  'POST /files/:token': () => sends('POST'),
  'PUT /files/:token': () => sends('PUT'),
  'GET /v1/me': async () => {
    expect(await (await send('GET', '/v1/me', as(sofia))).json()).toEqual({ person: { id: sofia.id, name: 'Sofia' }, organizations: [{ id: acme, name: 'Acme' }], alone: false });
    expect((await send('GET', '/v1/me')).status).toBe(401);
  },
  'GET /v1/connecting': async () => {
    const r = await send('GET', '/v1/connecting', as(sofia));
    expect([r.status, await r.json()]).toEqual([200, expect.any(Object)]);
    expect((await send('GET', '/v1/connecting', by(people.allow(sofia.id)))).status).toBe(403);
    expect((await send('GET', '/v1/connecting')).status).toBe(401);
  },
  'GET /v1/brains': async () => {
    const list = async (headers: Record<string, string>) => ((await (await send('GET', '/v1/brains', headers)).json()) as { brains: { id: string; role: string }[] }).brains.find((b) => b.id === s.id)?.role;
    expect([await list(as(mei)), await list(as(arjun)), await list(as(sofia)), await list(as(zed)), await list(by(people.allow(mei.id)))]).toEqual(['owner', 'editor', 'viewer', undefined, 'editor']);
    expect((await send('GET', '/v1/brains')).status).toBe(401);
  },
  'POST /v1/brains': async () => {
    const r = await send('POST', '/v1/brains', as(sofia), { name: 'Sofia makes one', purpose: 'Hers' });
    const { brain } = await r.json() as { brain: { id: string } };
    expect(await (await send('GET', `/v1/brains/${brain.id}/overview`, as(sofia))).json()).toMatchObject({ brain: { name: 'Sofia makes one', organization: acme }, me: { role: 'owner' } });
    const count = async () => (await db.admin.query('select 1 from brains')).rows.length;
    const before = await count();
    for (const [headers, status] of [[by(people.allow(mei.id)), 403], [{}, 401], [{ cookie: mei.cookie, origin: 'https://evil.example' }, 403]] as const) expect((await send('POST', '/v1/brains', headers, { name: 'No' })).status).toBe(status);
    expect((await send('POST', '/v1/brains', as(mei), { name: '' })).status).toBe(400);
    expect(await count()).toBe(before);
  },
  'ALL /mcp/:brain?': async () => {
    const other = await o.made(mei, { name: 'Beside it' });
    const key = people.allow(mei.id);
    const find = async (path: string, brain?: string) => (await (await o.agent(key, path)).call('search', { query: 'Kestrel supplies cranes', ...(brain && { brain }) })).text;
    expect(await find('/mcp', s.id)).toContain('Kestrel supplies the cranes.');
    // Behind the address of one brain the others are not there.
    expect(await find(`/mcp/${s.id}`)).toContain('Kestrel supplies the cranes.');
    expect(await find(`/mcp/${s.id}`, other)).toContain('There is no such brain');
    const knock = (headers: Record<string, string>, path = '/mcp') => send('POST', path, { accept: 'application/json, text/event-stream', ...headers }, { jsonrpc: '2.0', id: 1, method: 'tools/list' });
    expect((await knock({})).status).toBe(401);
    expect((await knock(as(mei))).status).toBe(401);
    expect((await knock({ ...by(key), origin: 'https://evil.example' })).status).toBe(403);
    expect((await knock(by(people.allow(mei.id, { scopes: [] })))).status).toBe(403);
    expect((await knock(by(people.allow(zed.id)), `/mcp/${s.id}`)).status).toBe(404);
  },
  'GET /*': async () => {
    expect(await (await send('GET', '/')).text()).toBe('<h1>hello</h1>');
    expect((await send('GET', '/package.json')).status).toBe(404);
  },
};
async function sends(method: string) {
  const { text } = await (await o.agent(people.allow(arjun.id))).call('feed', { brain: s.id, files: true });
  const path = /\/files\/[\w-]+/.exec(text)?.[0] ?? 'no link';
  const r = await send(method, `${path}?name=9.eml`, {}, eml(9));
  expect([r.status, await r.json()]).toMatchObject([200, { status: 'added', title: 'Quote 9' }]);
  expect(await titles(s)).toContain('Quote 9');
  expect((await send('GET', path)).status).toBe(400);
  const before = await s.holds();
  expect((await send(method, path, {}, eml(8))).status).toBe(400);
  expect((await send(method, '/files/nonsense?name=8.eml', {}, eml(8))).status).toBe(404);
  await db.admin.query(`update tickets set expires_at = now() where brain_id = $1`, [s.id]);
  expect((await send(method, `${path}?name=8.eml`, {}, eml(8))).status).toBe(404);
  expect((await s.holds()).filter((x) => !x.startsWith('tickets'))).toEqual(before.filter((x) => !x.startsWith('tickets')));
}
it('what an agent does with a link it was given is told as what it did', async () => {
  const [reader, feeder] = [people.allow(sofia.id), people.allow(arjun.id)];
  const link = async (key: string, tool: string, args: object) => /\/files\/[\w-]+/.exec((await (await o.agent(key)).call(tool, { brain: s.id, ...args })).text)?.[0] ?? 'no link';
  const [fetch, feed] = [await link(reader, 'open', { id: s.ids.file }), await link(feeder, 'feed', { files: true })];
  people.actions.length = 0;
  await send('GET', fetch);
  await send('PUT', `${feed}?name=9.eml`, {}, eml(9));
  expect(people.actions).toMatchObject([{ action: 'open', outcome: 'ok', item: s.ids.file, person: sofia.id, organization: acme }, { action: 'feed', outcome: 'ok', item: s.id, person: arjun.id, organization: acme }]);
});
it.each(Object.keys(FRONT))('%s stands by itself, and does what it says', (name) => FRONT[name]!());
