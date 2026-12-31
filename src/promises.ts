/** The same brains for programs with promises. The only file that runs effects for others, with the names that the package has had from the start. */
import { AccessError, type AgentIdentity, type Billing, type Done, type People as Directory, type Share } from '@agent-access/client';
import { AccessRefused, AccessUnreachable, layerFrom, People } from '@agent-access/client/effect';
import { DocParserError, type DocParser, type Parsed } from '@agent-doc-parser/client';
import { FileUnreadable, ParserRefused, ParserUnavailable } from '@agent-doc-parser/client/effect';
import { Database } from '@agent-kit/database/effect';
import { answerLine, bridge, Stopping, webHandler, type Bridge } from '@agent-kit/product/effect';
import { Context, Deferred, Effect, Layer, Result, Schema } from 'effect';
import type { Env } from './config.js';
import { enteredWith, identityOf, Site } from './actions/entering.js';
import { upkeep } from './core/upkeep.js';
import * as review from './analysis.js';
import * as access from './core/access.js';
import * as own from './core/brain.js';
import { rightsOf, watched } from './core/db.js';
import * as store from './core/files.js';
import { holdFolder } from './core/hold.js';
import type { FileOptions } from './core/intake.js';
import type { EntityQuery } from './core/graph.js';
import type { Correction } from './core/correct.js';
import * as model from './core/models.js';
import * as ocr from './core/ocr.js';
import * as read from './core/read.js';
import { MIGRATIONS } from './schema.js';
import { isRefused, readAs, type Invalid } from './errors.js';
import type { App, BrainSql, McpOptions, Sql, Transport } from './promised.js';
import * as research from './research.js';
import * as http from './server/http.js';
import { linesTo } from './server/log.js';
import { serverOf } from './server/mcp.js';
import { pageIn } from './server/web.js';
import * as types from './types.js';

// What goes wrong

/** An error the caller can act on. `code` says which status it has over HTTP. */
export class BrainError extends Error {
  override name = 'BrainError';
  /** `issues` names each field that is wrong, if the input itself was. */
  constructor(readonly code: 'invalid' | 'unauthorized' | 'forbidden' | 'not_found' | 'conflict', message: string, readonly issues?: Invalid['issues']) { super(message); }
}
/** What code that somebody gave us went wrong with. */
class Theirs extends Schema.TaggedError<Theirs, { readonly brand: unique symbol }>()('Theirs', { message: Schema.String, reason: Schema.Unknown }) {}
const isWrapped = Schema.is(Schema.Union([model.ModelFailed, store.StoreFailed, Theirs]));
const isNotPaid = Schema.is(Schema.Union([AccessRefused, AccessUnreachable]));
const CODE = { Invalid: 'invalid', SignedOut: 'unauthorized', Forbidden: 'forbidden', NotFound: 'not_found', Conflict: 'conflict' } as const;
/** What our own code says no with, as the class that programs know. Anything else comes as it was. */
function rejects(error: unknown): unknown {
  if (isRefused(error)) return new BrainError(CODE[error._tag], error.message, error._tag === 'Invalid' ? error.issues : undefined);
  if (isNotPaid(error)) return error.cause instanceof AccessError ? error.cause : new AccessError(error.code, error.message);
  if (isWrapped(error) && error.reason !== undefined) return error.reason;
  if (error === 'ManagedRuntime disposed') return new Error('The database is closed.');
  return error;
}
function now<T>(result: Result.Result<T, unknown>): T {
  if (Result.isFailure(result)) throw rejects(result.failure);
  return result.success;
}
const said = (reason: unknown) => ({ message: reason instanceof Error ? reason.message : String(reason), reason });
const theirs = <A>(work: () => Promise<A>): Effect.Effect<A, Theirs> => Effect.tryPromise({ try: work, catch: (reason) => new Theirs(said(reason)) });

// What goes in

/** A schema, for programs that check something before they send it. */
export interface Checker<T> {
  /** Throws a `BrainError` with the code `invalid`. */
  parse(value: unknown): T;
  safeParse(value: unknown): { success: true; data: T; error?: undefined } | { success: false; data?: undefined; error: BrainError };
}
function checker<T, E>(schema: Schema.Codec<T, E>): Checker<T> {
  const check = readAs(schema);
  return {
    parse: (value) => now(check(value)),
    safeParse: (value) => Result.match(check(value), { onSuccess: (data) => ({ success: true, data }), onFailure: ({ message, issues }) => ({ success: false, error: new BrainError('invalid', message, issues) }) }),
  };
}
export const Role = checker(types.Role);
export type Role = types.Role;
export const SourceKind = checker(types.SourceKind);
export type SourceKind = types.SourceKind;
export const ClaimStatus = checker(types.ClaimStatus);
export type ClaimStatus = types.ClaimStatus;
export const BrainInput = checker(types.BrainInput);
export type BrainInput = types.BrainInput;
export const Switches = checker(types.Switches);
export type Switches = types.Switches;
export const SourceMetadata = checker(types.SourceMetadata);
export type SourceMetadata = types.SourceMetadata;
export const FeedInput = checker(types.FeedInput);
export type FeedInput = types.FeedInput;
export const Filter = checker(types.Filter);
export type Filter = types.Filter;
export const PolicyInput = checker(types.PolicyInput);
export type PolicyInput = types.PolicyInput;
export const BatchInput = checker(types.BatchInput);
export type BatchInput = types.BatchInput;
export const LookInput = checker(types.LookInput);
export type LookInput = types.LookInput;
export const TermInput = checker(types.TermInput);
export type TermInput = types.TermInput;
export const RuleInput = checker(types.RuleInput);
export type RuleInput = types.RuleInput;
export const SearchInput = checker(types.SearchInput);
export type SearchInput = types.SearchInput;
export const EveryInput = checker(types.EveryInput);
export type EveryInput = types.EveryInput;
export const Decision = checker(types.Decision);
export type Decision = types.Decision;
export const AnalysisTemplate = checker(review.AnalysisTemplate);
export type AnalysisTemplate = review.AnalysisTemplate;
export const CoveragePlan = checker(research.CoveragePlan);
export type CoveragePlan = research.CoveragePlan;

// The database
export type { App, BrainSql, McpOptions, Rows, Sql, Transport } from './promised.js';

export interface Db {
  /** As the database owner: brains, members, tokens, and work that spans brains. */
  admin: Sql;
  adminTx<T>(run: (sql: Sql) => Promise<T>): Promise<T>;
  /**
   * Inside one brain, in a transaction, seeing only that brain's rows. Do not use `admin` inside
   * `run`: the embedded database has a single connection and would wait for itself.
   */
  inBrain<T>(brainId: string, run: (sql: BrainSql) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}
export interface DbOptions {
  /** Start an embedded in-memory database from a saved copy, which is far quicker than a new one. */
  snapshot?: Blob;
  /** Most connections to a server at once. 5 if not set. */
  pool?: number | undefined;
}
/** A server (`postgres://...`), a folder for a database in this process, or `memory:`, which keeps nothing. */
export const databaseAt = (url: string, { snapshot, pool = 5 }: DbOptions = {}) => Layer.unwrap(Effect.map(Effect.promise(() => import('@electric-sql/pglite-pgvector')), ({ vector }) => Layer.effect(Database, Effect.map(Database, watched)).pipe(Layer.provide(Database.layer({
  url, pool, start: snapshot, extensions: { vector }, name: 'brain', migrations: MIGRATIONS, versions: { table: 'brain_schema_version', lock: 727275 },
  // Making the indexes of a large brain can take hours.
  longest: 'Infinity',
  hold: (folder) => Effect.runPromise(holdFolder(folder)).then((release) => () => Effect.runPromise(release())),
})))));

/** By the owner's side of it, so that a copy of a `Db` with one method changed still works. */
const opened = new WeakMap<Sql, Bridge<Database, unknown>>();
/** Runs an effect with the database that `openDb` gave. */
export function runOn<A, E>(db: Pick<Db, 'admin'>, work: Effect.Effect<A, E, Database>, options?: { readonly signal?: AbortSignal | undefined }): Promise<A> {
  const own = opened.get(db.admin);
  if (!own) return Promise.reject(new Error('This is not a database that `openDb` gave.'));
  const signal = options?.signal;
  const done = own.run(work, signal && { signal });
  return signal ? done.catch((error: unknown) => Promise.reject(signal.aborted ? signal.reason : error)) : done;
}

type Statement = Parameters<Database['Service']['promises']['query']>;
const overOf = (sql: Pick<Database['Service']['promises'], 'query'>): Sql => ({ query: <T>(text: string, params: unknown[] = []) => sql.query<T & object>(text, params as Statement[1]) });
export function openDb(url: string, options: DbOptions = {}): Promise<Db> {
  const own = bridge(databaseAt(url, options), { rejects });
  return own.run(Effect.map(Database, ({ promises }) => {
    const admin = overOf(promises);
    opened.set(admin, own);
    const db: Db = {
      admin,
      adminTx: (run) => promises.transaction((sql) => sql.query("select set_config('statement_timeout', '0', true), set_config('lock_timeout', '0', true)").then(() => run(overOf(sql)))),
      inBrain: (brainId, run) => promises.transaction((sql) => run({ brainId, ...overOf(sql) }), { as: rightsOf(brainId) }),
      close: own.close,
    };
    return db;
  }));
}

// What a brain works with, given as promises

export type { Completion, Request, Used } from './core/models.js';
export interface Organiser { name: string; complete(input: model.Request): Promise<model.Completion> }
export interface Embedder { name: string; embed(texts: string[]): Promise<number[][]> }
export interface FileStore {
  name: string;
  put(key: string, bytes: Uint8Array, type: string): Promise<void>;
  /** Null when there is no such file. */
  get(key: string): Promise<Uint8Array | null>;
  /** Deleting what is not there is no error. */
  remove(key: string): Promise<void>;
  /** Everything under a key, for when a brain is deleted. */
  removeAll(prefix: string): Promise<void>;
}
/** Who pays, for work that a person asked for. */
export interface Payer { credits: Billing; organization: string; person: string; /** Credits for a million tokens. */ price: number }
/** What a brain works with. All of it is optional: without a model there are no facts and no labels, without a store no originals are kept, without a parser scans have no text. */
export interface Models {
  organiser: Organiser | null;
  /** A small model that says whom and what each part is about. Without one, `organiser` does it. */
  labeller?: Organiser | null;
  embedder: Embedder | null;
  files?: FileStore | null;
  parser?: DocParser | null;
  monthlyTokenLimit?: number | null;
  callsAtOnce?: number | undefined;
  /** Hears of each thing that an agent did with the brain, however it ended. For `people.record` of `@agent-access/client`. */
  record?: ((who: AgentIdentity, done: Done) => void) | undefined;
}

/** What we made ourselves goes back to what it was, so that it can be stopped at once. */
const [organisers, embedders, stores, parsers] = [new WeakMap<Organiser, model.Organiser>(), new WeakMap<Embedder, model.Embedder>(), new WeakMap<FileStore, store.FileStore>(), new WeakMap<DocParser, ocr.Parser>()];
const isUnusable = Schema.is(model.UnusableAnswer);
const failed = (reason: unknown) => new model.ModelFailed(said(reason));
const organiserOf = (o: Organiser): model.Organiser => organisers.get(o) ?? {
  name: o.name, complete: (input) => Effect.tryPromise({ try: () => o.complete(input), catch: (reason) => (isUnusable(reason) ? reason : failed(reason)) }),
};
const embedderOf = (e: Embedder): model.Embedder => embedders.get(e) ?? { name: e.name, embed: (texts) => Effect.tryPromise({ try: () => e.embed(texts), catch: failed }) };
function storeOf(s: FileStore): store.FileStore {
  const kept = <A>(work: () => Promise<A>) => Effect.tryPromise({ try: work, catch: store.storeFailed });
  return stores.get(s) ?? { name: s.name, put: (...file) => kept(() => s.put(...file)), get: (key) => kept(() => s.get(key)), remove: (key) => kept(() => s.remove(key)), removeAll: (prefix) => kept(() => s.removeAll(prefix)) };
}
function parserFailure(reason: unknown) {
  const { message } = said(reason);
  if (!(reason instanceof DocParserError)) return new ParserUnavailable({ message, cause: reason });
  return reason.code === 'unreadable' ? new FileUnreadable({ message }) : reason.code === 'refused' ? new ParserRefused({ message }) : new ParserUnavailable({ message, cause: reason });
}
const parserOf = (p: DocParser): ocr.Parser => parsers.get(p) ?? {
  reads: (name) => p.reads(name), parse: (name, bytes) => Effect.tryPromise({ try: (signal) => p.parse(name, bytes, signal), catch: parserFailure }),
  ready: Effect.match(Effect.tryPromise({ try: () => p.ready(), catch: parserFailure }), { onSuccess: (is) => is, onFailure: () => false }),
};
const paid = <A>(work: () => Promise<A>) => Effect.tryPromise({ try: work, catch: (cause) => {
  const { message } = said(cause);
  return cause instanceof AccessError && cause.code !== 'upstream' ? new AccessRefused({ code: cause.code, message, cause }) : new AccessUnreachable({ message, cause });
} });
const payerOf = ({ credits, ...payer }: Payer) => ({ ...payer, credits: { reserve: (input: Parameters<Billing['reserve']>[0]) => paid(() => credits.reserve(input)), settle: (input: Parameters<Billing['settle']>[0]) => paid(() => credits.settle(input)) } });
const maybe = <A, B>(given: A | null | undefined, to: (given: A) => B): B | null => (given ? to(given) : null);
const modelsOf = ({ organiser, labeller, embedder, files, parser, record, ...limits }: Models): own.Models => ({
  ...limits, organiser: maybe(organiser, organiserOf), labeller: maybe(labeller, organiserOf), embedder: maybe(embedder, embedderOf), files: maybe(files, storeOf), parser: maybe(parser, parserOf),
  record: record && ((who, done) => Effect.sync(() => { record(identityOf(who), done); })),
});

/** These need nothing that is open. */
const run = <A, E>(work: Effect.Effect<A, E>, signal?: AbortSignal): Promise<A> => Effect.runPromise(work, signal && { signal }).catch((error: unknown) => Promise.reject(signal?.aborted ? signal.reason : rejects(error)));
/** `anthropic/<model>`, `openai/<model>`, `claude/<model>` or `command:<program>`. Null without one. */
export function organiserFrom(spec: string | undefined, env?: Env): Organiser | null {
  return maybe(now(model.organiserFrom(spec, env)), (made) => {
    const given: Organiser = { name: made.name, complete: (input) => run(made.complete(input)) };
    organisers.set(given, made);
    return given;
  });
}
export function embedderFrom(spec: string | undefined, env?: Env): Embedder | null {
  return maybe(now(model.embedderFrom(spec, env)), (made) => {
    const given: Embedder = { name: made.name, embed: (texts) => run(made.embed(texts)) };
    embedders.set(given, made);
    return given;
  });
}
/** `s3://<bucket>/<folder>`, or a folder on this computer. */
export function filesFrom(spec: string, s3?: store.S3Settings): FileStore {
  const made = now(Effect.runSync(Effect.result(store.filesFrom(spec, s3))));
  const given: FileStore = { name: made.name, put: (...file) => run(made.put(...file)), get: (key) => run(made.get(key)), remove: (key) => run(made.remove(key)), removeAll: (prefix) => run(made.removeAll(prefix)) };
  stores.set(given, made);
  return given;
}
/** Requires Tesseract and its language packs. Poppler makes pictures of scanned PDF pages, and ImageMagick turns those that lie on their side. */
export function localOcr(language?: string): DocParser {
  const made = now(ocr.localOcr(language));
  const asked = (error: unknown): unknown => (isUnread(error) ? new DocParserError(error.code, error.message) : error);
  const given: DocParser = {
    reads: (name) => made.reads(name), ready: () => run(made.ready),
    parse: (name, bytes, signal): Promise<Parsed> => Effect.runPromise(made.parse(name, bytes), signal && { signal }).catch((error: unknown) => Promise.reject(asked(error))),
  };
  parsers.set(given, made);
  return given;
}
const isUnread = Schema.is(Schema.Union([FileUnreadable, ParserRefused, ParserUnavailable]));
export type { ReadFile } from './core/read.js';
export const readFileAs = (name: string, bytes: Uint8Array): Promise<read.ReadFile> => run(read.readFileAs(name, bytes));

// Brains

export type { Caller, Who } from './core/access.js';
export type { TendResult } from './core/brain.js';
/** Every brain this person may open, by name. */
export const listBrains = (db: Db, who: access.Who, only?: string | null) => runOn(db, access.listBrains(who, only));
/** One that is not shared with them is answered like one that does not exist. */
export const openBrain = (db: Db, who: access.Who, id: string) => runOn(db, access.openBrain(who, id));
/** A brain of an organisation stays with it when its owner leaves. One without can never be shared. */
export const createBrain = (db: Db, who: access.Who, input: types.BrainInput) => runOn(db, access.createBrain(who, input));
/** For upkeep in the background, which nobody asked for. */
export const systemCaller = (db: Db, id: string) => runOn(db, access.systemCaller(id));

/** For the tools of a server, which work with the same brain. */
let insideOf: (brain: Brain) => { own: own.Brain; db: Db };
/**
 * One brain, as seen by someone who may open it. Everything the outside can do goes through here: the MCP
 * tools, the HTTP API, the CLI and code that embeds the engine.
 */
export class Brain {
  readonly #db: Db;
  readonly #own: own.Brain;
  static { insideOf = (brain) => ({ own: brain.#own, db: brain.#db }); }
  constructor(db: Db, models: Models, readonly caller: access.Caller) {
    this.#db = db;
    this.#own = own.brainFor(modelsOf(models), caller);
  }
  #run<A, E>(work: Effect.Effect<A, E, Database>, signal?: AbortSignal): Promise<A> { return runOn(this.#db, work, { signal }); }
  may(role: types.Role): boolean { return this.#own.may(role); }

  /** Whether facts are made from what is fed. */
  organises() { return this.#run(this.#own.organises()); }
  overview() { return this.#run(this.#own.overview()); }
  search(input: types.SearchInput) { return this.#run(this.#own.search(input)); }
  /** Not the best few but all that fits, with how many there are and what may be missing. */
  every(input: types.EveryInput) { return this.#run(this.#own.every(input)); }
  /** The sections of the long ones among these. */
  outlines(ids: string[]) { return this.#run(this.#own.outlines(ids)); }
  open(idOrName: string) { return this.#run(this.#own.open(idOrName)); }
  openMany(input: types.BatchInput) { return this.#run(this.#own.openMany(input)); }
  related(from: string, options?: { to?: string | undefined; hops?: number | undefined }) { return this.#run(this.#own.related(from, options)); }
  entities(options?: Partial<EntityQuery>) { return this.#run(this.#own.entities(options)); }
  /** With how many there are in all. */
  directory(options?: Partial<EntityQuery>) { return this.#run(this.#own.directory(options)); }
  graph(options?: { sources?: number | undefined; crowded?: boolean | undefined }) { return this.#run(this.#own.graph(options)); }
  sources(limit?: number) { return this.#run(this.#own.sources(limit)); }
  skills() { return this.#run(this.#own.skills()); }
  terms() { return this.#run(this.#own.terms()); }

  feed(input: types.FeedInput) { return this.#run(this.#own.feed(input)); }
  /** A file as it is. Its format decides who wrote it and when; `key` and `external` say what the file cannot. */
  feedFile(name: string, bytes: Uint8Array, options?: FileOptions) { return this.#run(this.#own.feedFile(name, bytes, options)); }
  /** The original, byte for byte. */
  file(sourceId: string) { return this.#run(this.#own.file(sourceId)); }
  /** A link for a few minutes that needs no key: to fetch one original, or to send files. For agents, whose tools carry text only. */
  link(errand: { fetch: string } | { feed: true }) { return this.#run(this.#own.link(errand)); }
  /** Which of these does the brain already have? Lets an agent skip fetching and sending them. */
  known(keys: string[]) { return this.#run(this.#own.known(keys)); }
  rules() { return this.#run(this.#own.rules()); }
  /** Instructions an agent will act on with someone's mailbox open, so a rule belongs to whoever wrote it. */
  addRule(rule: types.RuleInput) { return this.#run(this.#own.addRule(rule)); }
  removeRule(id: string) { return this.#run(this.#own.removeRule(id)); }
  ranRule(id: string) { return this.#run(this.#own.ranRule(id)); }
  gaps() { return this.#run(this.#own.gaps()); }
  closeGap(id: string) { return this.#run(this.#own.closeGap(id)); }

  /** An editor cannot overrule what an owner confirmed. */
  correct(claimId: string, change: Correction, why?: string) { return this.#run(this.#own.correct(claimId, change, why)); }
  /** An editor may take back what they fed themselves; the rest is for an owner. There is no way back, so never for an agent. `linked`: false leaves the mail it came with and the rest of the conversation. */
  erase(sourceId: string, options?: { linked?: boolean | undefined }) { return this.#run(this.#own.erase(sourceId, options)); }
  /** What would go with a source, for someone about to remove it. */
  linked(sourceId: string) { return this.#run(this.#own.linked(sourceId)); }
  /** Take a claim out as if it had never been said. To say that it is wrong or over, use `correct`: that keeps the history. */
  removeClaim(claimId: string) { return this.#run(this.#own.removeClaim(claimId)); }

  /** Everything in the brain, page by page, to look through and remove. What was left out is for owners, and for whoever fed it. */
  look(input?: types.LookInput) { return this.#run(this.#own.look(input)); }
  /** The rules and prompts of the brain, and those of the one who asks. */
  policies() { return this.#run(this.#own.policies()); }
  /** Not for an agent: a mail could talk it into letting in everything. */
  setPolicy(whose: 'brain' | 'mine', policy: types.PolicyInput) { return this.#run(this.#own.setPolicy(whose, policy)); }
  /** Take something after all that a filter left out, the next time it is fed. */
  allow(key: string) { return this.#run(this.#own.allow(key)); }

  /** Everything waiting for an owner: possible duplicates, conflicts, new kinds of thing, skills. */
  review() { return this.#run(this.#own.review()); }
  decide(decision: types.Decision) { return this.#run(this.#own.decide(decision)); }
  separate(entityId: string) { return this.#run(this.#own.separate(entityId)); }
  merged(entityId: string) { return this.#run(this.#own.merged(entityId)); }
  addTerm(term: types.TermInput) { return this.#run(this.#own.addTerm(term)); }
  /** Facts and labels, on or off. On, they are made of everything that is already here too. Off, what was made stays. */
  turn(to: types.Switches) { return this.#run(this.#own.turn(to)); }
  /** After types or topics have changed: put the labels on again, with the next upkeep. The old ones hold until then. */
  relabel() { return this.#run(this.#own.relabel()); }
  update(change: { name?: string | undefined; purpose?: string | undefined; domains?: string[] | undefined }) { return this.#run(this.#own.update(change)); }
  /** With everything in it, for everyone, and for good. */
  delete() { return this.#run(this.#own.delete()); }

  /** Who may open it, for `answerSharing` of `@agent-access/client`, which checks everything about whom it is shared with. */
  sharing() {
    const { list, put, remove, ...about } = now(Effect.runSync(Effect.result(this.#own.sharing())));
    return { ...about, list: () => this.#run(list), put: (to: Share) => this.#run(put(to)), remove: (principal: Share['principal']) => this.#run(remove(principal)) };
  }

  /** One round of upkeep. Cheap when nothing changed. `signal` stops it at once and frees the brain. What was not saved keeps waiting. */
  tend({ signal, payer, skills }: { skills?: boolean | undefined; payer?: Payer | null | undefined; signal?: AbortSignal | undefined } = {}) { return this.#run(this.#own.tend({ skills, payer: maybe(payer, payerOf) }), signal); }
  /** Every page as a file, for a repository, a wiki or another brain. */
  export() { return this.#run(this.#own.export()); }
}

// Servers

export interface HttpOptions {
  db: Db; models: Models;
  /** Public address without a trailing slash, for example https://brain.example.com. */
  origin: string;
  /** Who comes in, and what they belong to: `readPeople` of `@agent-access/client`, with `projectOf` the origin. */
  people: Directory;
  /** What a person pays for the organising they ask for. Null for nothing. */
  creditsPerMillionTokens?: number | null;
  webDir: string;
  /** The largest file or text that is taken. A file is held in memory while it is read. Default 200 MB. */
  maxFileBytes?: number | undefined;
  log?: (message: string) => void;
  /** The server is stopping: a reading that somebody asked for ends at once, and the rest waits. */
  signal?: AbortSignal | undefined;
}
export function createApp({ db, models, people: given, creditsPerMillionTokens = null, webDir, log, signal, ...options }: HttpOptions): Promise<App> {
  const { origin } = http.projectOf(options.origin);
  const page = pageIn(webDir);
  const app = http.appAt({ ...options, page });
  const site = Layer.effect(Site, Effect.map(People, (people) => ({ origin, people, models: modelsOf(models), creditsPerMillionTokens }))).pipe(Layer.provide(layerFrom(given)));
  const stopping = Deferred.makeUnsafe<void>();
  const stop = () => { Effect.runSync(Deferred.succeed(stopping, undefined)); };
  if (signal?.aborted) stop(); else signal?.addEventListener('abort', stop, { once: true });
  const around = Layer.mergeAll(site, linesTo(log), Layer.succeed(Stopping, stopping));
  return runOn(db, webHandler(app).pipe(Effect.provide(around), Effect.map((handle): App => {
    // The answer to HEAD is the one to GET without what is in it.
    const answer = (request: Request) => handle(request).then((response) => (request.method === 'HEAD' ? new Response(null, response) : response));
    return {
      fetch: answer, request: (url, init) => answer(new Request(url, init)),
      routes: app.routes.flatMap(({ methods, path }) => (http.every.every((m) => methods.includes(m)) ? ['ALL'] : methods).map((method) => ({ method, path }))),
    };
  })));
}

/** For the brains that an agent may open, which are all its person may, or fewer. */
export function mcpServer(brains: Brain[], origin: string, { report, log }: McpOptions = {}) {
  const all = brains.map((brain) => insideOf(brain).own);
  const [first] = brains;
  // Without a brain nothing asks a database.
  const answered = <A>(work: Effect.Effect<A, never, Database>) => (first ? runOn(insideOf(first).db, work) : Effect.runPromise(Effect.provideContext(work, Context.empty() as Context.Context<Database>)));
  const entered = enteredWith(all, origin, report && ((done) => Effect.sync(() => { report(done); })));
  let over: Transport | undefined;
  return Promise.resolve({
    connect(transport: Transport): Promise<void> {
      over = transport;
      // Transports of MCP have this one, and no `addEventListener`.
      Object.assign(transport, { onmessage: (message: unknown) => {
        void answered(answerLine({ product: serverOf(all), entered, trace: null }, JSON.stringify(message)).pipe(Effect.provide(linesTo(log))))
          .then((line) => (line === undefined ? undefined : transport.send(JSON.parse(line) as object)));
      } });
      return transport.start();
    },
    close: (): Promise<void> => over?.close() ?? Promise.resolve(),
  });
}

/** Upkeep every half minute. What it gives ends that, and what a model is asked at that moment. */
export function startWorker(db: Db, models: Models, log: (message: string) => void): () => Promise<void> {
  const stop = new AbortController();
  const running = runOn(db, upkeep(modelsOf(models), (line) => Effect.sync(() => { log(line); })), { signal: stop.signal }).catch(() => {});
  return () => { stop.abort(); return running; };
}

// Reviews of many records

export type { Observation, RecordInput } from './analysis.js';
export interface ReviewOptions {
  maxDocuments?: number;
  reuse?: boolean;
  /** Follow direct attachments of the selected originals. Nested files need their own scope. */
  followAttachments?: boolean;
  /** Resolve the same caller again through openBrain for long or revocable jobs. */
  refresh?: () => Promise<Brain>;
  signal?: AbortSignal;
}
type Reviewed = Pick<Brain, 'caller' | 'every' | 'open'>;
/** What a review asks may come from a stand-in, so it is asked the way that a program would. */
const reviewed = (brain: Reviewed) => ({ caller: brain.caller, every: (input: types.EveryInput) => theirs(() => brain.every(input)), open: (id: string) => theirs(() => brain.open(id)) });
type ReviewScope = Omit<types.EveryInput, 'page' | 'snapshot' | 'metadataOnly'>;
/**
 * One instance per authorized caller, template and extractor. A repeated run always scans
 * the current population and reopens each original. Only the extraction work is reusable.
 */
export function analysisWorkspace(brain: Reviewed, template: AnalysisTemplate, extract: (input: review.RecordInput) => Promise<unknown>) {
  const work = now(review.analysisWorkspace(reviewed(brain), template, (input) => theirs(() => extract(input))));
  return {
    clear: () => { work.clear(); },
    run: (scope: ReviewScope, { refresh, signal, ...options }: ReviewOptions = {}) => run(work.run(scope, { ...options, refresh: refresh && (() => Effect.map(theirs(refresh), reviewed)) }), signal),
  };
}
/** Try confirmed names separately, preserving the direct search. Reranking is optional
 * and may only reorder existing candidates. No network calls unless supplied by the caller. */
export const searchVariants = (brain: Pick<Brain, 'search'>, input: types.SearchInput, aliases: string[], rerank?: (query: string, candidates: review.RecordInput[]) => Promise<unknown>) =>
  run(review.searchVariants(searched(brain), input, aliases, rerank && ((query, candidates) => theirs(() => rerank(query, candidates)))));
/** A caller can follow one literal reference per hop. It must occur in a passage returned
 * by the preceding search. The direct ranking stays available even when a link is misleading. */
export const searchLinked = (brain: Pick<Brain, 'search'>, input: types.SearchInput, choose: (candidates: review.RecordInput[], hop: number) => Promise<unknown>, maxHops?: number) =>
  run(review.searchLinked(searched(brain), input, (candidates, hop) => theirs(() => choose(candidates, hop)), maxHops));
const searched = (brain: Pick<Brain, 'search'>) => ({ search: (input: types.SearchInput) => theirs(() => brain.search(input)) });

export type { RelationshipEvent, RelationshipQuery, ResearchHeader } from './research.js';
/** Selectors are trusted caller code. A missing attachment is an unknown, not a successful read of its envelope. */
export const planFromInventory = <T extends research.ResearchHeader>(rows: readonly T[], units: string[], selectors: Record<string, research.Match<T>>): CoveragePlan => now(research.planFromInventory(rows, units, selectors));
/** Coverage measures designated originals actually read. Verification of claims is a separate step. */
export const coverage = (plan: CoveragePlan, receipts: ReadonlyMap<string, types.BatchItem['status']>) => now(research.coverage(plan, receipts));
/** Short-lived, caller-local record of reads. Start a new session when access or inventory changes. */
export function researchWorkspace(brain: Pick<Brain, 'openMany' | 'every'>) {
  const work = research.researchWorkspace({ openMany: (input) => theirs(() => brain.openMany(input)), every: (input) => theirs(() => brain.every(input)) });
  return {
    inventory: (...asked: Parameters<typeof work.inventory>) => run(work.inventory(...asked)),
    read: (ids: string[]) => run(work.read(ids)),
    coverage: (plan: CoveragePlan) => now(work.coverage(plan)),
    relationships: (events: research.RelationshipEvent[], query: research.RelationshipQuery) => now(work.relationships(events, query)),
    costs: work.costs,
  };
}
