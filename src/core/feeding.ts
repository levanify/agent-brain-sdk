/** What should be fed next: the standing rules people's own agents follow, and the questions a brain could not answer. */
import { Effect } from 'effect';
import { InBrain } from './db.js';
import { NotFound } from '../errors.js';
import { newId } from './random.js';
import { type Id, type RuleInput } from '../types.js';
import type { Member } from '../types.js';
import { nameOf, remember } from './audit.js';
import { clean, oneLine, sha, words } from '../rules/text.js';

export const listRules = Effect.fn('feeding.listRules')(function* () {
  const sql = yield* InBrain;
  const rows = yield* sql.all<{ id: Id<'rule'>; name: string; instructions: string; schedule: string; member_id: string; owner_name: string | null; last_run_at: Date | null; paused: boolean }>(
    `select id, name, instructions, schedule, member_id, ${nameOf('member_id')} as owner_name, last_run_at, paused from rules where brain_id = $1 order by created_at`, [sql.brainId]);
  return rows.map((r) => ({ id: r.id, name: r.name, instructions: r.instructions, schedule: r.schedule, owner: r.member_id, ownerName: r.owner_name, lastRunAt: r.last_run_at?.toISOString() ?? null, paused: r.paused }));
});

export const addRule = Effect.fn('feeding.addRule')(function* (by: Member, rule: typeof RuleInput.Type) {
  const sql = yield* InBrain;
  yield* remember(by);
  const id = yield* newId('rule');
  yield* sql.run('insert into rules (brain_id, id, member_id, name, instructions, schedule) values ($1, $2, $3, $4, $5, $6)', [sql.brainId, id, by.id, rule.name, rule.instructions, rule.schedule]);
  return id;
});

const NOT_YOURS = () => new NotFound({ message: 'There is no such rule of yours.' });

/** `memberId` is whose rule it must be; null means anyone's. */
export const removeRule = Effect.fn('feeding.removeRule')(function* (id: string, memberId: string | null) {
  const sql = yield* InBrain;
  const count = yield* sql.run('delete from rules where brain_id = $1 and id = $2 and ($3::text is null or member_id = $3) returning id', [sql.brainId, id, memberId]);
  if (!count) return yield* NOT_YOURS();
});
export const ranRule = Effect.fn('feeding.ranRule')(function* (id: string, memberId: string) {
  const sql = yield* InBrain;
  const count = yield* sql.run('update rules set last_run_at = now() where brain_id = $1 and id = $2 and member_id = $3 returning id', [sql.brainId, id, memberId]);
  if (!count) return yield* NOT_YOURS();
});

/** The same question in other words, or in another order, is counted once. */
export const addGap = Effect.fn('feeding.addGap')(function* (question: string) {
  const sql = yield* InBrain;
  const text = oneLine(clean(question, 300));
  if (!text) return;
  yield* sql.run(
    `insert into gaps (brain_id, id, key, question) values ($1, $2, $3, $4) on conflict (brain_id, key) do update set times = gaps.times + 1, last_at = now(), closed_at = null`,
    [sql.brainId, yield* newId('gap'), sha(words(text).sort().join(' ')), text]);
});
export const listGaps = Effect.fn('feeding.listGaps')(function* () {
  const sql = yield* InBrain;
  const rows = yield* sql.all<{ id: Id<'gap'>; question: string; times: number; last_at: Date }>('select id, question, times, last_at from gaps where brain_id = $1 and closed_at is null order by times desc, last_at desc limit 50', [sql.brainId]);
  return rows.map((r) => ({ id: r.id, question: r.question, times: r.times, lastAt: r.last_at.toISOString() }));
});
export const closeGap = Effect.fn('feeding.closeGap')(function* (id: string) { const sql = yield* InBrain; return yield* sql.run('update gaps set closed_at = now() where brain_id = $1 and id = $2 and closed_at is null', [sql.brainId, id]); });
