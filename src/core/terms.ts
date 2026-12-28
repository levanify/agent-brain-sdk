/** The vocabulary: which kinds of thing and link a brain knows. It grows by proposal. */
import type { z } from 'zod';
import type { Term, TermInput } from '../types.js';
import type { BrainSql } from './db.js';

export async function listTerms(sql: BrainSql): Promise<Term[]> {
  return (await sql.query<Term>(
    `select t.name, t.kind as of, t.about, t.status, t.origin,
            (case when t.kind = 'entity' then (select count(*) from entities e where e.brain_id = t.brain_id and e.type = t.name)
              when t.kind = 'topic' then (select count(distinct l.source_id) from labels l where l.brain_id = t.brain_id and l.type = 'topic' and l.key = replace(t.name, '_', ' ')) else (select count(*) from claims c where c.brain_id = t.brain_id and c.relation = t.name) end)::int as uses
       from terms t where t.brain_id = $1 order by t.kind, uses desc, t.name`, [sql.brainId])).rows;
}
export const addTerm = (sql: BrainSql, t: z.output<typeof TermInput>): Promise<unknown> => sql.query(
  `insert into terms (brain_id, kind, name, about, origin) values ($1, $2, $3, $4, 'owner') on conflict (brain_id, kind, name) do update set about = excluded.about, status = 'active'`, [sql.brainId, t.of, t.name, t.about]);
