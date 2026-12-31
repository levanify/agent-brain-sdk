/** What a program with promises hands in, as the brain works with it. It is used as it is at that moment: a program may replace a model, a limit or a part of its `Db` at any time. */
import { AccessError, type AgentIdentity, type Billing, type Done } from '@agent-access/client';
import { AccessRefused, AccessUnreachable } from '@agent-access/client/effect';
import { DocParserError, type DocParser } from '@agent-doc-parser/client';
import { FileUnreadable, ParserRefused, ParserUnavailable } from '@agent-doc-parser/client/effect';
import { type DatabaseService, DatabaseUnavailable, type TransactionOptions, type Value } from '@agent-kit/database/effect';
import { Context, Effect, Exit, Fiber, Schema } from 'effect';
import * as store from './core/files.js';
import * as model from './core/models.js';
import type * as ocr from './core/ocr.js';
import type { BrainSql, Sql } from './promised.js';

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

/** What we made ourselves goes back to what it was, so that it can be stopped at once. Not if somebody has put something else into it since. */
class Ours<Given extends object, Own> {
  readonly #made = new WeakMap<Given, { own: Own; as: Given }>();
  add(given: Given, own: Own): Given { this.#made.set(given, { own, as: { ...given } }); return given; }
  of(given: Given): Own | undefined {
    const made = this.#made.get(given);
    return made && Object.entries(made.as).every(([key, value]) => Reflect.get(given, key) === value) ? made.own : undefined;
  }
}
export const [organisers, embedders, stores, parsers] = [new Ours<Organiser, model.Organiser>(), new Ours<Embedder, model.Embedder>(), new Ours<FileStore, store.FileStore>(), new Ours<DocParser, ocr.Parser>()];
const said = (reason: unknown) => ({ message: reason instanceof Error ? reason.message : String(reason), reason });
/** What code that somebody gave us went wrong with. */
export class Theirs extends Schema.TaggedError<Theirs, { readonly brand: unique symbol }>()('Theirs', { message: Schema.String, reason: Schema.Unknown }) {}
export const theirs = <A>(work: () => Promise<A>): Effect.Effect<A, Theirs> => Effect.tryPromise({ try: work, catch: (reason) => new Theirs(said(reason)) });

const isUnusable = Schema.is(model.UnusableAnswer);
const failed = (reason: unknown) => new model.ModelFailed(said(reason));
export const organiserOf = (o: Organiser): model.Organiser => organisers.of(o) ?? {
  name: o.name, complete: (input) => Effect.tryPromise({ try: () => o.complete(input), catch: (reason) => (isUnusable(reason) ? reason : failed(reason)) }),
};
export const embedderOf = (e: Embedder): model.Embedder => embedders.of(e) ?? { name: e.name, embed: (texts) => Effect.tryPromise({ try: () => e.embed(texts), catch: failed }) };
export function storeOf(s: FileStore): store.FileStore {
  const kept = <A>(work: () => Promise<A>) => Effect.tryPromise({ try: work, catch: store.storeFailed });
  return stores.of(s) ?? { name: s.name, put: (...file) => kept(() => s.put(...file)), get: (key) => kept(() => s.get(key)), remove: (key) => kept(() => s.remove(key)), removeAll: (prefix) => kept(() => s.removeAll(prefix)) };
}
function parserFailure(reason: unknown) {
  const { message } = said(reason);
  if (!(reason instanceof DocParserError)) return new ParserUnavailable({ message, cause: reason });
  return reason.code === 'unreadable' ? new FileUnreadable({ message }) : reason.code === 'refused' ? new ParserRefused({ message }) : new ParserUnavailable({ message, cause: reason });
}
export const parserOf = (p: DocParser): ocr.Parser => parsers.of(p) ?? {
  reads: (name) => p.reads(name), parse: (name, bytes) => Effect.tryPromise({ try: (signal) => p.parse(name, bytes, signal), catch: parserFailure }),
  ready: Effect.match(Effect.tryPromise({ try: () => p.ready(), catch: parserFailure }), { onSuccess: (is) => is, onFailure: () => false }),
};
const paid = <A>(work: () => Promise<A>) => Effect.tryPromise({ try: work, catch: (cause) => {
  const { message } = said(cause);
  return cause instanceof AccessError && cause.code !== 'upstream' ? new AccessRefused({ code: cause.code, message, cause }) : new AccessUnreachable({ message, cause });
} });
export const payerOf = ({ credits, ...payer }: Payer) => ({ ...payer, credits: { reserve: (input: Parameters<Billing['reserve']>[0]) => paid(() => credits.reserve(input)), settle: (input: Parameters<Billing['settle']>[0]) => paid(() => credits.settle(input)) } });

// The database

/** Where the statements of a transaction go that a program has opened. */
const Within = Context.Reference<{ sql: Sql; brainId: string | undefined } | null>('agent-brain-sdk/given/Within', { defaultValue: () => null });
/** As `@agent-kit/database` reads them: the connection is gone, or there was none. */
const LOST = /^(?:08|57P0[1235]|53300|ECONN|EPIPE|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH|Connection terminated|timeout exceeded when trying)/;
const UNSENT = /^(?:ECONNREFUSED|ENOTFOUND|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH|53300|57P03|timeout exceeded)/;
/** Only a lost connection is something to act on. Anything else reaches the program as the same object. */
const broken = ({ reason }: Theirs): Effect.Effect<never, DatabaseUnavailable> => {
  const code = reason instanceof Error && 'code' in reason && typeof reason.code === 'string' ? reason.code : '';
  const why = code || said(reason).message;
  return LOST.test(why) ? Effect.fail(new DatabaseUnavailable({ maybeSaved: !UNSENT.test(why), reason: code || 'lost' })) : Effect.die(reason);
};
const unused = Effect.die(new Error('A brain does not ask this of a database that a program made.'));
/** Runs an effect in the middle of code with promises. Only the runtime file may. */
export type Runs = <A, E, R>(context: Context.Context<R>, work: Effect.Effect<A, E, R>) => Promise<A>;

/** The database of a program that has put something of its own around `admin`, `adminTx` or `inBrain`: every statement goes through that. */
export function databaseFrom(db: Db, runs: Runs): Omit<DatabaseService, 'promises'> {
  const query: DatabaseService['query'] = <T extends object>(text: string, values: readonly Value[] = []) =>
    Effect.flatMap(Within, (inside) => Effect.catchTag(theirs(() => (inside?.sql ?? db.admin).query<T>(text, [...values])), 'Theirs', broken));
  /** A part of a transaction, which can be taken back alone. */
  const part = <A, E, R>(work: Effect.Effect<A, E, R>) => Effect.uninterruptibleMask((restore) => Effect.gen(function* () {
    yield* query('savepoint part');
    const exit = yield* Effect.exit(restore(work));
    yield* query(Exit.isSuccess(exit) ? 'release savepoint part' : 'rollback to savepoint part');
    return yield* exit;
  }));
  const whole = <A, E, R>(work: Effect.Effect<A, E, R>, brainId: string | undefined) => Effect.contextWith((context: Context.Context<R>) => Effect.uninterruptibleMask((restore) => Effect.gen(function* () {
    let working: Fiber.Fiber<unknown, unknown> | undefined;
    let isStopped = false;
    let ended: Exit.Exit<A, E> | undefined;
    // If the work fails, so does this, and then whoever opened the transaction takes it back.
    const run = (sql: Sql) => runs(context, Effect.withFiber<A, E, R>((fiber) => {
      working = fiber;
      return isStopped ? Effect.interrupt : Effect.provideService(work, Within, { sql, brainId });
    }).pipe(Effect.onExit((exit) => Effect.sync(() => { ended = exit; }))));
    const running = yield* Effect.forkChild(Effect.exit(Effect.catchTag(theirs(() => (brainId === undefined ? db.adminTx(run) : db.inBrain(brainId, run))), 'Theirs', broken)));
    // It is over only once it is saved or taken back.
    const closed = yield* restore(Fiber.join(running)).pipe(Effect.onInterrupt(() => {
      isStopped = true;
      return Effect.andThen(working ? Fiber.interrupt(working) : Effect.void, Fiber.await(running));
    }));
    if (ended && Exit.isFailure(ended)) return yield* ended;
    if (Exit.isFailure(closed)) return yield* Effect.failCause(closed.cause);
    if (!ended) return yield* Effect.die(new Error('`inBrain` and `adminTx` of a `Db` have to run what they are given.'));
    return yield* ended;
  })));
  return {
    query,
    all: <T extends object>(text: string, values?: readonly Value[]) => Effect.map(query<T>(text, values), ({ rows }) => rows),
    one: <T extends object>(text: string, values?: readonly Value[]) => Effect.map(query<T>(text, values), ({ rows }) => rows[0]),
    run: (text, values) => Effect.map(query(text, values), ({ count }) => count),
    // Nothing here fails as the client of Effect does, which is all that the type leaves out.
    transaction: (<A, E, R>(work: Effect.Effect<A, E, R>, { as }: TransactionOptions = {}) => Effect.flatMap(Within, (inside) => {
      const brainId = as?.settings['app.brain_id'];
      if (!inside) return whole(work, brainId);
      return as && brainId !== inside.brainId ? Effect.die(new Error('This is in a transaction of another brain.')) : part(work);
    })) as DatabaseService['transaction'],
    isInside: Effect.map(Within, (inside) => inside !== null),
    rows: () => ({ all: () => unused, one: () => unused }), lock: () => unused, afterCommit: () => unused, copy: unused, withPromises: () => unused, join: () => unused,
  };
}
