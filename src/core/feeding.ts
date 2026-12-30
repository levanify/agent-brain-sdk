/** What should be fed next: the standing rules people's own agents follow, and the questions a brain could not answer. */
import { newId } from '../ids.js';
import { BrainError, type Gap, type Id, type Rule, type RuleInput } from '../types.js';
import type { z } from 'zod';
import type { Member } from './access.js';
import { nameOf, remember } from './audit.js';
import type { BrainSql } from './db.js';
import { clean, oneLine, sha, words } from './text.js';

export async function listRules(sql: BrainSql): Promise<Rule[]> {
  const { rows } = await sql.query<{ id: Id<'rule'>; name: string; instructions: string; schedule: string; member_id: string; owner_name: string | null; last_run_at: Date | null; paused: boolean }>(
    `select id, name, instructions, schedule, member_id, ${nameOf('member_id')} as owner_name, last_run_at, paused from rules where brain_id = $1 order by created_at`, [sql.brainId]);
  return rows.map((r) => ({ id: r.id, name: r.name, instructions: r.instructions, schedule: r.schedule, owner: r.member_id, ownerName: r.owner_name, lastRunAt: r.last_run_at?.toISOString() ?? null, paused: r.paused }));
}

export async function addRule(sql: BrainSql, by: Member, rule: z.output<typeof RuleInput>): Promise<Id<'rule'>> {
  await remember(sql, by);
  const id = newId('rule');
  await sql.query('insert into rules (brain_id, id, member_id, name, instructions, schedule) values ($1, $2, $3, $4, $5, $6)', [sql.brainId, id, by.id, rule.name, rule.instructions, rule.schedule]);
  return id;
}

const NOT_YOURS = () => new BrainError('not_found', 'There is no such rule of yours.');

/** `memberId` is whose rule it must be; null means anyone's. */
export async function removeRule(sql: BrainSql, id: string, memberId: string | null): Promise<void> {
  const { count } = await sql.query('delete from rules where brain_id = $1 and id = $2 and ($3::text is null or member_id = $3) returning id', [sql.brainId, id, memberId]);
  if (!count) throw NOT_YOURS();
}
export async function ranRule(sql: BrainSql, id: string, memberId: string): Promise<void> {
  const { count } = await sql.query('update rules set last_run_at = now() where brain_id = $1 and id = $2 and member_id = $3 returning id', [sql.brainId, id, memberId]);
  if (!count) throw NOT_YOURS();
}

/** The same question in other words, or in another order, is counted once. */
export async function addGap(sql: BrainSql, question: string): Promise<void> {
  const text = oneLine(clean(question, 300));
  if (!text) return;
  await sql.query(
    `insert into gaps (brain_id, id, key, question) values ($1, $2, $3, $4) on conflict (brain_id, key) do update set times = gaps.times + 1, last_at = now(), closed_at = null`,
    [sql.brainId, newId('gap'), sha(words(text).sort().join(' ')), text]);
}
export async function listGaps(sql: BrainSql): Promise<Gap[]> {
  const { rows } = await sql.query<{ id: Id<'gap'>; question: string; times: number; last_at: Date }>('select id, question, times, last_at from gaps where brain_id = $1 and closed_at is null order by times desc, last_at desc limit 50', [sql.brainId]);
  return rows.map((r) => ({ id: r.id, question: r.question, times: r.times, lastAt: r.last_at.toISOString() }));
}
export const closeGap = (sql: BrainSql, id: string): Promise<unknown> => sql.query('update gaps set closed_at = now() where brain_id = $1 and id = $2 and closed_at is null', [sql.brainId, id]);
