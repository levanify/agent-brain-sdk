/**
 * What holds inside one brain. The database itself, a Postgres server or one built in, is that of `@agent-kit/database`.
 */
import { ConstraintViolation, Database, type DatabaseError, DatabaseErrors, type DatabaseService, DatabaseUnavailable, type Statements, UniqueViolation } from '@agent-kit/database/effect';
import { Context, Effect, Result, Schedule, Schema } from 'effect';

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

const isBroken = Schema.is(Schema.Union([ConstraintViolation, UniqueViolation]));
const isUnavailable = Schema.is(DatabaseUnavailable);
/** No connection was free for ten seconds, and nothing was sent. Large documents keep all of them that long, and what a model answered meanwhile is paid for: so it waits on, for ten minutes at most. */
const waiting = <A, E, R>(work: Effect.Effect<A, E, R>, isUnsent: () => boolean = () => true) =>
  Effect.retry(work, { while: (e) => isUnavailable(e) && e.reason === 'lost' && !e.maybeSaved && isUnsent(), schedule: Schedule.spaced('50 millis'), times: 60 });
/**
 * The same database, for this product. It asks before it writes, so a rule of the database that is broken is a fault of
 * ours: nobody hears the name of that rule, and it is written down. So is a database that could not do it, once.
 */
export const watched = (db: DatabaseService): DatabaseService => {
  const watch = <A, E, R>(work: Effect.Effect<A, E, R>) => work.pipe(
    Effect.catchIf(isBroken, (e) => Effect.die(e)),
    Effect.tapError((e) => (isOfDatabase(e) ? Effect.flatMap(db.isInside, (inside) => (inside ? Effect.void : Effect.logError(e.message))) : Effect.void)),
  );
  // Inside a transaction there is a connection already. If that is lost, so is the transaction.
  const alone = <A, E, R>(work: Effect.Effect<A, E, R>) => watch(Effect.flatMap(db.isInside, (inside) => (inside ? work : waiting(work))));
  return {
    ...db,
    all: (text, values) => alone(db.all(text, values)), one: (text, values) => alone(db.one(text, values)), run: (text, values) => alone(db.run(text, values)),
    transaction: (work, options) => watch(Effect.suspend(() => {
      let hasBegun = false;
      return waiting(db.transaction(Effect.suspend(() => { hasBegun = true; return work; }), options), () => !hasBegun);
    })),
  };
};
