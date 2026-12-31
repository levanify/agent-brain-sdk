/**
 * What holds inside one brain. The database itself, a Postgres server or one built in, is that of `@agent-kit/database`.
 */
import { ConstraintViolation, Database, type DatabaseError, DatabaseErrors, type DatabaseService, QueryFailed, type Statements, UniqueViolation } from '@agent-kit/database/effect';
import { Context, Effect, Result, Schema } from 'effect';

/**
 * Work inside one brain, seeing only that brain's rows. Only `inBrain` gives one, so a function that needs it cannot be
 * handed the owner's connection, which sees every brain.
 */
export class InBrain extends Context.Service<InBrain, Pick<Statements, 'all' | 'one' | 'run'> & { readonly brainId: string }>()('agent-brain/InBrain') {}

/** The rights of one brain. Indexing a very large document may take longer than the usual limits of a statement, so there are none. */
export const rightsOf = (brainId: string) => ({ role: 'agent_brain_app', settings: { 'app.brain_id': brainId, statement_timeout: '0', lock_timeout: '0' } });

/** All of it happens or nothing. Inside another one of the same brain it becomes a part of that one. */
export const inBrain = <A, E, R>(brainId: string, work: Effect.Effect<A, E, R>) => Effect.flatMap(Database, (db) => within(db, brainId, work));
/** The same, for whoever has the database at hand. */
export const within = <A, E, R>(db: DatabaseService, brainId: string, work: Effect.Effect<A, E, R>): Effect.Effect<A, E | DatabaseError, Exclude<R, InBrain>> =>
  db.transaction(Effect.provideService(work, InBrain, { all: db.all, one: db.one, run: db.run, brainId }), { as: rightsOf(brainId) }) as Effect.Effect<A, E | DatabaseError, Exclude<R, InBrain>>;

/** What this program wrote itself. If it does not fit, that is a fault of ours. */
export const stored = <T, E>(schema: Schema.Codec<T, E>, value: unknown): Effect.Effect<T> => Result.match(Schema.decodeUnknownResult(schema)(value), {
  onSuccess: (read) => Effect.succeed(read), onFailure: ({ message }) => Effect.die(new Error(`What is stored is not as it should be: ${message}`)),
});
/** Whether the server can do anything at all. */
export const isUp = Effect.fn('db.isUp')(function* () { yield* (yield* Database).one('select 1'); });
/** The database could not do it. */
export const isOfDatabase = Schema.is(Schema.Union(DatabaseErrors));

const isRefused = Schema.is(QueryFailed);
/** Why something went wrong, for people in the dashboard. They cannot do anything with a statement of ours, so that is only in the log. */
export const reasonOf = (why: unknown): string => (isRefused(why) ? `The database could not do it${why.code && ` [${why.code}]`}.` : why instanceof Error ? why.message : String(why));

const isBroken = Schema.is(Schema.Union([ConstraintViolation, UniqueViolation]));
/**
 * The same database, for this product. It asks before it writes, so a rule of the database that is broken is a fault of
 * ours: nobody hears the name of that rule, and it is written down. So is a database that could not do it, once.
 */
export const watched = (db: DatabaseService, atWork = { transactions: 0 }): DatabaseService => {
  const watch = <A, E, R>(work: Effect.Effect<A, E, R>) => work.pipe(
    Effect.catchIf(isBroken, (e) => Effect.die(e)),
    Effect.tapError((e) => (isOfDatabase(e) ? Effect.flatMap(db.isInside, (inside) => (inside ? Effect.void : Effect.logError(e.message))) : Effect.void)),
  );
  return {
    ...db,
    all: (text, values) => watch(db.all(text, values)), one: (text, values) => watch(db.one(text, values)), run: (text, values) => watch(db.run(text, values)),
    transaction: (work, options) => Effect.acquireUseRelease(
      Effect.sync(() => { atWork.transactions++; }), () => watch(db.transaction(work, options)), () => Effect.sync(() => { atWork.transactions--; })),
  };
};
