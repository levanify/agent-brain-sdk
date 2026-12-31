/** Every command but `serve`. They talk to the server, like any other client. */
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Connecting } from '@agent-access/client';
import { Console, Effect, Schema } from 'effect';
import type { Settings } from '../config.js';
import type { Attached, Brain, FileResult, Gap, ReviewItem, Rule } from '../types.js';
import { attempt, type CommandFailed, Existing, failed, line, Remote, why } from './remote.js';
import type { Typed } from './words.js';

const say = Console.log;
/** What the program ends with, if everything went well. */
const FINE = 0, NOT_ALL = 1;
type Command = Effect.Effect<number, CommandFailed, Remote>;
const saying = <E, R>(text: Effect.Effect<string, E, R>) => Effect.as(Effect.flatMap(text, say), FINE);
const want = (value: string | undefined, what: string) => (value?.trim() ? Effect.succeed(value) : Effect.fail(failed(`Say ${what}. See \`agent-brain --help\`.`)));

const files = Effect.fnUntraced(function* (path: string) {
  const root = resolve(path);
  if (!(yield* attempt(() => stat(root))).isDirectory()) return [{ path: root, name: root.split(sep).at(-1) ?? root }];
  return (yield* attempt(() => readdir(root, { recursive: true, withFileTypes: true })))
    .filter((e) => e.isFile() && !/^(?:\.|~\$|Thumbs\.db$)/.test(e.name) && !e.parentPath.split(sep).some((p) => p === 'node_modules' || (p.startsWith('.') && p.length > 1)))
    .map((e) => join(e.parentPath, e.name)).sort().map((p) => ({ path: p, name: relative(root, p).split(sep).join('/') }));
});
/** What became of a file, and below it of everything inside. */
const told = (r: FileResult, depth = 0): string[] => [
  `${r.status.replace('_', ' ').padEnd(9)} ${'  '.repeat(depth)}${r.title}${r.id ? `  ${r.id}` : ''}${r.status === 'left_out' ? `  (${r.reason})` : ''}${r.unread ? `  (${r.unread})` : ''}`,
  ...r.inside.flatMap((inside) => told(inside, depth + 1)),
];
/** A header holds plain letters only. */
const inHeader = (fields: object) => JSON.stringify(fields).replace(/[^\x20-\x7E]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

export function commandsOf(set: Settings, { values: flags, positionals: args }: Typed) {
  const [, first, second] = args;
  const rest = args.slice(1);
  const flip = (what: 'labels' | 'facts'): Command => Effect.gen(function* () {
    if (first !== 'on' && first !== 'off') return yield* failed(`Say \`${what} on\` or \`${what} off\`.`);
    yield* (yield* Remote).ask('POST', '/switches', { [what]: first === 'on' });
    yield* say(first === 'on' ? 'Switched on. What is already here is read too: now with `agent-brain tend`, or by the server in the next minutes.' : 'Switched off. What was made stays.');
    return FINE;
  });
  const decide = (approve: boolean): Command => Effect.gen(function* () {
    const id = yield* want(first, 'which one');
    yield* (yield* Remote).ask('POST', '/review', { id, approve });
    yield* say(approve ? 'Approved.' : 'Rejected.');
    return FINE;
  });
  return {
    brains: saying(Effect.map(Effect.flatMap(Remote, ({ brains }) => brains), (all) => all.map(line).join('\n') || 'No brain yet. Make one with `agent-brain create "Emerging tech"`.')),
    create: Effect.gen(function* () {
      const name = yield* want(first, 'what to call the brain, like "Emerging tech"');
      const { brain } = yield* (yield* Remote).call<{ brain: Brain }>('POST', '/brains', { name, purpose: flags.purpose, domains: flags.domain, organization: flags.organization });
      yield* say(`Made the brain "${brain.name}" (${brain.id}).`);
      if (!flags.domain?.length) yield* say('Tip: with --domain your-company.com, mail from anyone else is marked as coming from outside.');
      return FINE;
    }),
    connect: saying(Effect.gen(function* () {
      const { signIn, call } = yield* Remote;
      const { address, key, page } = set.key ? { address: `${(yield* signIn).url}/mcp`, key: set.key, page: null } : yield* call<Connecting>('GET', '/connecting');
      return `${key ? `In your shell profile:
  export AGENT_BRAIN_URL=${address.replace(/\/mcp$/, '')}
  export AGENT_BRAIN_KEY=${key}

` : ''}Claude Code
  claude mcp add --transport http brain ${address} --header "Authorization: Bearer $AGENT_BRAIN_KEY"
  or, with the feeding and asking skills:  claude --plugin-dir ${resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'plugin')}
Codex
  codex mcp add brain --url ${address} --bearer-token-env-var AGENT_BRAIN_KEY
Antigravity
  agy mcp add -t http --header "Authorization: Bearer $AGENT_BRAIN_KEY" brain ${address}
Claude Agent SDK, or any harness that takes MCP servers
  mcpServers: { brain: { type: "http", url: "${address}", headers: { Authorization: \`Bearer \${key}\` } } }

That is every brain you can open. For one alone, add its id: ${address}/<id>${page ? `\nYour agents: ${page}` : ''}`;
    })),
    feed: Effect.gen(function* () {
      if (!first) return yield* failed('Say what to feed: files or folders.');
      const { send, answer, inBrain, metadata } = yield* Remote;
      let end = FINE;
      for (const path of rest) {
        for (const f of yield* files(path)) {
          yield* Effect.gen(function* () {
            const q = new URLSearchParams({ name: f.name, ...(flags.external && { external: 'true' }) });
            const bytes = yield* attempt(() => readFile(f.path));
            const fields = yield* metadata;
            const res = yield* send('POST', `${yield* inBrain}/files?${q.toString()}`, fields ? { 'X-Brain-Metadata': inHeader(fields) } : {}, new Uint8Array(bytes));
            for (const each of told(yield* answer<FileResult>(res))) yield* say(each);
          }).pipe(Effect.catchTag('CommandFailed', ({ message }) => { end = NOT_ALL; return say(`failed    ${f.name}: ${message}`); }));
        }
      }
      return end;
    }),
    tend: Effect.gen(function* () {
      const r = yield* (yield* Remote).ask<{ read: number; screened: number; notRead: string | null; labelled: { sources: number } | null; organised: { sources: number; claims: number; entities: number } | null; skillsProposed: number }>('POST', '/tend');
      if (r.read) yield* say(`Read ${r.read} files.`);
      if (r.screened) yield* say(`Looked at ${r.screened} mails with your filter.`);
      if (r.notRead) yield* say(`Files are still waiting for the document parser: ${r.notRead}`);
      if (r.labelled) yield* say(`Labelled ${r.labelled.sources} sources.`);
      if (r.organised) yield* say(`Took ${r.organised.claims} new facts from ${r.organised.sources} sources: ${r.organised.entities} new people and things, ${r.skillsProposed} skills proposed.`);
      if (!r.labelled && !r.organised) yield* say('No labels or facts were made: they are switched off here, no model is set, or it is already being done. Everything can be searched.');
      return FINE;
    }),
    labels: flip('labels'),
    facts: flip('facts'),
    relabel: saying(Effect.map(Effect.flatMap(Remote, ({ ask }) => ask<{ sources: number }>('POST', '/relabel')), ({ sources }) => `${sources} sources will be labelled again. Do it now with \`agent-brain tend\`, or leave it to the server.`)),
    search: saying(Effect.gen(function* () {
      const { tool, metadata } = yield* Remote;
      const query = rest.join(' ');
      const fields = yield* metadata;
      if (!query && !fields && !flags.by && !flags.after && !flags.before && !flags.headers && !flags['effective-on']) return yield* failed('Give words or filters.');
      if ((flags.page || flags.snapshot || flags.oldest) && !flags.headers) return yield* failed('Use --headers to page through a review.');
      return yield* tool('search', { query, history: flags.history, metadata: fields, effectiveOn: flags['effective-on'],
        by: flags.by, after: flags.after, before: flags.before, order: flags.oldest ? 'oldest' : undefined,
        all: flags.headers, metadataOnly: flags.headers, page: flags.page ? Number(flags.page) : undefined, snapshot: flags.snapshot });
    })),
    open: saying(Effect.gen(function* () { const id = yield* want(rest.join(' '), 'a name or an id'); return yield* (yield* Remote).tool('open', { id }); })),
    gaps: Effect.gen(function* () {
      for (const g of (yield* (yield* Remote).ask<{ gaps: Gap[] }>('GET', '/gaps')).gaps) yield* say(`${g.times}x  ${g.question}`);
      return FINE;
    }),
    rules: Effect.gen(function* () {
      for (const r of (yield* (yield* Remote).ask<{ rules: Rule[] }>('GET', '/rules')).rules) yield* say(`${r.id}  ${r.name} (${r.schedule})\n    ${r.instructions}`);
      return FINE;
    }),
    rule: saying(Effect.gen(function* () {
      const { ask } = yield* Remote;
      if (first === 'add') return (yield* ask<{ id: string }>('POST', '/rules', { name: yield* want(second, 'a name for the rule'), instructions: yield* want(flags.do, 'what to look for with --do'), schedule: flags.when })).id;
      if (first !== 'remove') return yield* failed('Use `rule add` or `rule remove`.');
      yield* ask('DELETE', `/rules/${yield* want(second, 'which rule')}`);
      return 'Removed.';
    })),
    review: saying(Effect.map(Effect.flatMap(Remote, ({ ask }) => ask<{ items: ReviewItem[] }>('GET', '/review')), ({ items }) =>
      (items.length ? items.map((i) => `${i.id}  [${i.kind}] ${i.title}\n${i.detail.replace(/^/gm, '    ')}`).join('\n\n') : 'Nothing is waiting.'))),
    approve: decide(true),
    reject: decide(false),
    fetch: saying(Effect.gen(function* () {
      const id = yield* want(first, 'which source');
      const { send, answer, inBrain } = yield* Remote;
      const res = yield* send('GET', `${yield* inBrain}/sources/${id}/file`, {});
      if (!res.ok) return yield* Effect.as(answer(res), '');
      // The name was chosen by whoever sent the file: only its last part, and nothing here is overwritten.
      const given = /filename\*=UTF-8''([^;]+)/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? id;
      const name = (yield* Effect.try({ try: () => decodeURIComponent(given), catch: () => failed('URI malformed') })).split(/[\\/]/).at(-1)?.replace(/^\.+/, '') || id;
      const to = resolve(second ?? name);
      const bytes = new Uint8Array(yield* attempt(() => res.arrayBuffer()));
      yield* attempt(() => writeFile(to, bytes, { flag: 'wx' }), (e) => (Schema.is(Existing)(e) ? `${to} exists already. Name another file: agent-brain fetch ${id} <file>` : why(e)));
      return `Wrote ${to}.`;
    })),
    erase: Effect.gen(function* () {
      const id = yield* want(first, 'which source');
      const { ask } = yield* Remote;
      const { brought, around } = yield* ask<{ brought: Attached[]; around: Attached[] }>('GET', `/sources/${id}/linked`);
      if (around.length && !flags.linked && !flags.only) {
        yield* say(`Linked to it are ${around.length} more: the mail it came with, or the rest of its conversation.\n${around.slice(0, 20).map((a) => `  ${a.id}  ${a.title}`).join('\n')}${around.length > 20 ? '\n  ...' : ''}\nNothing was removed. Say --linked to remove them all, or --only for this one${brought.length ? ` and the ${brought.length} files it brought` : ''}.`);
        return NOT_ALL;
      }
      const r = yield* ask<{ sources: string[]; claims: string[]; skills: string[] }>('DELETE', `/sources/${id}?linked=${flags.only ? 'false' : 'true'}`);
      yield* say(`Erased ${r.sources.length === 1 ? 'it' : `${r.sources.length} sources`}, with ${r.claims.length} claims only it supported${r.skills.length ? ` and ${r.skills.length} skills suspended` : ''}. It will not be taken back.`);
      return FINE;
    }),
    export: saying(Effect.gen(function* () {
      const to = resolve(yield* want(first, 'a folder to write to'));
      const { files: pages } = yield* (yield* Remote).ask<{ files: { path: string; text: string }[] }>('GET', '/export');
      for (const p of pages) { const path = join(to, p.path); yield* attempt(() => mkdir(dirname(path), { recursive: true })); yield* attempt(() => writeFile(path, p.text)); }
      return `Wrote ${pages.length} pages to ${to}.`;
    })),
  } satisfies Record<string, Command>;
}
