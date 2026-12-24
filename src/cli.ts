#!/usr/bin/env node
/** The command line. `init` and `serve` open the database; everything else talks to the server, like any other client. */
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { serve } from '@hono/node-server';
import { settings } from './config.js';
import { createBrain } from './core/accounts.js';
import { openDb } from './core/db.js';
import { embedderFrom, organiserFrom } from './core/models.js';
import { READABLE } from './core/read.js';
import { createApp } from './server/http.js';
import { startWorker } from './server/worker.js';
import type { FeedResult, Gap, ReviewItem, Rule } from './types.js';
import { VERSION } from './version.js';

const set = (() => { try { return settings(); } catch (e) { process.stderr.write(`${(e as Error).message}\n`); process.exit(2); } })();
const CONFIG = join(set.home, 'config.json');
const say = (s: string) => process.stdout.write(`${s}\n`);

const HELP = `agent-brain ${VERSION}: a brain your team feeds, that any AI agent can ask

Set up
  init <slug> --name <name> --as <your name> [--purpose <text>] [--domain <acme.com> ...]
                              make a brain and your owner key
  serve [--host 127.0.0.1]    run the server, the dashboard and the background organiser
  connect                     how to connect Claude, Codex and others

Feed
  feed <file or folder> ...   ${READABLE.join(' ')}   [--external]
  rule add <name> --do <instructions> [--when <schedule>]
  rules | rule remove <id>
  tend                        organise what is new now, and look for skills

Ask
  search <words> [--history]
  open <name or id>
  gaps                        questions it could not answer

Look after
  review                      what waits for an owner
  approve <id> | reject <id>
  erase <source id>           remove a source and everything only it supports
  member add <name> --role reader|editor|owner
  members | member remove <id>
  export <folder>             every page as markdown

Settings (environment)
  AGENT_BRAIN_LLM     anthropic/<model>, openai/<model>, claude/<model> (uses the Claude Code sign-in) or command:<program>
  AGENT_BRAIN_EMBED   openai/<model>, optional: adds search by meaning
  AGENT_BRAIN_DB      a folder (default ${join(set.home, 'data')}) or postgres://...
  AGENT_BRAIN_URL, AGENT_BRAIN_KEY   which server and key the other commands use
  AGENT_BRAIN_CALLS_AT_ONCE          model calls at the same time while organising (default 4)
  AGENT_BRAIN_MONTHLY_TOKENS         stop organising after this many model tokens in a month`;

const { values: flags, positionals: args } = parseArgs({
  allowPositionals: true,
  options: {
    name: { type: 'string' }, as: { type: 'string' }, purpose: { type: 'string' }, domain: { type: 'string', multiple: true }, host: { type: 'string' }, external: { type: 'boolean' },
    do: { type: 'string' }, when: { type: 'string' }, history: { type: 'boolean' }, role: { type: 'string' }, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean' },
  },
});

interface Config { url?: string; key?: string }
const config = async (): Promise<Config> => JSON.parse(await readFile(CONFIG, 'utf8').catch(() => '{}')) as Config;
async function target(): Promise<{ url: string; key: string }> {
  const c = await config();
  const key = set.key ?? c.key;
  if (!key) throw new Error('No key yet. Run `agent-brain init`, or set AGENT_BRAIN_URL and AGENT_BRAIN_KEY.');
  return { url: (set.url ?? c.url ?? `http://127.0.0.1:${set.port}`).replace(/\/$/, ''), key };
}
async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const { url, key } = await target();
  const bytes = body instanceof Uint8Array;
  const res = await fetch(`${url}${path}`, { method, headers: { authorization: `Bearer ${key}`, ...(body !== undefined && !bytes ? { 'content-type': 'application/json' } : {}) }, ...(body !== undefined ? { body: bytes ? new Uint8Array(body) : JSON.stringify(body) } : {}) })
    .catch(() => { throw new Error(`No server answers at ${url}. Start it with \`agent-brain serve\`.`); });
  const out = await res.json().catch(() => ({})) as T & { error?: { message: string } };
  if (!res.ok) throw new Error(out.error?.message ?? `The server answered ${res.status}.`);
  return out;
}
const want = (value: string | undefined, what: string): string => { if (!value?.trim()) throw new Error(`Say ${what}. See \`agent-brain --help\`.`); return value; };

async function files(path: string): Promise<{ path: string; name: string }[]> {
  const root = resolve(path);
  if (!(await stat(root)).isDirectory()) return [{ path: root, name: root.split(sep).at(-1)! }];
  return (await readdir(root, { recursive: true, withFileTypes: true }))
    .filter((e) => e.isFile() && READABLE.includes(extname(e.name).toLowerCase()) && !e.parentPath.split(sep).some((p) => p === 'node_modules' || (p.startsWith('.') && p.length > 1)))
    .map((e) => join(e.parentPath, e.name)).sort().map((p) => ({ path: p, name: relative(root, p).split(sep).join('/') }));
}

const COMMANDS: Record<string, () => Promise<void>> = {
  async init() {
    const slug = want(args[1], 'a short name for the brain, like emerging-tech');
    const db = await openDb(set.db, { pool: set.dbPool });
    try {
      const { brain, key } = await createBrain(db, { slug, name: flags.name ?? slug, purpose: flags.purpose, domains: flags.domain }, want(flags.as, 'who you are with --as "Your Name"'));
      await mkdir(set.home, { recursive: true, mode: 0o700 });
      const first = !(await config()).key;
      if (first) await writeFile(CONFIG, JSON.stringify({ url: `http://127.0.0.1:${set.port}`, key }, null, 2), { mode: 0o600 });
      say(`Made the brain "${brain.name}".\n\nYour owner key, shown once:\n  ${key}\n${first ? `\nSaved in ${CONFIG} for this command line.` : `\n${CONFIG} still points at your first brain. Set AGENT_BRAIN_KEY to use this one.`}\nNext: agent-brain serve`);
      if (!flags.domain?.length) say('Tip: with --domain your-company.com, mail from anyone else is marked as coming from outside.');
    } finally { await db.close(); }
  },
  async serve() {
    const host = flags.host ?? set.host;
    const origin = set.origin ?? `http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${set.port}`;
    const models = { organiser: organiserFrom(set.organiser), embedder: embedderFrom(set.embedder), monthlyTokenLimit: set.monthlyTokenLimit, callsAtOnce: set.callsAtOnce };
    const log = (m: string) => process.stderr.write(`${new Date().toISOString()} ${m}\n`);
    const db = await openDb(set.db, { pool: set.dbPool });
    const app = await createApp({ db, models, origin, webDir: join(dirname(fileURLToPath(import.meta.url)), '..', 'web'), log });
    const server = serve({ fetch: app.fetch, hostname: host, port: set.port }, () => {
      say(`Brain server on ${origin}\n  dashboard  ${origin}/\n  agents     ${origin}/mcp\n  organiser  ${models.organiser?.name ?? 'none: what you feed is searchable, but not organised. Set AGENT_BRAIN_LLM.'}`);
    });
    const stopWorker = startWorker(db, models, log);
    let stopping = false;
    const stop = async () => {
      if (stopping) return;
      stopping = true;
      server.close();
      await stopWorker();
      await db.close();
      process.exit(0);
    };
    for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { void stop(); });
  },
  async connect() {
    const { url } = await target();
    say(`Give each person their own key (\`agent-brain member add\`), then in their shell profile:
  export AGENT_BRAIN_URL=${url}
  export AGENT_BRAIN_KEY=ab_...

Claude Code
  claude mcp add --transport http brain ${url}/mcp --header "Authorization: Bearer $AGENT_BRAIN_KEY"
  or, with the feeding and asking skills:  claude --plugin-dir ${resolve(dirname(fileURLToPath(import.meta.url)), '..', 'plugin')}
Codex
  codex mcp add brain --url ${url}/mcp --bearer-token-env-var AGENT_BRAIN_KEY
Antigravity
  agy mcp add -t http --header "Authorization: Bearer $AGENT_BRAIN_KEY" brain ${url}/mcp
Claude Agent SDK, or any harness that takes MCP servers
  mcpServers: { brain: { type: "http", url: "${url}/mcp", headers: { Authorization: \`Bearer \${key}\` } } }`);
  },
  async feed() {
    if (!args[1]) throw new Error('Say what to feed: files or folders.');
    let failed = 0;
    for (const path of args.slice(1)) {
      for (const f of await files(path)) {
        try {
          const q = new URLSearchParams({ name: f.name, ...(flags.external ? { external: 'true' } : {}) });
          const r = await call<FeedResult & { title: string }>('POST', `/v1/files?${q.toString()}`, await readFile(f.path));
          say(`${r.status.padEnd(9)} ${r.title}${r.id ? `  ${r.id}` : ''}`);
        } catch (e) { failed++; say(`failed    ${f.name}: ${(e as Error).message}`); }
      }
    }
    if (failed) process.exitCode = 1;
  },
  async tend() {
    const r = await call<{ organised: { sources: number; claims: number; entities: number } | null; skillsProposed: number }>('POST', '/v1/tend');
    say(r.organised ? `Organised ${r.organised.sources} sources: ${r.organised.claims} new claims, ${r.organised.entities} new people and things, ${r.skillsProposed} skills proposed.` : 'Nothing was organised: no model is set, or it is already being done.');
  },
  async search() { say(await tool('search', { query: want(args.slice(1).join(' '), 'what to look for'), history: flags.history ?? false })); },
  async open() { say(await tool('open', { id: want(args.slice(1).join(' '), 'a name or an id') })); },
  async gaps() { for (const g of (await call<{ gaps: Gap[] }>('GET', '/v1/gaps')).gaps) say(`${g.times}x  ${g.question}`); },
  async rules() { for (const r of (await call<{ rules: Rule[] }>('GET', '/v1/rules')).rules) say(`${r.id}  ${r.name} (${r.schedule})\n    ${r.instructions}`); },
  async rule() {
    if (args[1] === 'add') say((await call<{ id: string }>('POST', '/v1/rules', { name: want(args[2], 'a name for the rule'), instructions: want(flags.do, 'what to look for with --do'), schedule: flags.when })).id);
    else if (args[1] === 'remove') { await call('DELETE', `/v1/rules/${want(args[2], 'which rule')}`); say('Removed.'); } else throw new Error('Use `rule add` or `rule remove`.');
  },
  async review() {
    const { items } = await call<{ items: ReviewItem[] }>('GET', '/v1/review');
    say(items.length ? items.map((i) => `${i.id}  [${i.kind}] ${i.title}\n${i.detail.replace(/^/gm, '    ')}`).join('\n\n') : 'Nothing is waiting.');
  },
  async approve() { await call('POST', '/v1/review', { id: want(args[1], 'which one'), approve: true }); say('Approved.'); },
  async reject() { await call('POST', '/v1/review', { id: want(args[1], 'which one'), approve: false }); say('Rejected.'); },
  async erase() { const r = await call<{ claims: string[]; skills: string[] }>('DELETE', `/v1/sources/${want(args[1], 'which source')}`); say(`Erased, with ${r.claims.length} claims only it supported${r.skills.length ? ` and ${r.skills.length} skills suspended` : ''}. It will not be taken back.`); },
  async members() { for (const m of (await call<{ members: { id: string; name: string; role: string; lastSeenAt: string | null }[] }>('GET', '/v1/members')).members) say(`${m.id}  ${m.name}, ${m.role}, last seen ${m.lastSeenAt ?? 'never'}`); },
  async member() {
    if (args[1] === 'add') { const r = await call<{ key: string }>('POST', '/v1/members', { name: want(args[2], 'their name'), role: flags.role ?? 'reader' }); say(`Their key, shown once:\n  ${r.key}`); }
    else if (args[1] === 'remove') { await call('DELETE', `/v1/members/${want(args[2], 'which member')}`); say('Removed. Their keys no longer work.'); } else throw new Error('Use `member add` or `member remove`.');
  },
  async export() {
    const to = resolve(want(args[1], 'a folder to write to'));
    const { files: pages } = await call<{ files: { path: string; text: string }[] }>('GET', '/v1/export');
    for (const p of pages) { const path = join(to, p.path); await mkdir(dirname(path), { recursive: true }); await writeFile(path, p.text); }
    say(`Wrote ${pages.length} pages to ${to}.`);
  },
};

/** Show exactly what an agent would see. */
async function tool(name: string, input: object): Promise<string> {
  const { url, key } = await target();
  const res = await fetch(`${url}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: input } }) })
    .catch(() => { throw new Error(`No server answers at ${url}. Start it with \`agent-brain serve\`.`); });
  const raw = await res.text();
  const reply = JSON.parse(raw.startsWith('{') ? raw : /^data: (.+)$/m.exec(raw)?.[1] ?? '{}') as { result?: { content: { text: string }[] }; error?: { message: string } | string };
  if (!reply.result) throw new Error(typeof reply.error === 'object' ? reply.error.message : `The server answered ${res.status}.`);
  return reply.result.content.map((c) => c.text).join('\n').replace(/<\/?agent-brain>\n?/g, '');
}

if (flags.version) say(VERSION);
else if (flags.help || !args[0]) say(HELP);
else {
  const run = Object.hasOwn(COMMANDS, args[0]) ? COMMANDS[args[0]] : undefined;
  if (!run) { process.stderr.write(`There is no command "${args[0]}". See \`agent-brain --help\`.\n`); process.exitCode = 2; }
  else await run().catch((e: Error) => { process.stderr.write(`${e.message}\n`); process.exitCode = 1; });
}
