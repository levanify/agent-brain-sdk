/** Looking through everything a brain holds: every email, file and fact, page by page, and what filters kept out. */
import type { z } from 'zod';
import type { ClaimId, Look, LookInput, SourceId } from '../types.js';
import { loadClaims } from './claims.js';
import type { BrainSql } from './db.js';
import { leftOut } from './policy.js';
import { COLUMNS, toSource, type SourceRow } from './sources.js';

const like = (words: string) => `%${words.replace(/[\\%_]/g, '\\$&')}%`;

export async function look(sql: BrainSql, q: z.output<typeof LookInput>, me: { id: string; owner: boolean }): Promise<Look> {
  const nothing: Look = { total: 0, sources: [], claims: [], leftOut: [] };
  const mine = q.mine ? me.id : null;
  const words = q.words ? like(q.words) : null;
  if (q.show === 'left_out') {
    // It was kept out of the brain, so not everyone in the brain gets to see that it exists.
    const all = await leftOut(sql, { member: me.owner ? mine : me.id, words, limit: q.limit, offset: q.offset });
    return { ...nothing, total: all.total, leftOut: all.rows };
  }
  if (q.show === 'facts') {
    const which = `from claims c where c.brain_id = $1 and ($2::text is null or exists (select 1 from evidence e where e.brain_id = $1 and e.claim_id = c.id and exists (select 1 from sources s where s.brain_id = $1 and s.id = e.source_id and s.fed_by = $2))) and ($3::text is null or c.text ilike $3)`;
    const total = (await sql.query<{ n: number }>(`select count(*)::int as n ${which}`, [sql.brainId, mine, words])).rows[0]!.n;
    const ids = (await sql.query<{ id: ClaimId }>(`select c.id ${which} order by c.created_at desc, c.id limit $4 offset $5`, [sql.brainId, mine, words, q.limit, q.offset])).rows.map((r) => r.id);
    return { ...nothing, total, claims: await loadClaims(sql, ids) };
  }
  const which = `from sources where brain_id = $1 and replaced_by is null and ($2::text is null or fed_by = $2) and ($3::text is null or title ilike $3 or author ilike $3 or file_name ilike $3)
    and (not to_screen or fed_by = $4 or $5) and ${{ all: 'true', emails: `kind = 'email'`, files: `kind <> 'email'` }[q.show]}`;
  const given = [sql.brainId, mine, words, me.id, me.owner];
  const total = (await sql.query<{ n: number }>(`select count(*)::int as n ${which}`, given)).rows[0]!.n;
  const rows = (await sql.query<SourceRow>(`select ${COLUMNS} ${which} order by fed_at desc, id limit $6 offset $7`, [...given, q.limit, q.offset])).rows;
  const more = new Map((await sql.query<{ id: SourceId; claims: number; inside: number; came_with: string | null }>(
    `select x.id, (select count(*) from evidence e where e.brain_id = $1 and e.source_id = x.id)::int as claims, (select count(*) from attachments a where a.brain_id = $1 and a.parent_id = x.id)::int as inside,
            (select s.title from attachments a join sources s on s.brain_id = $1 and s.id = a.parent_id where a.brain_id = $1 and a.child_id = x.id and s.replaced_by is null and (not s.to_screen or s.fed_by = $3 or $4) order by s.at limit 1) as came_with
       from unnest($2::text[]) x(id)`, [sql.brainId, rows.map((r) => r.id), me.id, me.owner])).rows.map((r) => [r.id, r]));
  return { ...nothing, total, sources: rows.map((r) => ({ ...toSource(r), claims: more.get(r.id)!.claims, inside: more.get(r.id)!.inside, cameWith: more.get(r.id)!.came_with })) };
}
