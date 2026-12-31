/** Tells Agent Access what an agent did, so that those who run an organisation see it. */
import { AccessRefused, AccessUnreachable, type AgentIdentity, type Done } from '@agent-access/client/effect';
import { Cause, Clock, Context, Effect, Exit, Schema } from 'effect';
import { REFUSALS } from '../errors.js';

/** All that a report needs to know of an agent. A link carries it too, for what is done with it later. */
export interface Acting extends Pick<AgentIdentity, 'organization'> { person: { id: string }; agent: { id: string } }

const Inside = Context.Reference<boolean>('agent-brain/report/Inside', { defaultValue: () => false });
const isRefusal = Schema.is(Schema.Union([...REFUSALS, AccessRefused, AccessUnreachable]));
const outcomeOf = (exit: Exit.Exit<unknown, unknown>): Done['outcome'] => (Exit.isSuccess(exit) ? 'ok' : isRefusal(Cause.squash(exit.cause)) ? 'refused' : 'failed');

export type Tell = (done: Done) => Effect.Effect<void>;
/** A tool uses several methods of a brain, and some of those use others. Only the outermost is what the agent did, so only that is told. */
export const telling = <A, E, R>(tell: Tell | undefined, action: string, item: () => string | undefined, run: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> => (!tell ? run : Effect.gen(function* () {
  if (yield* Inside) return yield* run;
  const started = yield* Clock.currentTimeNanos;
  return yield* Effect.onExit(untold(run), Effect.fnUntraced(function* (exit) {
    const ended = yield* Clock.currentTimeNanos;
    yield* tell({ action, outcome: outcomeOf(exit), item: item(), ms: Number(ended - started) / 1e6 });
  }));
}));
/** For what the server does by itself while an agent is there. */
export const untold = <A, E, R>(run: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> => Effect.provideService(run, Inside, true);
/** The id in what was asked, if it is one. Never anything else: that is what somebody wrote. */
export const idIn = (text: unknown): string | undefined => (typeof text === 'string' ? /^[a-z]_[0-9a-f]{16}(?=#|$)/.exec(text)?.[0] : undefined);
