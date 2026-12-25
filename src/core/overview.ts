/** A brain at a glance: how much it holds, what it is mostly about, and whether its models work. */
import type { Member } from './access.js';
import type { Brain, Entity, EntityId, Skill, Source } from '../types.js';
import type { BrainSql, Sql } from './db.js';
import { describe } from './entities.js';
import { toEntities } from './graph.js';
import { listSkills } from './skills.js';
import { latestSources } from './sources.js';

export interface Overview {
  brain: Brain; me: Member; sources: number; claims: number; entities: number; pending: number; review: number;
  top: Entity[]; latest: Source[]; skills: Pick<Skill, 'id' | 'name' | 'description'>[]; types: { type: string; n: number }[];
  model: { organiser: string | null; embedder: string | null; calls: number; tokens: number; lastError: string | null };
}

export type Holdings = Omit<Overview, 'brain' | 'me' | 'review' | 'model'> & { calls: number; tokens: number };

export async function holdings(sql: BrainSql): Promise<Holdings> {
  const counts = (await sql.query<Pick<Holdings, 'sources' | 'claims' | 'entities' | 'pending' | 'calls' | 'tokens'>>(
    `select (select count(*) from sources where brain_id = $1 and replaced_by is null)::int as sources, (select count(*) from claims where brain_id = $1 and status = 'current')::int as claims,
            (select count(*) from entities where brain_id = $1 and merged_into is null)::int as entities, (select count(*) from sources where brain_id = $1 and replaced_by is null and organised_at is null)::int as pending,
            (select coalesce(sum(calls), 0) from model_usage where brain_id = $1 and month = date_trunc('month', now())::date)::int as calls,
            (select coalesce(sum(input_tokens + output_tokens), 0) from model_usage where brain_id = $1 and month = date_trunc('month', now())::date)::float as tokens`, [sql.brainId])).rows[0]!;
  const top = (await sql.query<{ id: EntityId }>(
    `select e.id from entities e join claim_entities l on l.brain_id = e.brain_id and l.entity_id = e.id join claims c on c.brain_id = l.brain_id and c.id = l.claim_id where e.brain_id = $1 and e.merged_into is null and c.status = 'current'
      group by e.brain_id, e.id order by count(*) desc, e.id limit 12`, [sql.brainId])).rows.map((r) => r.id);
  const types = (await sql.query<{ type: string; n: number }>('select type, count(*)::int as n from entities where brain_id = $1 and merged_into is null group by type order by n desc', [sql.brainId])).rows;
  return {
    ...counts, types, top: await toEntities(sql, await describe(sql, top)), latest: await latestSources(sql, 8),
    skills: (await listSkills(sql, ['approved'])).map(({ id, name, description }) => ({ id, name, description })),
  };
}

/** The organiser's last failure is kept with the brain itself, outside what it holds. */
export const lastError = async (admin: Sql, brainId: string): Promise<string | null> =>
  (await admin.query<{ last_error: string | null }>('select last_error from brains where id = $1', [brainId])).rows[0]?.last_error ?? null;
