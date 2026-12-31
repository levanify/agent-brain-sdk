/** What the server says at every door, word for word: refusals, headers, tools and their answers. Agents and people have learnt these words. */
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { VERSION } from '../src/version.js';
import { ORIGIN } from './helpers.js';
import { office, type Office } from './office.js';
import { eml, stock, type Stock } from './stock.js';

let o: Office;
let s: Stock;
// Always on the embedded database: a hosted one may sort small letters before capitals, and this is about the words.
beforeAll(async () => { vi.stubEnv('AGENT_BRAIN_TEST_DB', undefined); o = await office(); s = await stock(o); });
beforeEach(() => s.back());
afterAll(() => o.db.close());

const TODAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date());
/** Ids and times are new each time. Their order is not. */
function plain(text: string): string {
  const names = new Map<string, string>();
  const name = (id: string) => names.get(id) ?? names.set(id, `<${id.slice(0, 2).endsWith('_') ? id[0]! : 'id'}${names.size + 1}>`).get(id)!;
  return text.replaceAll(VERSION, '<version>').replaceAll(TODAY, '<today>').replace(/(?<=\\n|\b)[a-z]_[0-9a-f]{16}\b/g, name).replace(/\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/g, name)
    .replace(/\/files\/[\w-]{20,}/g, '/files/<link>').replace(/20(?:2[6-9]|[3-9]\d)-\d\d-\d\d[T ]\d\d:\d\d(?::\d\d)?(?:\.\d+)?(?:Z| UTC)/g, (t) => (/-(?:03-01|01-01)T00:00:00/.test(t) ? t : '<time>'))
    .replace(/"snapshot":"[0-9a-f]{64}"/g, '"snapshot":"<sha>"').replace(/([?&]token=|"key":")(?:ak|ag)_[\w-]+/g, '$1<key>');
}
/** One order of names, so that only what is said is compared. */
const sorted = (x: unknown): unknown => Array.isArray(x) ? x.map(sorted) : x !== null && typeof x === 'object' ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, sorted(v)])) : x;
/** An answer over MCP, whether it came as an event or as JSON: how it is wrapped is the business of the client. */
async function answered(title: string, r: Response): Promise<string> {
  const body = await r.text();
  const said: unknown = JSON.parse(/^data: (.*)$/m.exec(body)?.[1] ?? (body || 'null'));
  // The text of an answer first, so that ids are counted in one order.
  const { result } = said as { result?: { content?: unknown } };
  const told = result?.content === undefined ? said : { ...(said as object), result: { content: result.content, ...result } };
  return [`## ${title}`, String(r.status), JSON.stringify(sorted(JSON.parse(plain(JSON.stringify(told)))), null, 1)].join('\n');
}
async function said(title: string, r: Response): Promise<string> {
  const headers = [...r.headers].filter(([name]) => name !== 'date').map(([name, value]) => `${name}: ${value}`).sort();
  return plain([`## ${title}`, String(r.status), ...headers, '', await r.text()].join('\n'));
}

it('refuses over HTTP in the same words', async () => {
  const { send, as, by, mei, arjun, sofia, zed, people, app } = o;
  const [viewer, editor, owner] = [as(sofia), as(arjun), as(mei)];
  const ask = async (title: string, method: string, path: string, headers: Record<string, string>, body?: unknown) => said(`${method} ${plain(path)}  ${title}`, await send(method, path, headers, body));
  const raw = async (title: string, path: string, init: RequestInit) => said(`${init.method} ${plain(path)}  ${title}`, await app.request(`${ORIGIN}${path}`, init));
  const out: string[] = [];
  const say = async (...all: Parameters<typeof ask>) => { out.push(await ask(...all)); };

  await say('up', 'GET', '/healthz', {});
  await say('the page', 'GET', '/', {});
  await say('no such file', 'GET', '/nothing.js', {});
  await say('not a page', 'POST', '/', {});
  await say('a script of Agent Access', 'HEAD', '/access-client/share-element.js', {});
  await say('nobody', 'GET', '/v1/me', {});
  await say('a wrong token', 'GET', '/v1/me', by('nonsense'));
  await say('a person', 'GET', '/v1/me', viewer);
  await say('how to connect', 'GET', '/v1/connecting', viewer);
  await say('an agent wants to connect agents', 'GET', '/v1/connecting', by(o.keys.owner));
  await say('an agent that may not read', 'GET', '/v1/brains', by(people.allow(mei.id, { scopes: [] })));
  await say('no such address', 'GET', '/v1/nothing', owner);
  await say('no such address in a brain', 'GET', s.at('/nothing'), owner);
  await say('from another site', 'POST', '/v1/brains', { cookie: mei.cookie, origin: 'https://evil.example' }, { name: 'x' });
  await say('no name', 'POST', '/v1/brains', owner, {});
  await say('wrong kinds', 'POST', '/v1/brains', owner, { name: 7, domains: 'x', facts: 'yes' });
  await say('another organisation', 'POST', '/v1/brains', owner, { name: 'x', organization: 'org_none' });
  await say('an agent makes a brain', 'POST', '/v1/brains', by(o.keys.owner), { name: 'x' });
  await say('not shared', 'GET', s.at('/overview'), as(zed));
  await say('not an id', 'GET', '/v1/brains/x/overview', owner);
  out.push(await raw('not JSON', s.at('/feed'), { method: 'POST', headers: { ...editor, 'content-type': 'application/json' }, body: '{' }));
  out.push(await raw('no body', s.at('/feed'), { method: 'POST', headers: editor }));

  const wrong: Record<string, [unknown, ...unknown[]]> = {
    '/feed': [{}, { key: '', title: '', text: '' }, { key: 'a', title: 'b', text: 'c', kind: 'dream', at: 'someday', to: 'x', external: 1 }, { key: 'a', title: 'b', text: 'c', attachedTo: 'mail:none' }, { key: 'a', title: 'b', text: 'c', metadata: { status: 'maybe' } }, { key: 'a', title: 'b', text: 'c', metadata: { a: [1] } }, null, []],
    '/search': [{}, { query: 5 }, { query: 'x', limit: 0 }, { query: 'x', limit: 1.5 }, { query: 'x', limit: 999, kind: ['dream'], after: 'someday' }, { query: 'x', about: 'Nobody Known' }],
    '/every': [{}, { query: 'x', page: 0 }, { query: 'x', page: 'two', order: 'up' }, { query: 'quote', snapshot: 'old' }],
    '/open': [{}, { ids: [] }, { ids: ['x'] }, { ids: ['s_0000000000000000', 's_0000000000000000'] }, { ids: ['a', 'b', 'c', 'd', 'e'] }],
    '/terms': [{}, { of: 'verb', name: 'A b', about: 'x' }, { of: 'entity', name: 'has space', about: '' }],
    '/switches': [{}, { facts: 'on' }, { facts: 1, labels: null }],
    '/allow': [{}, { key: '' }, { key: 'none' }],
    '/rules': [{}, { name: '', instructions: '' }, { name: 'x'.repeat(300), instructions: 'y', schedule: 4 }],
    '/review': [{}, { id: 'x', approve: 'yes' }, { id: 'x', approve: true }, { id: 'm_0000000000000000', approve: true }],
    [`/claims/${s.ids.claim}/correct`]: [{}, { text: 5 }, { text: ' ' }, { wrong: false }, { text: 'x', why: 'y'.repeat(600) }],
    '/claims/c_0000000000000000/correct': [{ wrong: true }],
    '/claims/nonsense/correct': [{ wrong: true }],
    [`/entities/${s.ids.skylark}/separate`]: [{}],
    '/entities/nonsense/separate': [{}],
  };
  for (const [path, bodies] of Object.entries(wrong)) for (const body of bodies) await say(JSON.stringify(body)?.slice(0, 90) ?? 'undefined', 'POST', s.at(path), owner, body);
  for (const [path, body] of [['/policies/brain', {}], ['/policies/brain', { filters: [{ do: 'burn' }] }], ['/policies/brain', { filters: [{ do: 'keep', larger: 1, from: [] }], screen: 4 }], ['/policies/both', {}], ['/policies/mine', { filters: [{ do: 'keep', fixed: true }] }]] as const) await say(JSON.stringify(body), 'PUT', s.at(path), owner, body);
  await say('wrong kinds', 'PATCH', s.at(''), owner, { name: 5, domains: 'a' });
  await say('an empty name', 'PATCH', s.at(''), owner, { name: ' ' });
  for (const path of ['/related', '/related?from=Kestrel&hops=9', '/related?from=Nobody', '/entities?limit=x', '/entities?limit=0&offset=-1', '/graph?sources=0&crowded=perhaps', '/look?show=dreams&limit=0', '/look?limit=abc', '/open/s_0000000000000000', '/open/c_0000000000000000', '/open/k_0000000000000000', '/open/Nobody', '/sources/s_0000000000000000/file', `/sources/${s.ids.note}/file`, '/sources/nonsense/linked', `/sources/${s.ids.file}/file`]) await say('', 'GET', s.at(path), owner);
  await say('no name', 'POST', s.at('/files'), editor, eml(9));
  await say('wrong query', 'POST', s.at('/files?name=a.txt&external=perhaps'), editor, eml(9));
  await say('wrong metadata', 'POST', s.at('/files?name=a.txt'), { ...editor, 'x-brain-metadata': '{' }, eml(9));
  await say('wrong metadata', 'POST', s.at('/files?name=a.txt'), { ...editor, 'x-brain-metadata': '{"a":[1]}' }, eml(9));
  for (const [method, path, body] of [['POST', '/feed', { key: 'a', title: 'b', text: 'c' }], ['POST', '/files?name=a.txt', eml(9)], ['POST', '/tend', undefined], ['POST', '/allow', { key: 'x' }], ['PATCH', '', { name: 'x' }], ['DELETE', '', undefined], ['POST', '/relabel', undefined], ['GET', '/review', undefined], ['DELETE', `/sources/${s.ids.note}`, undefined], ['PUT', '/policies/brain', {}]] as const) {
    await say('a viewer', method, s.at(path), viewer, body);
    await say('an agent of a viewer', method, s.at(path), by(people.allow(sofia.id)), body);
    if (method !== 'POST') await say('an agent of an owner', method, s.at(path), by(people.allow(mei.id)), body);
  }
  await say('labels are off', 'POST', s.at('/relabel'), owner);
  await say('someone else fed it', 'DELETE', s.at(`/sources/${s.ids.note}`), as(o.olga));
  await say('someone else fed it', 'DELETE', s.at(`/claims/${s.ids.claim}`), as(o.olga));
  await say('a link that is not there', 'GET', '/files/none', {});
  await say('a link that is not there', 'POST', '/files/none?name=a.txt', {}, eml(9));
  await expect(out.join('\n\n')).toMatchFileSnapshot('doors/http.txt');
}, 60_000);

it('says the same over MCP', async () => {
  const { app, keys, people, mei, arjun, sofia, by } = o;
  const out: string[] = [];
  const post = async (title: string, key: string, message: unknown, path = '/mcp', headers: Record<string, string> = {}) => out.push(await answered(title, await app.request(`${ORIGIN}${path}`, {
    method: 'POST', headers: { ...by(key), 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers }, body: typeof message === 'string' ? message : JSON.stringify(message) })));
  const ask = (method: string, params: object = {}) => ({ jsonrpc: '2.0', id: 1, method, params });
  const begin = ask('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  const [owner, viewer, loner] = [people.allow(mei.id), people.allow(sofia.id), people.allow(o.joins('Nil').id)];
  const only = `/mcp/${s.id}`;
  await post('initialize, several brains', owner, begin);
  await post('initialize, one brain', owner, begin, only);
  await post('initialize, no brain', loner, begin);
  await post('tools, one brain', owner, ask('tools/list'), only);
  await post('tools, a viewer', viewer, ask('tools/list'), only);
  await post('tools, no brain', loner, ask('tools/list'));
  for (const method of ['prompts/list', 'resources/list', 'resources/templates/list', 'ping', 'nothing/here']) await post(method, owner, ask(method), only);
  await post('the guide as a prompt', owner, ask('prompts/get', { name: 'brain-research' }), only);
  await post('no such prompt', owner, ask('prompts/get', { name: 'none' }), only);
  await post('no such resource', owner, ask('resources/read', { uri: 'skill://none' }), only);
  await post('a skill of the brain', owner, ask('resources/read', { uri: 'skill://check-a-crane/SKILL.md' }), only);
  await post('the list of skills', owner, ask('resources/read', { uri: 'skill://index.json' }), only);
  await post('not JSON', owner, '{', only);
  await post('from another site', owner, begin, only, { origin: 'https://evil.example' });
  await post('no such brain', owner, begin, '/mcp/x');
  out.push(await answered('nobody', await app.request(`${ORIGIN}/mcp`, { method: 'POST', body: '{}' })));
  out.push(await answered('GET', await app.request(`${ORIGIN}/mcp`, { headers: { ...by(owner), accept: 'text/event-stream' } })));

  const editor = people.allow(arjun.id);
  const call = (title: string, key: string, name: string, args?: object, path = only) => post(`${name} ${plain(JSON.stringify(args) ?? 'nothing')}  ${title}`, key, ask('tools/call', { name, ...(args && { arguments: args }) }), path);
  await call('no such tool', owner, 'burn', {});
  await call('a tool for editors', viewer, 'feed', { items: [] });
  await call('several brains', owner, 'search', { query: 'cranes' }, '/mcp');
  await call('no brain', loner, 'search', { query: 'cranes' }, '/mcp');
  await call('no such brain', owner, 'search', { query: 'cranes', brain: 'none' });
  for (const args of [undefined, {}, { query: 5 }, { query: 'cranes', limit: 99, kind: ['dream'] }, { query: 'cranes', order: 'oldest' }, { query: 'cranes', unknown: 1 }, { query: 'Kestrel supplies cranes' }, { query: 'zebra' }, { kind: ['meeting'] }, { query: 'S$9,000 1', all: true }, { all: true, metadataOnly: true, file: ['1.eml'] }, { query: 'x', all: true, page: 0 }, { query: 'x', about: 'Nobody Known' }, { query: 'x', metadata: { status: 'maybe' } }, { person: 'Pat', query: 'Quote 1' }]) await call('', editor, 'search', args);
  for (const args of [{}, { type: 'organisation' }, { words: 'kest' }, { type: 'dream' }, { page: 9 }]) await call('', editor, 'entities', args);
  for (const args of [{}, { id: '' }, { id: 'Kestrel' }, { id: s.ids.claim }, { id: s.ids.file }, { id: `${s.ids.note}#0`, around: 1 }, { id: s.ids.skill }, { id: 'none at all' }, { ids: ['x'] }, { ids: [s.ids.note, s.ids.reply] }, { ids: [s.ids.note], id: 'x' }, { id: 'skill://brain-research/SKILL.md' }]) await call('', editor, 'open', args);
  for (const args of [{}, { from: 'Kestrel' }, { from: 'Kestrel', to: 'cranes' }, { from: 'Skylark', to: 'Osprey', hops: 1 }, { from: 'none at all' }, { from: 'Skylark', hops: 7 }]) await call('', editor, 'related', args);
  for (const args of [{}, { check: ['cranes', 'new'] }, { check: ['cranes'] }, { done: 'r_0000000000000000' }, { done: s.ids.rule }, { check: 'cranes' }]) await call('', editor, 'feeding_plan', args);
  for (const args of [{}, { claim: 'x' }, { claim: s.ids.claim }, { claim: 'c_0000000000000000', wrong: true }, { claim: s.ids.claim, text: 'Kestrel supplies two cranes.', why: 'Counted.' }, { claim: s.ids.claim, wrong: true }]) await call('', editor, 'correct', args);
  const item = { key: 'gate', kind: 'note', title: 'Gate', text: 'The gate opens at nine.' };
  for (const args of [{}, { files: true }, { items: [item] }, { items: [item, { ...item, key: 'k', at: 'someday' }, { ...item, key: 'l', attachedTo: 'mail:none' }, { ...item, key: 'm', metadata: { status: 'maybe' } }] }, { items: [{ key: 'a' }] }, { items: [{ ...item, key: 'mail:x', kind: 'email', author: 'win@spam.example' }] }]) await call('', editor, 'feed', args);
  expect(keys.editor).toBeTruthy();
  await expect(out.join('\n\n')).toMatchFileSnapshot('doors/mcp.txt');
}, 60_000);
