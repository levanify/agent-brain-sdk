#!/usr/bin/env node
/** The command line. `serve` opens the database; everything else talks to the server, like any other client. */
import { randomBytes } from 'node:crypto';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import type { Connecting } from '@agent-access/client';
import { settings } from './config.js';
import { SourceMetadata } from './types.js';
import type { Attached, Brain, FileResult, Gap, ReviewItem, Role, Rule } from './types.js';
import { VERSION } from './version.js';

const set = (() => { try { return settings(); } catch (e) { process.stderr.write(`${(e as Error).message}\n`); process.exit(2); } })();
const OWNER_KEY = join(set.home, 'owner-key');
const say = (s: string) => process.stdout.write(`${s}\n`);

const HELP = `agent-brain ${VERSION}: a brain your team feeds, that any AI agent can ask

Set up
  serve [--host 127.0.0.1]    run the server, the dashboard and the work in the background
  create <name> [--purpose <text>] [--domain <acme.com> ...] [--organization <id>]
  brains                      the brains you can open
  connect                     how to connect Claude, Codex and others

With several brains, add --brain <name or id> to what follows.

Feed
  feed <file or folder> ...   any file: mail, documents, sheets, pictures, archives   [--external]
  rule add <name> --do <instructions> [--when <schedule>]
  rules | rule remove <id>
  tend                        do now what is waiting: read files, and make labels and facts where they are on
  labels on|off               say for each part whom and what it is about    (off until you define a kind of thing)
  facts on|off                write down each fact with its date and source  (off: the dearest, and rarely needed)
  relabel                     put the labels on again, after types or topics have changed

Ask
  search [words] [--history] [--metadata JSON] [--effective-on YYYY-MM-DD]
                 [--by LABEL ...] [--after YYYY-MM-DD] [--before YYYY-MM-DD]
                 [--headers [--oldest] [--page N --snapshot TOKEN]]  list the full scope a page at a time
  --metadata JSON   attach fields on feed, or require exact matches on search
  open <name or id>
  fetch <source id> [file]    the original file, as it was fed
  gaps                        questions it could not answer

Look after
  Share a brain, or delete it, in the dashboard.
  review                      what waits for an owner
  approve <id> | reject <id>
  erase <source id>           remove a source, what it brought, and every fact only they support
                              [--linked] also the mail it came with and the conversation, [--only] not those
  export <folder>             every page as markdown

Settings (environment)
  AGENT_BRAIN_LLM     anthropic/<model>, openai/<model>, claude/<model> (uses the Claude Code sign-in) or command:<program>
                      Search needs no model. Labels and facts do, in the brains where they are on
  AGENT_BRAIN_LABEL   the same, for another model that only makes the labels
  AGENT_BRAIN_EMBED   openai/<model>, optional: adds search by meaning
  AGENT_BRAIN_FILES   where the originals are kept: a folder (default ${join(set.home, 'files')}) or s3://<bucket>/<folder>.
                      For S3 made by others: AGENT_BRAIN_S3_ENDPOINT, AGENT_BRAIN_S3_REGION. Keys as for any AWS tool.
  AGENT_BRAIN_LOCAL_OCR   optional Tesseract language code, such as eng or eng+fra. Uses local OCR first.
  AGENT_DOC_PARSER_URL, AGENT_DOC_PARSER_KEY   an agent-doc-parser service, for scans, pictures, tables and layout.
                      AGENT_DOC_PARSER_LANGUAGES, like "en zh-Hans", for what is in the scans
  AGENT_BRAIN_MAX_FILE_MB   the largest file it takes (default 200)
  AGENT_BRAIN_DB      a folder (default ${join(set.home, 'data')}) or postgres://...
  AGENT_BRAIN_ORIGIN  the address people open, if it is not http://127.0.0.1:4747
  AGENT_ACCESS_URL, AGENT_ACCESS_ID, AGENT_ACCESS_SECRET   people sign in with Agent Access, and can share brains
  HOST_APP_URL, HOST_APP_SECRET                            or they are the people of your own app
  OWNER_KEY                                                or there is only you. Made for you on your own computer.
  AGENT_BRAIN_URL, AGENT_BRAIN_KEY   for the other commands: a server elsewhere, and an agent's key to it. An agent cannot
                                     decide, erase or make a brain. Without them they use the server on this computer.
  AGENT_BRAIN_CALLS_AT_ONCE          model calls at the same time while organising (default 4)
  AGENT_BRAIN_MONTHLY_TOKENS         stop making labels and facts after this many model tokens in a month
  AGENT_BRAIN_CREDITS_PER_MILLION_TOKENS   what "organise now" costs whoever asks for it, if Agent Access runs credits`;

const { values: flags, positionals: args } = parseArgs({
  allowPositionals: true,
  options: {
    by: { type: 'string', multiple: true }, after: { type: 'string' }, before: { type: 'string' }, oldest: { type: 'boolean' },
    metadata: { type: 'string' }, headers: { type: 'boolean' }, page: { type: 'string' }, snapshot: { type: 'string' }, 'effective-on': { type: 'string' },
    name: { type: 'string' }, brain: { type: 'string' }, organization: { type: 'string' }, purpose: { type: 'string' }, domain: { type: 'string', multiple: true }, host: { type: 'string' }, external: { type: 'boolean' }, linked: { type: 'boolean' }, only: { type: 'boolean' },
    do: { type: 'string' }, when: { type: 'string' }, history: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean' },
  },
});
function metadata() {
  if (flags.metadata === undefined) return undefined;
  return SourceMetadata.parse(JSON.parse(flags.metadata));
}
const HOST = flags.host ?? set.host;
const LOCAL = `http://${HOST === '0.0.0.0' ? '127.0.0.1' : HOST === '::1' ? '[::1]' : HOST}:${set.port}`;
const ORIGIN = set.origin ?? LOCAL;

/**
 * How to reach the server, and as whom. With a key, as an agent. Without one, as the owner of this computer's brains,
 * who signs in with the owner key as in a browser.
 */
interface Session { url: string; headers: Record<string, string> }
let session: Promise<Session> | undefined;
const signIn = (): Promise<Session> => (session ??= (async () => {
  const url = set.url ?? LOCAL;
  if (set.key) return { url, headers: { authorization: `Bearer ${set.key}` } };
  // The owner key opens everything here, so it is never sent to a server elsewhere.
  const key = set.url ? '' : set.people.OWNER_KEY ?? (await readFile(OWNER_KEY, 'utf8').catch(() => '')).trim();
  if (!key) throw new Error('No key. Run `agent-brain serve` on this computer first, or set both AGENT_BRAIN_URL and AGENT_BRAIN_KEY to use a server elsewhere.');
  const res = await reach(url, '/access/signin', { method: 'POST', redirect: 'manual', headers: { origin: ORIGIN }, body: new URLSearchParams({ key }) });
  const cookie = res.headers.get('set-cookie')?.split(';')[0];
  if (!cookie) throw new Error(`The server at ${url} does not take the owner key of this computer. If it is not yours alone, set AGENT_BRAIN_KEY to an agent's key.`);
  return { url, headers: { origin: ORIGIN, cookie } };
})());
const reach = (url: string, path: string, init: RequestInit): Promise<Response> =>
  fetch(`${url}${path}`, init).catch(() => { throw new Error(`No server answers at ${url}. Start it with \`agent-brain serve\`.`); });
async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const { url, headers } = await signIn();
  const bytes = body instanceof Uint8Array;
  const fields = bytes ? metadata() : undefined;
  const fileHeaders = fields ? { 'X-Brain-Metadata': JSON.stringify(fields).replace(/[^\x20-\x7E]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')) } : {};
  const res = await reach(url, `/v1${path}`, { method, headers: { ...headers, ...fileHeaders, ...(body !== undefined && !bytes ? { 'content-type': 'application/json' } : {}) }, ...(body !== undefined ? { body: bytes ? new Uint8Array(body) : JSON.stringify(body) } : {}) });
  const out = await res.json().catch(() => ({})) as T & { error?: { message: string } | string };
  if (!res.ok) throw new Error(typeof out.error === 'object' ? out.error.message : res.status === 401 ? 'This key is not valid. Connect again for a new one.' : `The server answered ${res.status}.`);
  return out;
}
type Listed = Brain & { role: Role };
const brains = async () => (await call<{ brains: Listed[] }>('GET', '/brains')).brains;
const line = (b: Listed) => `${b.id}  ${b.name}, ${b.role}`;
let chosen: Promise<string> | undefined;
/** The brain that is meant. */
const brain = (): Promise<string> => (chosen ??= (async () => {
  const all = await brains();
  const asked = flags.brain?.toLowerCase();
  const found = asked ? all.filter((b) => b.id === asked || b.name.toLowerCase() === asked) : all;
  if (found.length === 1) return found[0]!.id;
  if (!all.length) throw new Error('There is no brain yet. Make one with `agent-brain create "Emerging tech"`.');
  throw new Error(`Say which brain with --brain:\n${(found.length ? found : all).map(line).join('\n')}`);
})());
/** Something in that brain. */
const ask = async <T>(method: string, path: string, body?: unknown): Promise<T> => call<T>(method, `/brains/${await brain()}${path}`, body);
const want = (value: string | undefined, what: string): string => { if (!value?.trim()) throw new Error(`Say ${what}. See \`agent-brain --help\`.`); return value; };

async function files(path: string): Promise<{ path: string; name: string }[]> {
  const root = resolve(path);
  if (!(await stat(root)).isDirectory()) return [{ path: root, name: root.split(sep).at(-1)! }];
  return (await readdir(root, { recursive: true, withFileTypes: true }))
    .filter((e) => e.isFile() && !/^(?:\.|~\$|Thumbs\.db$)/.test(e.name) && !e.parentPath.split(sep).some((p) => p === 'node_modules' || (p.startsWith('.') && p.length > 1)))
    .map((e) => join(e.parentPath, e.name)).sort().map((p) => ({ path: p, name: relative(root, p).split(sep).join('/') }));
}

async function flip(what: 'labels' | 'facts'): Promise<void> {
  if (args[1] !== 'on' && args[1] !== 'off') throw new Error(`Say \`${what} on\` or \`${what} off\`.`);
  await ask('POST', '/switches', { [what]: args[1] === 'on' });
  say(args[1] === 'on' ? 'Switched on. What is already here is read too: now with `agent-brain tend`, or by the server in the next minutes.' : 'Switched off. What was made stays.');
}

const COMMANDS: Record<string, () => Promise<void>> = {
  async serve() {
    // A client lookup should not initialize the database, parsers or server runtime.
    const { readPeople } = await import('@agent-access/client');
    const { serve } = await import('@hono/node-server');
    const { localOcr } = await import('./core/ocr.js');
    const { docParser } = await import('@agent-doc-parser/client');
    const { openDb } = await import('./core/db.js');
    const { filesFrom } = await import('./core/files.js');
    const { embedderFrom, organiserFrom } = await import('./core/models.js');
    const { createApp, projectOf } = await import('./server/http.js');
    const { startWorker } = await import('./server/worker.js');
    const key = await ownerKey();
    const people = readPeople({ ...set.people, ...(key ? { OWNER_KEY: key } : {}) }, projectOf(ORIGIN));
    const models = { organiser: organiserFrom(set.organiser), labeller: organiserFrom(set.labeller), embedder: embedderFrom(set.embedder), files: filesFrom(set.files, set.s3), parser: set.localOcr ? localOcr(set.localOcr) : set.parser && docParser(set.parser), monthlyTokenLimit: set.monthlyTokenLimit, callsAtOnce: set.callsAtOnce };
    const log = (m: string) => process.stderr.write(`${new Date().toISOString()} ${m}\n`);
    const db = await openDb(set.db, { pool: set.dbPool });
    const ending = new AbortController();
    const app = await createApp({ signal: ending.signal, db, models, people, creditsPerMillionTokens: set.creditsPerMillionTokens, maxFileBytes: set.maxFileBytes, origin: ORIGIN, webDir: join(dirname(fileURLToPath(import.meta.url)), '..', 'web'), log });
    const server = serve({ fetch: app.fetch, hostname: HOST, port: set.port }, () => {
      say(`Brain server on ${ORIGIN}${key ? `\n  owner key  ${key}   (to sign in, kept in ${OWNER_KEY})` : ''}\n  agents     ${ORIGIN}/mcp\n  model      ${models.organiser?.name ?? models.labeller?.name ?? 'none: everything can be searched. For labels or facts, set AGENT_BRAIN_LLM.'}${models.labeller && models.organiser ? `\n  labels     ${models.labeller.name}` : ''}\n  originals  ${models.files.name}\n  parser     ${set.localOcr ? 'local OCR ' + set.localOcr : set.parser?.url ?? 'none: scans and pictures are kept, without their text. Set AGENT_DOC_PARSER_URL.'}`);
    });
    const stopWorker = startWorker(db, models, log);
    let stopping = false;
    const stop = async () => {
      if (stopping) return;
      stopping = true;
      // Docker kills it after ten seconds. What is open gets three, and "recorded" takes five at most.
      const answered = new Promise<void>((done) => { server.close(() => { done(); }); });
      ending.abort();
      await Promise.race([Promise.all([answered, stopWorker()]), new Promise((done) => { setTimeout(done, 3000); })]);
      if ('closeAllConnections' in server) server.closeAllConnections();
      await people.recorded();
      await db.close();
      process.exit(0);
    };
    for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { void stop(); });
  },
  async brains() { say((await brains()).map(line).join('\n') || 'No brain yet. Make one with `agent-brain create "Emerging tech"`.'); },
  async create() {
    const { brain } = await call<{ brain: Brain }>('POST', '/brains', { name: want(args[1], 'what to call the brain, like "Emerging tech"'), purpose: flags.purpose, domains: flags.domain, organization: flags.organization });
    say(`Made the brain "${brain.name}" (${brain.id}).`);
    if (!flags.domain?.length) say('Tip: with --domain your-company.com, mail from anyone else is marked as coming from outside.');
  },
  async connect() {
    const { address, key, page } = set.key ? { address: `${(await signIn()).url}/mcp`, key: set.key, page: null } : await call<Connecting>('GET', '/connecting');
    say(`${key ? `In your shell profile:
  export AGENT_BRAIN_URL=${address.replace(/\/mcp$/, '')}
  export AGENT_BRAIN_KEY=${key}

` : ''}Claude Code
  claude mcp add --transport http brain ${address} --header "Authorization: Bearer $AGENT_BRAIN_KEY"
  or, with the feeding and asking skills:  claude --plugin-dir ${resolve(dirname(fileURLToPath(import.meta.url)), '..', 'plugin')}
Codex
  codex mcp add brain --url ${address} --bearer-token-env-var AGENT_BRAIN_KEY
Antigravity
  agy mcp add -t http --header "Authorization: Bearer $AGENT_BRAIN_KEY" brain ${address}
Claude Agent SDK, or any harness that takes MCP servers
  mcpServers: { brain: { type: "http", url: "${address}", headers: { Authorization: \`Bearer \${key}\` } } }

That is every brain you can open. For one alone, add its id: ${address}/<id>${page ? `\nYour agents: ${page}` : ''}`);
  },
  async feed() {
    if (!args[1]) throw new Error('Say what to feed: files or folders.');
    let failed = 0;
    for (const path of args.slice(1)) {
      for (const f of await files(path)) {
        try {
          const q = new URLSearchParams({ name: f.name, ...(flags.external ? { external: 'true' } : {}) });
          told(await ask<FileResult>('POST', `/files?${q.toString()}`, await readFile(f.path)));
        } catch (e) { failed++; say(`failed    ${f.name}: ${(e as Error).message}`); }
      }
    }
    if (failed) process.exitCode = 1;
  },
  async tend() {
    const r = await ask<{ read: number; screened: number; notRead: string | null; labelled: { sources: number } | null; organised: { sources: number; claims: number; entities: number } | null; skillsProposed: number }>('POST', '/tend');
    if (r.read) say(`Read ${r.read} files.`);
    if (r.screened) say(`Looked at ${r.screened} mails with your filter.`);
    if (r.notRead) say(`Files are still waiting for the document parser: ${r.notRead}`);
    if (r.labelled) say(`Labelled ${r.labelled.sources} sources.`);
    if (r.organised) say(`Took ${r.organised.claims} new facts from ${r.organised.sources} sources: ${r.organised.entities} new people and things, ${r.skillsProposed} skills proposed.`);
    if (!r.labelled && !r.organised) say('No labels or facts were made: they are switched off here, no model is set, or it is already being done. Everything can be searched.');
  },
  async labels() { await flip('labels'); },
  async facts() { await flip('facts'); },
  async relabel() { const { sources } = await ask<{ sources: number }>('POST', '/relabel'); say(`${sources} sources will be labelled again. Do it now with \`agent-brain tend\`, or leave it to the server.`); },
  async search() {
    const query = args.slice(1).join(' ');
    const fields = metadata();
    if (!query && !fields && !flags.by && !flags.after && !flags.before && !flags.headers && !flags['effective-on']) throw new Error('Give words or filters.');
    if ((flags.page || flags.snapshot || flags.oldest) && !flags.headers) throw new Error('Use --headers to page through a review.');
    say(await tool('search', { query, history: flags.history, metadata: fields, effectiveOn: flags['effective-on'],
      by: flags.by, after: flags.after, before: flags.before, order: flags.oldest ? 'oldest' : undefined,
      all: flags.headers, metadataOnly: flags.headers, page: flags.page ? Number(flags.page) : undefined, snapshot: flags.snapshot }));
  },
  async open() { say(await tool('open', { id: want(args.slice(1).join(' '), 'a name or an id') })); },
  async gaps() { for (const g of (await ask<{ gaps: Gap[] }>('GET', '/gaps')).gaps) say(`${g.times}x  ${g.question}`); },
  async rules() { for (const r of (await ask<{ rules: Rule[] }>('GET', '/rules')).rules) say(`${r.id}  ${r.name} (${r.schedule})\n    ${r.instructions}`); },
  async rule() {
    if (args[1] === 'add') say((await ask<{ id: string }>('POST', '/rules', { name: want(args[2], 'a name for the rule'), instructions: want(flags.do, 'what to look for with --do'), schedule: flags.when })).id);
    else if (args[1] === 'remove') { await ask('DELETE', `/rules/${want(args[2], 'which rule')}`); say('Removed.'); } else throw new Error('Use `rule add` or `rule remove`.');
  },
  async review() {
    const { items } = await ask<{ items: ReviewItem[] }>('GET', '/review');
    say(items.length ? items.map((i) => `${i.id}  [${i.kind}] ${i.title}\n${i.detail.replace(/^/gm, '    ')}`).join('\n\n') : 'Nothing is waiting.');
  },
  async approve() { await ask('POST', '/review', { id: want(args[1], 'which one'), approve: true }); say('Approved.'); },
  async reject() { await ask('POST', '/review', { id: want(args[1], 'which one'), approve: false }); say('Rejected.'); },
  async fetch() {
    const id = want(args[1], 'which source');
    const { url, headers } = await signIn();
    const res = await reach(url, `/v1/brains/${await brain()}/sources/${id}/file`, { headers });
    if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: { message: string } } | null)?.error?.message ?? `The server answered ${res.status}.`);
    // The name was chosen by whoever sent the file: only its last part, and nothing here is overwritten.
    const name = decodeURIComponent(/filename\*=UTF-8''([^;]+)/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? id).split(/[\\/]/).at(-1)!.replace(/^\.+/, '') || id;
    const to = resolve(args[2] ?? name);
    await writeFile(to, new Uint8Array(await res.arrayBuffer()), { flag: 'wx' }).catch((e: NodeJS.ErrnoException) => { throw e.code === 'EEXIST' ? new Error(`${to} exists already. Name another file: agent-brain fetch ${id} <file>`) : e; });
    say(`Wrote ${to}.`);
  },
  async erase() {
    const id = want(args[1], 'which source');
    const { brought, around } = await ask<{ brought: Attached[]; around: Attached[] }>('GET', `/sources/${id}/linked`);
    if (around.length && !flags.linked && !flags.only) {
      say(`Linked to it are ${around.length} more: the mail it came with, or the rest of its conversation.\n${around.slice(0, 20).map((a) => `  ${a.id}  ${a.title}`).join('\n')}${around.length > 20 ? '\n  ...' : ''}\nNothing was removed. Say --linked to remove them all, or --only for this one${brought.length ? ` and the ${brought.length} files it brought` : ''}.`);
      process.exitCode = 1;
      return;
    }
    const r = await ask<{ sources: string[]; claims: string[]; skills: string[] }>('DELETE', `/sources/${id}?linked=${flags.only ? 'false' : 'true'}`);
    say(`Erased ${r.sources.length === 1 ? 'it' : `${r.sources.length} sources`}, with ${r.claims.length} claims only it supported${r.skills.length ? ` and ${r.skills.length} skills suspended` : ''}. It will not be taken back.`);
  },
  async export() {
    const to = resolve(want(args[1], 'a folder to write to'));
    const { files: pages } = await ask<{ files: { path: string; text: string }[] }>('GET', '/export');
    for (const p of pages) { const path = join(to, p.path); await mkdir(dirname(path), { recursive: true }); await writeFile(path, p.text); }
    say(`Wrote ${pages.length} pages to ${to}.`);
  },
};

/** What became of a file, and below it of everything inside. */
function told(r: FileResult, depth = 0): void {
  say(`${r.status.replace('_', ' ').padEnd(9)} ${'  '.repeat(depth)}${r.title}${r.id ? `  ${r.id}` : ''}${r.status === 'left_out' ? `  (${r.reason})` : ''}${r.unread ? `  (${r.unread})` : ''}`);
  for (const inside of r.inside) told(inside, depth + 1);
}

/** Show exactly what an agent would see. */
async function tool(name: string, input: object): Promise<string> {
  const { url } = await signIn();
  const key = set.key ?? (await call<Connecting>('GET', '/connecting')).key;
  const res = await reach(url, `/mcp/${await brain()}`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: input } }) });
  const raw = await res.text();
  const reply = JSON.parse(raw.startsWith('{') ? raw : /^data: (.+)$/m.exec(raw)?.[1] ?? '{}') as { result?: { content: { text: string }[]; isError?: boolean }; error?: { message: string } | string };
  if (!reply.result) throw new Error(typeof reply.error === 'object' ? reply.error.message : `The server answered ${res.status}.`);
  const text = reply.result.content.map((c) => c.text).join('\n').replace(/<\/?agent-brain>\n?/g, '');
  if (reply.result.isError) throw new Error(text);
  return text;
}

/** Alone on this computer it starts without any setting: a key is made once, and kept beside the brains. */
async function ownerKey(): Promise<string | null> {
  if (Object.keys(set.people).length || !['127.0.0.1', 'localhost', '::1'].includes(HOST)) return null;
  await mkdir(set.home, { recursive: true, mode: 0o700 });
  // Fails if there is one already, which is then used.
  await writeFile(OWNER_KEY, `${randomBytes(24).toString('base64url')}\n`, { mode: 0o600, flag: 'wx' }).catch((e: NodeJS.ErrnoException) => { if (e.code !== 'EEXIST') throw e; });
  return (await readFile(OWNER_KEY, 'utf8')).trim();
}

if (flags.version) say(VERSION);
else if (flags.help || !args[0]) say(HELP);
else {
  const run = Object.hasOwn(COMMANDS, args[0]) ? COMMANDS[args[0]] : undefined;
  if (!run) { process.stderr.write(`There is no command "${args[0]}". It has: ${Object.keys(COMMANDS).join(', ')}. See \`agent-brain --help\`.\n`); process.exitCode = 2; }
  else await run().catch((e: Error) => { process.stderr.write(`${e.message}\n`); process.exitCode = 1; });
}
