/** What is inside the engine, for tests and evals, which speak in promises. No program has these: the package does not export them. */
import { Effect } from 'effect';
import { due as dueOf } from '../src/core/upkeep.js';
import { settings as settingsOf, type Env } from '../src/config.js';
import { InBrain } from '../src/core/db.js';
import { embedPending as embedOf } from '../src/core/embed.js';
import { merge as mergeOf, suggestMerge as suggestOf } from '../src/core/entities.js';
import { erase as eraseOf, feed as feedOf } from '../src/core/feed.js';
import { label } from '../src/core/labeller.js';
import { ModelFailed, UnusableAnswer } from '../src/core/models.js';
import { organise } from '../src/core/organise.js';
import { search as searchOf } from '../src/core/search.js';
import { runOn, type BrainSql, type Db, type Embedder, type Organiser } from '../src/promises.js';

const failed = (reason: unknown) => (reason instanceof UnusableAnswer ? reason : new ModelFailed({ message: reason instanceof Error ? reason.message : String(reason), reason }));
const lifted = (o: Organiser) => ({ name: o.name, complete: (input: Parameters<Organiser['complete']>[0]) => Effect.tryPromise({ try: () => o.complete(input), catch: failed }) });
/** Work inside a transaction that promise code has open. */
const on = <A, E>(sql: BrainSql, work: Effect.Effect<A, E, InBrain>): Promise<A> => Effect.runPromise(Effect.provideService(work, InBrain, {
  brainId: sql.brainId,
  all: <T extends object>(text: string, values: readonly unknown[] = []) => Effect.promise(() => sql.query<T>(text, [...values]).then(({ rows }) => rows)),
  one: <T extends object>(text: string, values: readonly unknown[] = []) => Effect.promise((): Promise<T | undefined> => sql.query<T>(text, [...values]).then(({ rows }) => rows[0])),
  run: (text: string, values: readonly unknown[] = []) => Effect.promise(() => sql.query(text, [...values]).then(({ count }) => count)),
}));

export const feed = (sql: BrainSql, ...asked: Parameters<typeof feedOf>) => on(sql, feedOf(...asked));
export const erase = (sql: BrainSql, ...asked: Parameters<typeof eraseOf>) => on(sql, eraseOf(...asked));
export const search = (sql: BrainSql, ...asked: Parameters<typeof searchOf>) => on(sql, searchOf(...asked));
export const merge = (sql: BrainSql, ...asked: Parameters<typeof mergeOf>) => on(sql, mergeOf(...asked));
export const suggestMerge = (sql: BrainSql, ...asked: Parameters<typeof suggestOf>) => on(sql, suggestOf(...asked));
export const due = (db: Db, which?: Parameters<typeof dueOf>[0]) => runOn(db, dueOf(which));
export const embedPending = (db: Db, brain: string, e: Embedder) => runOn(db, embedOf(brain, { name: e.name, embed: (texts) => Effect.tryPromise({ try: () => e.embed(texts), catch: (reason) => new ModelFailed({ message: String(reason), reason }) }) }));
export class OrganiseWorker {
  constructor(private readonly db: Db, private readonly model: Organiser, private readonly atOnce?: number) {}
  run(brain: string, signal?: AbortSignal) { return runOn(this.db, organise(brain, lifted(this.model), this.atOnce), { signal }); }
}
export class LabelWorker {
  constructor(private readonly db: Db, private readonly model: Organiser) {}
  run(brain: string, signal?: AbortSignal) { return runOn(this.db, label(brain, lifted(this.model)), { signal }); }
}
export const settings = (env?: Env) => Effect.runSync(settingsOf(env));
