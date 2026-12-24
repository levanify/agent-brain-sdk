/** What a brain spends on its organiser. Every call goes through here, so every call is counted and none passes the limit. */
import type { Db } from './db.js';
import type { Organiser } from './models.js';

export class LimitReached extends Error { override name = 'LimitReached'; }

export function metered(db: Db, brainId: string, model: Organiser, monthlyTokenLimit: number | null): Organiser {
  return {
    name: model.name,
    complete: async (input) => {
      if (monthlyTokenLimit !== null && await spent(db, brainId) >= monthlyTokenLimit) throw new LimitReached('The monthly model limit is used up. New sources are kept and searchable, and will be organised next month or when the limit is raised.');
      const c = await model.complete(input);
      await db.inBrain(brainId, (sql) => sql.query(
        `insert into model_usage (brain_id, month, calls, input_tokens, output_tokens) values ($1, date_trunc('month', now())::date, 1, $2, $3)
         on conflict (brain_id, month) do update set calls = model_usage.calls + 1, input_tokens = model_usage.input_tokens + excluded.input_tokens, output_tokens = model_usage.output_tokens + excluded.output_tokens`,
        [brainId, c.inputTokens, c.outputTokens]));
      return c;
    },
  };
}

const spent = (db: Db, brainId: string): Promise<number> => db.inBrain(brainId, async (sql) =>
  (await sql.query<{ n: number }>(`select (input_tokens + output_tokens)::float as n from model_usage where brain_id = $1 and month = date_trunc('month', now())::date`, [brainId])).rows[0]?.n ?? 0);
