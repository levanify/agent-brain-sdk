/**
 * Calls that somebody pays for: to a model, or to a parser. One that breaks must not end those beside it, and a stop must
 * not lose what came back before it, or the same is asked and paid for again. So whatever asks several at once does it
 * with `each` or `untilOneFails`, and whatever waits for one does it with `paidFor`.
 */
import { Cause, Context, Deferred, type Duration, Effect, Exit, Fiber } from 'effect';

/** Every one to its end, whatever becomes of the others, and what became of each. */
export const each = <A, B, E, R>(items: readonly A[], job: (item: A, i: number) => Effect.Effect<B, E, R>): Effect.Effect<Exit.Exit<B, E>[], never, R> =>
  Effect.forEach(items, (item, i) => Effect.exit(job(item, i)), { concurrency: 'unbounded' });

const causes = <E>(all: readonly Exit.Exit<unknown, E>[]) => all.flatMap((e) => (Exit.isFailure(e) ? [e.cause] : []));
/** What failed, in order. A stop comes first: then nothing else is told. */
export const failures = <E, E2 = never>(all: readonly Exit.Exit<unknown, E>[], more: readonly Exit.Exit<unknown, E2>[] = []): Cause.Cause<E | E2>[] => {
  const found: Cause.Cause<E | E2>[] = [...causes(all), ...causes(more)];
  return found.sort((a, b) => Number(Cause.hasInterrupts(b)) - Number(Cause.hasInterrupts(a)));
};

/** After a failure none is begun any more. Those that are under way are finished, and then it fails. */
export const untilOneFails = Effect.fnUntraced(function* <A, B, E, R>(items: readonly A[], job: (item: A) => Effect.Effect<B, E, R>, atOnce: number) {
  const ended: Exit.Exit<B, E>[] = [];
  const all = yield* Effect.forEach(items, (item) => Effect.suspend(() => (failures(ended).length ? Effect.succeed([]) : Effect.exit(job(item)).pipe(
    Effect.map((exit) => { ended.push(exit); return Exit.isSuccess(exit) ? [exit.value] : []; })))), { concurrency: atOnce });
  for (const why of failures(ended)) return yield* Effect.failCause(why);
  return all.flatMap((b) => b);
});

/** Given once the work has to end. */
const Ending = Context.Reference<Deferred.Deferred<void> | null>('agent-brain-sdk/core/together/Ending', { defaultValue: () => null });
/** Goes no further if the work has to end. */
export const unlessEnding = Effect.flatMap(Ending, (ending) => (ending && Deferred.isDoneUnsafe(ending) ? Effect.interrupt : Effect.void));
/** An answer that somebody pays for. Once the work has to end, nobody waits for it any longer, or not much longer. */
export const paidFor = <A, E, R>(call: Effect.Effect<A, E, R>, longer: Duration.Input = 0): Effect.Effect<A, E, R> => Effect.flatMap(Ending, (ending) => (ending
  ? Effect.andThen(unlessEnding, Effect.raceFirst(call, Deferred.await(ending).pipe(Effect.andThen(Effect.sleep(longer)), Effect.andThen(Effect.interrupt)))) : call));

/** Hosts kill what does not stop soon, and requests that are open get their time after this. */
const LAST = '2 seconds';
/** Interrupting it ends only the waiting for `paidFor`. What came back before is saved, for which there is a moment. */
export const savingWhatCame = <A, E, R>(work: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> => Effect.uninterruptibleMask((restore) => Effect.gen(function* () {
  const ending = yield* Deferred.make<void>();
  const running = yield* Effect.forkChild(Effect.provideService(work, Ending, ending));
  return yield* restore(Fiber.join(running)).pipe(Effect.onInterrupt(() => Deferred.succeed(ending, undefined).pipe(
    Effect.andThen(Effect.timeoutOption(Fiber.await(running), LAST)), Effect.andThen(Fiber.interrupt(running)))));
}));
