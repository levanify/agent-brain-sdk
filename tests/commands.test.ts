/** Every command of the command line, as a process of its own, against a real server with a model that is told what to say. */
import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { serve } from '@hono/node-server';
import { readPeople } from '@agent-access/client';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { filesFrom } from '../src/core/files.js';
import { createApp, projectOf } from '../src/server/http.js';
import { answer, freePort, Scripted, testDb } from './helpers.js';
import { eml } from './stock.js';

const KEY = 'the-key-of-the-owner-of-this-computer';
const [db, folder, port] = await Promise.all([testDb(), mkdtemp(join(tmpdir(), 'brain-commands-')), freePort()]);
const origin = `http://127.0.0.1:${port}`;
const model = new Scripted();
const app = await createApp({ db, models: { organiser: model, embedder: null, files: filesFrom(join(folder, 'files')) }, people: readPeople({ OWNER_KEY: KEY }, projectOf(origin)), origin, webDir: folder });
const server = serve({ fetch: app.fetch, hostname: '127.0.0.1', port });
const env = { PATH: process.env['PATH'], OWNER_KEY: KEY, PORT: String(port), AGENT_BRAIN_HOME: folder };
const cli = async (...args: string[]) => (await promisify(execFile)(process.execPath, ['--import', 'tsx', fileURLToPath(new URL('../src/cli.ts', import.meta.url)), ...args], { env, cwd: fileURLToPath(new URL('..', import.meta.url)) })).stdout;

let team = '';
const ids = { note: '', mail: '', second: '', crane: '', skylark: '' };
async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const cookie = (await fetch(`${origin}/access/signin`, { method: 'POST', redirect: 'manual', headers: { origin }, body: new URLSearchParams({ key: KEY }) })).headers.get('set-cookie')!.split(';')[0]!;
  return await (await fetch(`${origin}/v1${path}`, { method, headers: { origin, cookie, ...(body !== undefined && !(body instanceof Uint8Array) && { 'content-type': 'application/json' }) }, ...(body !== undefined && { body: body instanceof Uint8Array ? new Uint8Array(body) : JSON.stringify(body) }) })).json() as T;
}
const ask = <T>(method: string, path: string, body?: unknown) => api<T>(method, `/brains/${team}${path}`, body);
/** A question for the owner: whether two things are one. */
const question = async (id: string) => { await db.admin.query(`delete from merges where brain_id = $1`, [team]); await db.admin.query(`insert into merges (brain_id, id, a, b, reason) values ($1, $2, $3, $4, 'alike')`, [team, id, ids.crane, ids.skylark]); };

beforeAll(async () => {
  team = (await api<{ brain: { id: string } }>('POST', '/brains', { name: 'Team', facts: true })).brain.id;
  ids.note = (await ask<{ id: string }>('POST', '/feed', { key: 'cranes', title: 'Cranes', text: 'Kestrel supplies the cranes. Skylark repairs them.' })).id;
  model.say(answer([{ ref: 'E1', name: 'Kestrel' }, { ref: 'E2', name: 'Skylark' }], [{ ref: 'C1', subject: 'E1', text: 'Kestrel supplies the cranes.', quote: 'Kestrel supplies the cranes' }, { ref: 'C2', subject: 'E2', text: 'Skylark repairs the cranes.', quote: 'Skylark repairs them' }]));
  await ask('POST', '/tend');
  const { entities } = await ask<{ entities: { id: string; name: string }[] }>('GET', '/entities');
  ids.crane = entities.find((e) => e.name === 'Kestrel')!.id;
  ids.skylark = entities.find((e) => e.name === 'Skylark')!.id;
  ids.mail = (await ask<{ id: string }>('POST', '/files?name=1.eml', eml(1))).id;
  ids.second = (await ask<{ id: string }>('POST', '/files?name=2.eml', eml(2, 'In-Reply-To: <q1@kestrel>\r\nReferences: <q1@kestrel>\r\n'))).id;
});
afterAll(async () => { server.close(); await db.close(); });

/** `serve` is tried in cli.test.ts, with a server that is a process too. */
const COMMANDS: Record<string, () => Promise<void>> = {
  serve: async () => expect(await cli('--help')).toContain('serve [--host 127.0.0.1]'),
  brains: async () => expect(await cli('brains')).toBe(`${team}  Team, owner\n`),
  create: async () => {
    const out = await cli('create', 'Second', '--purpose', 'Boats', '--domain', 'acme.example');
    const id = /\(([0-9a-f-]{36})\)/.exec(out)![1]!;
    expect(await api('GET', `/brains/${id}/overview`)).toMatchObject({ brain: { name: 'Second', purpose: 'Boats', domains: ['acme.example'] } });
    await api('DELETE', `/brains/${id}`);
  },
  connect: async () => {
    const out = await cli('connect');
    expect(out).toContain(`claude mcp add --transport http brain ${origin}/mcp`);
    expect(out).not.toContain(KEY);
  },
  feed: async () => {
    const [good, missing] = [join(folder, 'gate.md'), join(folder, 'missing.md')];
    await writeFile(good, '# Gate\n\nThe gate opens at nine.');
    expect(await cli('feed', good, '--external')).toMatch(/^added {5}Gate {2}s_/);
    expect(await ask('POST', '/every', { query: 'gate' })).toMatchObject({ total: 1, sources: [{ trust: 'external' }] });
    await expect(cli('feed', missing)).rejects.toMatchObject({ code: 1 });
  },
  rule: async () => {
    const id = (await cli('rule', 'add', 'Boats', '--do', 'Bring mail about boats.', '--when', 'every Friday')).trim();
    expect(await ask('GET', '/rules')).toMatchObject({ rules: [{ id, name: 'Boats', instructions: 'Bring mail about boats.', schedule: 'every Friday' }] });
    expect(await cli('rule', 'remove', id)).toBe('Removed.\n');
    expect(await ask('GET', '/rules')).toEqual({ rules: [] });
  },
  rules: async () => {
    const { id } = await ask<{ id: string }>('POST', '/rules', { name: 'Cranes', instructions: 'Bring mail about cranes.' });
    expect(await cli('rules')).toBe(`${id}  Cranes (every weekday morning)\n    Bring mail about cranes.\n`);
  },
  tend: async () => {
    await ask('POST', '/feed', { key: 'heron', title: 'Heron', text: 'Heron sells boats.' });
    model.next.length = 0;
    model.say((prompt: string) => answer([{ ref: 'E1', name: 'Heron' }], [{ source: /ref="(S\d+)"(?:(?!ref=)[^])*Heron sells/.exec(prompt)?.[1] ?? 'S1', ref: 'C1', subject: 'E1', text: 'Heron sells boats.', quote: 'Heron sells boats' }]));
    expect(await cli('tend')).toMatch(/Took 1 new facts from \d+ sources: 1 new people and things/);
  },
  labels: async () => {
    expect(await cli('labels', 'on')).toContain('Switched on.');
    expect(await ask('GET', '/overview')).toMatchObject({ on: { labels: true } });
    expect(await cli('labels', 'off')).toContain('Switched off.');
    await expect(cli('labels', 'maybe')).rejects.toMatchObject({ code: 1 });
    expect(await ask('GET', '/overview')).toMatchObject({ on: { labels: false } });
  },
  facts: async () => {
    expect(await cli('facts', 'off')).toContain('Switched off.');
    expect(await ask('GET', '/overview')).toMatchObject({ on: { facts: false } });
    expect(await cli('facts', 'on')).toContain('Switched on.');
    expect(await ask('GET', '/overview')).toMatchObject({ on: { facts: true } });
  },
  relabel: async () => {
    await expect(cli('relabel')).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining('switched off') as unknown });
    await ask('POST', '/switches', { labels: true });
    expect(await cli('relabel')).toMatch(/^\d+ sources will be labelled again/);
    await ask('POST', '/switches', { labels: false });
  },
  search: async () => {
    expect(await cli('search', 'Kestrel', 'supplies', 'cranes')).toContain('Kestrel supplies the cranes.');
    for (const at of ['2024', '2020']) await ask('POST', '/feed', { key: at, title: `Plan of ${at}`, text: 'A plan.', at: `${at}-01-01` });
    expect(await cli('search', '--headers', '--oldest', '--before', '2025-01-01')).toMatch(/Plan of 2020[^]*Plan of 2024/);
    await expect(cli('search')).rejects.toMatchObject({ code: 1 });
    await expect(cli('search', 'cranes', '--page', '2')).rejects.toMatchObject({ code: 1 });
  },
  open: async () => {
    expect(await cli('open', ids.note)).toContain('Skylark repairs them.');
    expect(await cli('open', 'Skylark')).toContain('Skylark repairs the cranes.');
    // What did not work is no success, or a script goes on with nothing.
    await expect(cli('open', 'nothing of this name')).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining('Nothing here is called') as unknown });
  },
  gaps: async () => {
    await ask('POST', '/search', { query: 'zebra migration' });
    expect(await cli('gaps')).toBe('1x  zebra migration\n');
  },
  review: async () => {
    await question('m_00000000000000aa');
    expect(await cli('review')).toBe('m_00000000000000aa  [merge] Are "Kestrel" and "Skylark" the same organisation?\n    alike\n');
  },
  approve: async () => {
    await question('m_00000000000000bb');
    expect(await cli('approve', 'm_00000000000000bb')).toBe('Approved.\n');
    expect(await ask('GET', `/open/${ids.skylark}`)).toMatchObject({ entity: { id: ids.crane } });
    await expect(cli('approve', 'm_00000000000000bb')).rejects.toMatchObject({ code: 1, stderr: 'This was already decided.\n' });
    await ask('POST', `/entities/${ids.skylark}/separate`);
  },
  reject: async () => {
    await question('m_00000000000000cc');
    expect(await cli('reject', 'm_00000000000000cc')).toBe('Rejected.\n');
    expect(await ask('GET', `/open/${ids.skylark}`)).toMatchObject({ entity: { id: ids.skylark } });
  },
  fetch: async () => {
    const to = join(folder, 'copy.eml');
    expect(await cli('fetch', ids.mail, to)).toBe(`Wrote ${to}.\n`);
    expect(new Uint8Array(await readFile(to))).toEqual(eml(1));
    await writeFile(to, 'mine');
    await expect(cli('fetch', ids.mail, to)).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining('exists already') as unknown });
    expect(await readFile(to, 'utf8')).toBe('mine');
  },
  export: async () => {
    const to = join(folder, 'pages');
    expect(await cli('export', to)).toMatch(/^Wrote \d+ pages/);
    const pages = (await readdir(to, { recursive: true })).filter((f) => f.endsWith('.md'));
    expect((await Promise.all(pages.map((f) => readFile(join(to, f), 'utf8')))).join('\n')).toContain('Kestrel supplies the cranes.');
  },
  erase: async () => {
    await expect(cli('erase', ids.mail)).rejects.toMatchObject({ code: 1, stdout: expect.stringMatching(/Quote 2[^]*Nothing was removed/) as unknown });
    expect(await ask('GET', `/open/${ids.mail}`)).toMatchObject({ kind: 'source' });
    expect(await cli('erase', ids.mail, '--only')).toContain('Erased it');
    expect(await ask('GET', `/open/${ids.mail}`)).toMatchObject({ error: { code: 'not_found' } });
    expect(await ask('GET', `/open/${ids.second}`)).toMatchObject({ kind: 'source' });
  },
};
it.each(Object.keys(COMMANDS))('the command "%s" does what the help says', (name) => COMMANDS[name]!());
it('names every command in the help when there is none of that name, and fails', async () => {
  const out = await cli('dance').then(() => ({ code: 0, stderr: '' }), (e: { code: number; stderr: string }) => e);
  expect(out.code).toBe(2);
  const named = /It has: (.+)\. See/.exec(out.stderr)?.[1]?.split(', ');
  expect(named?.sort()).toEqual(Object.keys(COMMANDS).sort());
  const help = await cli('--help');
  for (const name of named ?? []) expect(help).toMatch(new RegExp(`(^|\\| )\\s*${name}\\b`, 'm'));
});
