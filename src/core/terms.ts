/** The vocabulary: which kinds of thing and link a brain knows. It grows by proposal. */
import { Effect } from 'effect';
import { InBrain } from './db.js';
import type { Term, TermInput } from '../types.js';

export const listTerms = Effect.fn('terms.listTerms')(function* () {
  const sql = yield* InBrain;
  return yield* sql.all<Term>(
    `select t.name, t.kind as of, t.about, t.status, t.origin,
            (case when t.kind = 'entity' then (select count(*) from entities e where e.brain_id = t.brain_id and e.type = t.name)
              when t.kind = 'topic' then (select count(distinct l.source_id) from labels l where l.brain_id = t.brain_id and l.type = 'topic' and l.key = replace(t.name, '_', ' ')) else (select count(*) from claims c where c.brain_id = t.brain_id and c.relation = t.name) end)::int as uses
       from terms t where t.brain_id = $1 order by t.kind, uses desc, t.name`, [sql.brainId]);
});
export const addTerm = Effect.fn('terms.addTerm')(function* (t: typeof TermInput.Type) { const sql = yield* InBrain; return yield* sql.run(
  `insert into terms (brain_id, kind, name, about, origin) values ($1, $2, $3, $4, 'owner') on conflict (brain_id, kind, name) do update set about = excluded.about, status = 'active'`, [sql.brainId, t.of, t.name, t.about]); });
