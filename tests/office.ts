/** A whole server in memory, with a few people, their agents and a brain that most tests share. */
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { filesFrom } from '../src/core/files.js';
import { createApp } from '../src/server/http.js';
import { crew, ORIGIN, Scripted, testDb } from './helpers.js';

export type Office = Awaited<ReturnType<typeof office>>;
/** `web` is the folder of the dashboard. Most tests need no more than a page that says hello. */
export async function office(web?: string) {
  const db = await testDb();
  const model = new Scripted();
  const { people, acme, join: joins } = crew();
  const [mei, arjun, olga, sofia, zed] = [joins('Mei'), joins('Arjun'), joins('Olga'), joins('Sofia'), joins('Zed')];
  /** Agents, by what their person may do. */
  const keys = { owner: people.allow(mei.id), editor: people.allow(arjun.id), viewer: people.allow(sofia.id), stranger: people.allow(zed.id) };
  const webDir = web ?? await mkdtemp(join(tmpdir(), 'brain-web-'));
  if (!web) await writeFile(join(webDir, 'index.html'), '<h1>hello</h1>');
  const log: string[] = [];
  const files = filesFrom(await mkdtemp(join(tmpdir(), 'brain-files-')));
  const app = await createApp({ log: (line) => log.push(line), db, models: { organiser: model, embedder: null, files }, people, origin: ORIGIN, webDir });

  const send = (method: string, path: string, headers: Record<string, string> = {}, body?: unknown) =>
    app.request(`${ORIGIN}${path}`, { method, headers: { ...(body instanceof Uint8Array ? {} : { 'content-type': 'application/json' }), ...headers }, ...(body !== undefined ? { body: body instanceof Uint8Array ? new Uint8Array(body) : JSON.stringify(body) } : {}) });
  /** Someone at the dashboard. */
  const as = (who: { cookie: string }) => ({ cookie: who.cookie, origin: ORIGIN });
  const by = (key: string) => ({ authorization: `Bearer ${key}` });
  const made = async (who: { cookie: string }, body: object) => ((await (await send('POST', '/v1/brains', as(who), body)).json()) as { brain: { id: string } }).brain.id;
  const shares = (who: { cookie: string }, brain: string, principal: string, role: string | null) => send(role ? 'POST' : 'DELETE', `/v1/brains/${brain}/sharing`, as(who), { principal, role });
  const names = async (headers: Record<string, string>) => ((await (await send('GET', '/v1/brains', headers)).json()) as { brains: { name: string }[] }).brains.map((b) => b.name);
  async function agent(key: string, path = '/mcp') {
    const client = new Client({ name: 'test', version: '1' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${ORIGIN}${path}`), { requestInit: { headers: by(key) }, fetch: async (url, init) => app.request(url, init) }));
    const call = async (name: string, args: Record<string, unknown> = {}) => {
      const r = await client.callTool({ name, arguments: args });
      return { text: (r.content as { text: string }[]).map((c) => c.text).join('\n'), failed: !!r.isError };
    };
    const tools = async () => (await client.listTools()).tools.map((t) => t.name).sort();
    return { client, call, tools };
  }

  /** Mei owns it, Arjun can edit, Sofia can view. */
  const emerging = await made(mei, { name: 'Emerging tech', domains: ['acme.example'], facts: true });
  await shares(mei, emerging, arjun.in(acme), 'editor');
  await shares(mei, emerging, sofia.in(acme), 'viewer');
  await made(zed, { name: 'Other' });
  /** An address in it. */
  const at = (path: string) => `/v1/brains/${emerging}${path}`;
  return { db, app, files, log, model, people, acme, joins, mei, arjun, olga, sofia, zed, keys, emerging, send, as, by, at, made, shares, names, agent };
}
