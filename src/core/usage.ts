/** What a brain spends on its organiser. Every call goes through here, so every call is counted and none passes the limit. */
import { randomUUID } from 'node:crypto';
import type { Billing } from '@agent-access/client';
import type { Db } from './db.js';
import { type Organiser, type Request, UnusableAnswer, type Used } from './models.js';

export class LimitReached extends Error { override name = 'LimitReached'; }

/** Who pays, for work that a person asked for. */
export interface Payer { credits: Billing; organization: string; person: string; /** Credits for a million tokens. */ price: number }

/** Nobody waits for the work any longer once the signal is given. What comes of it later is dropped. */
const untilStopped = <T>(signal: AbortSignal | undefined, work: () => Promise<T>): Promise<T> => (!signal ? work() : new Promise<T>((resolve, reject) => {
  const stop = () => { reject(signal.reason as Error); };
  if (signal.aborted) { stop(); return; }
  signal.addEventListener('abort', stop, { once: true });
  work().then(resolve, reject).finally(() => { signal.removeEventListener('abort', stop); });
}));

export function metered(db: Db, brainId: string, model: Organiser, monthlyTokenLimit: number | null, payer: Payer | null = null, signal?: AbortSignal): Organiser {
  return {
    name: model.name,
    complete: (input) => untilStopped(signal, async () => {
      if (monthlyTokenLimit !== null && await spent(db, brainId) >= monthlyTokenLimit) throw new LimitReached('The monthly model limit is used up. New sources are kept and searchable, and will be organised next month or when the limit is raised.');
      const settle = payer && await hold(payer, model.name, most(input));
      // Someone does not pay for an answer that never came or was of no use. Whoever runs the server did, so it counts for the limit.
      const c = await model.complete(input).catch(async (e: unknown) => { await settle?.(0); if (!signal?.aborted && e instanceof UnusableAnswer && e.used) await count(db, brainId, e.used); throw e; });
      if (signal?.aborted) { await settle?.(0); return c; }
      await settle?.(c.inputTokens + c.outputTokens);
      await count(db, brainId, c);
      return c;
    }),
  };
}

const count = (db: Db, brainId: string, used: Used) => db.inBrain(brainId, (sql) => sql.query(
  `insert into model_usage (brain_id, month, calls, input_tokens, output_tokens) values ($1, date_trunc('month', now())::date, 1, $2, $3)
   on conflict (brain_id, month) do update set calls = model_usage.calls + 1, input_tokens = model_usage.input_tokens + excluded.input_tokens, output_tokens = model_usage.output_tokens + excluded.output_tokens`,
  [brainId, used.inputTokens, used.outputTokens]));

/** The most tokens a call is likely to take: two letters a token, which is more than English needs, and a long answer. */
const most = (input: Request): number => Math.ceil((input.system.length + input.user.length) / 2) + 10_000;
/** Longer than any call may take. After this the credits are free again by themselves. */
const HOLD_MINUTES = 10;

async function hold({ credits, organization, person, price }: Payer, what: string, tokens: number): Promise<(tokens: number) => Promise<void>> {
  const cost = (n: number) => Math.ceil(n * price / 1000) / 1000;
  const { id } = await credits.reserve({ organization, person, reference: randomUUID(), what: `Organising with ${what}`, credits: cost(tokens), minutes: HOLD_MINUTES });
  const settle = (n: number) => credits.settle({ id, credits: cost(n) });
  // Sent again once, which never charges twice. After that the work counts for more than its bill.
  return async (n) => { await settle(n).catch(() => settle(n)).catch(() => {}); };
}

const spent = (db: Db, brainId: string): Promise<number> => db.inBrain(brainId, async (sql) =>
  (await sql.query<{ n: number }>(`select (input_tokens + output_tokens)::float as n from model_usage where brain_id = $1 and month = date_trunc('month', now())::date`, [brainId])).rows[0]?.n ?? 0);
