/** Who did what. Only ids are kept, never what was said, and a person's name to show beside what they did. */
import { Effect } from 'effect';
import { InBrain } from './db.js';
import type { Member } from '../types.js';

export type Action = 'fed' | 'corrected' | 'struck_out' | 'erased' | 'approved' | 'rejected' | 'separated' | 'ruled' | 'skills_sought' | 'switched';

export const note = Effect.fn('audit.note')(function* (by: Member, action: Action, ids: string[] = []) {
  const sql = yield* InBrain;
  yield* remember(by);
  yield* sql.run('insert into audit (brain_id, member_id, agent, action, ids) values ($1, $2, $3, $4, $5)', [sql.brainId, by.id, by.agent, action, ids]);
});

/** Their name as it is now. Someone who has left since is still named by it. */
export const remember = Effect.fn('audit.remember')(function* ({ id, name }: Member) { const sql = yield* InBrain; return yield* sql.run('insert into people (brain_id, id, name) values ($1, $2, $3) on conflict (brain_id, id) do update set name = excluded.name where people.name <> excluded.name', [sql.brainId, id, name]); });
/** Someone's name, for a query that has their id in `column`. */
export const nameOf = (column: string): string => `(select p.name from people p where p.brain_id = $1 and p.id = ${column})`;
