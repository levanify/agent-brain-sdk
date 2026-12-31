/** A brain at a glance: how much it holds, what it is mostly about, and whether its models work. */
import { Effect } from 'effect';
import { Database } from '@agent-kit/database/effect';
import { InBrain } from './db.js';
import type { Overview } from '../types.js';
import { listEntities } from './graph.js';
import { listSkills } from './skills.js';
import { latestSources } from './sources.js';

export type Holdings = Omit<Overview, 'brain' | 'me' | 'review' | 'on' | 'model'> & { calls: number; tokens: number };

export const holdings = Effect.fn('overview.holdings')(function* ({ facts, labels }: { facts: boolean; labels: boolean }) {
  const sql = yield* InBrain;
  const counts = (yield* sql.one<Pick<Holdings, 'sources' | 'claims' | 'entities' | 'pending' | 'calls' | 'tokens'>>(
    `select (select count(*) from sources where brain_id = $1 and replaced_by is null)::int as sources, (select count(*) from claims where brain_id = $1 and status = 'current')::int as claims,
            (select count(*) from entities where brain_id = $1 and merged_into is null)::int as entities, (select count(*) from sources where brain_id = $1 and replaced_by is null and (($2 and organised_at is null) or ($3 and labelled_at is null)))::int as pending,
            (select coalesce(sum(calls), 0) from model_usage where brain_id = $1 and month = date_trunc('month', now())::date)::int as calls,
            (select coalesce(sum(input_tokens + output_tokens), 0) from model_usage where brain_id = $1 and month = date_trunc('month', now())::date)::float as tokens`, [sql.brainId, facts, labels]))!;
  const types = yield* sql.all<{ type: string; n: number }>('select type, count(*)::int as n from entities where brain_id = $1 and merged_into is null group by type order by n desc', [sql.brainId]);
  return {
    ...counts, types, top: (yield* listEntities({ limit: 12 })).entities, latest: yield* latestSources(8),
    skills: (yield* listSkills(['approved'])).map(({ id, name, description }) => ({ id, name, description })),
  };
});

/** The organiser's last failure is kept with the brain itself, outside what it holds. */
export const lastError = Effect.fn('overview.lastError')(function* (brainId: string) {
  const db = yield* Database;
  return (yield* db.one<{ last_error: string | null }>('select last_error from brains where id = $1', [brainId]))?.last_error ?? null;
});
