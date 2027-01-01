/** What a brain spends on its organiser. Every call goes through here, so every call is counted and none passes the limit. */
import type { AccessFailure, Billing } from '@agent-access/client/effect';
import type { Database, DatabaseError } from '@agent-kit/database/effect';
import { Cause, Effect, Schema } from 'effect';
import { InBrain, inBrain } from './db.js';
import { ModelFailed, UnusableAnswer, type Organiser, type Request, type Used } from './models.js';
import { newUuid } from './random.js';
import { paidFor, unlessEnding } from './together.js';

const isUnusable = Schema.is(UnusableAnswer);

export class LimitReached extends Schema.TaggedError<LimitReached, { readonly brand: unique symbol }>()('LimitReached', { message: Schema.String }) {}

/** Who pays, for work that a person asked for. */
export interface Payer { credits: Billing; organization: string; person: string; /** Credits for a million tokens. */ price: number }

export type NotPaid = LimitReached | AccessFailure | DatabaseError;
/** A model whose calls are counted, and paid for if somebody pays. */
export type Metered = Organiser<NotPaid>;

/** Whoever stops waiting pays nothing: the credits are free again, and what the call came to is not counted. */
export const metered = Effect.fn('usage.metered')(function* (brainId: string, model: Organiser, monthlyTokenLimit: number | null, payer: Payer | null = null) {
  const database = yield* Effect.context<Database>();
  const complete = Effect.fn('usage.complete')(function* (input: Request) {
    yield* unlessEnding;
    if (monthlyTokenLimit !== null && (yield* spent(brainId)) >= monthlyTokenLimit) return yield* new LimitReached({ message: 'The monthly model limit is used up. New sources are kept and searchable, and will be organised next month or when the limit is raised.' });
    return yield* Effect.uninterruptibleMask((restore) => Effect.gen(function* () {
      const settle = payer ? yield* hold(payer, model.name, most(input)) : () => Effect.void;
      const c = yield* restore(paidFor(model.complete(input))).pipe(
        // Someone does not pay for an answer that never came or was of no use. Whoever runs the server did, so it counts for the limit.
        Effect.tapCause((why) => { const e = Cause.squash(why); return Effect.andThen(settle(0), isUnusable(e) && e.used ? count(brainId, e.used) : Effect.void); }));
      yield* settle(c.inputTokens + c.outputTokens);
      yield* count(brainId, c);
      return c;
    }));
  });
  const counted: Metered = { name: model.name, complete: (input) => Effect.provideContext(complete(input), database) };
  return counted;
});

const count = Effect.fn('usage.count')(function* (brainId: string, used: Used) {
  // A model of a program can say anything.
  if (![used.inputTokens, used.outputTokens].every(Number.isSafeInteger)) return yield* new ModelFailed({ message: `The model said that it took ${used.inputTokens} and ${used.outputTokens} tokens, and these have to be whole numbers.` });
  yield* inBrain(brainId, InBrain.use((sql) => sql.run(
    `insert into model_usage (brain_id, month, calls, input_tokens, output_tokens) values ($1, date_trunc('month', now())::date, 1, $2, $3)
     on conflict (brain_id, month) do update set calls = model_usage.calls + 1, input_tokens = model_usage.input_tokens + excluded.input_tokens, output_tokens = model_usage.output_tokens + excluded.output_tokens`,
    [brainId, used.inputTokens, used.outputTokens])));
});

/** The most tokens a call is likely to take: two letters a token, which is more than English needs, and a long answer. */
const most = (input: Request): number => Math.ceil((input.system.length + input.user.length) / 2) + 10_000;
/** Longer than any call may take. After this the credits are free again by themselves. */
const HOLD_MINUTES = 10;

const hold = Effect.fn('usage.hold')(function* ({ credits, organization, person, price }: Payer, what: string, tokens: number) {
  const cost = (n: number) => Math.ceil(n * price / 1000) / 1000;
  const { id } = yield* credits.reserve({ organization, person, reference: yield* newUuid, what: `Organising with ${what}`, credits: cost(tokens), minutes: HOLD_MINUTES });
  // Sent again once, which never charges twice. After that the work counts for more than its bill.
  const unsettled = (e: { readonly message: string }) => Effect.logWarning(`What ${what} came to could not be settled: ${e.message}`);
  return (n: number) => credits.settle({ id, credits: cost(n) }).pipe(Effect.retry({ times: 1 }), Effect.asVoid,
    Effect.catchTags({ AccessRefused: unsettled, AccessUnreachable: unsettled }));
});

const spent = Effect.fn('usage.spent')(function* (brainId: string) {
  const used = yield* inBrain(brainId, InBrain.use((sql) => sql.one<{ n: number }>(`select (input_tokens + output_tokens)::float as n from model_usage where brain_id = $1 and month = date_trunc('month', now())::date`, [brainId])));
  return used?.n ?? 0;
});
