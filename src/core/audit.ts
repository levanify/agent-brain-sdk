/** Who did what. Only ids are kept, never what was said. */
import type { BrainSql } from './db.js';

export type Action = 'fed' | 'corrected' | 'struck_out' | 'erased' | 'approved' | 'rejected' | 'separated' | 'skills_sought';

export const note = (sql: BrainSql, memberId: string, action: Action, ids: string[] = []): Promise<unknown> =>
  sql.query('insert into audit (brain_id, member_id, action, ids) values ($1, $2, $3, $4)', [sql.brainId, memberId, action, ids]);
