/**
 * Several at once, each to its end. What was asked of a model or a parser is paid for, so a bug in one of them must not
 * end the others: they would be asked again.
 */
import { Cause, Effect, Exit, Option, Result } from 'effect';

export const errorsOf = <A, E>(all: readonly Exit.Exit<A, E>[]): E[] => all.flatMap((e) => (Exit.isFailure(e) ? Option.toArray(Cause.findErrorOption(e.cause)) : []));
/** The first bug, once the others are done and saved. */
export const tellBugs = Effect.fnUntraced(function* (all: readonly Exit.Exit<unknown, unknown>[]) {
  for (const e of all) {
    const found = Exit.isFailure(e) ? Cause.findError(e.cause) : null;
    if (found && Result.isFailure(found)) return yield* Effect.failCause(found.failure);
  }
});
