/** The graph. A link is a claim between two entities, so it is read from the claims and never stored twice. */
import { isId } from '../ids.js';
import type { Claim, ClaimId, Entity, EntityId } from '../types.js';
import { loadClaims } from './claims.js';
import type { BrainSql } from './db.js';
import { describe, groups, mentioned, namesAgree, type Known } from './entities.js';

/** With how many claims speak of each, under any of its merged names. One query, as a list can hold a thousand; a lookup for each and not a join, which embedded Postgres plans badly. */
export async function toEntities(sql: BrainSql, known: Known[]): Promise<Entity[]> {
  if (!known.length) return [];
  const { members } = await groups(sql);
  const pairs = known.flatMap((e) => members(e.id).map((id) => [id, e.id] as const));
  const { rows } = await sql.query<{ id: EntityId; n: number }>(
    `select h.id, (select count(distinct c.claim_id) from claim_entities c where c.brain_id = $1 and c.entity_id = any(h.members))::int as n
       from (select id, array_agg(member) as members from unnest($2::text[], $3::text[]) x(member, id) group by id) h`,
    [sql.brainId, pairs.map(([member]) => member), pairs.map(([, id]) => id)]);
  const claims = new Map(rows.map((r) => [r.id, r.n]));
  return known.map((e) => ({ id: e.id, type: e.type, name: e.name, also: [...e.names, ...e.mails], claims: claims.get(e.id) ?? 0 }));
}

export interface Link { claim: Claim; hop: number }
const PER_ENTITY = 25;

/**
 * Walk outwards from an entity, or towards another one. The best-supported, latest links of each entity
 * are followed first and only so many of them, so one famous name cannot drag in the whole brain.
 */
export async function related(sql: BrainSql, from: EntityId, options: { to?: EntityId | undefined; hops?: number | undefined; limit?: number }): Promise<Link[]> {
  const { root, members } = await groups(sql);
  const goal = options.to ? root(options.to) : null;
  const hops = goal ? 4 : Math.min(options.hops ?? 1, 3);
  const limit = options.limit ?? 40;
  const came = new Map<EntityId, { via: ClaimId; from: EntityId } | null>([[root(from), null]]);
  const links = new Map<ClaimId, number>();
  let edge = [root(from)];
  for (let hop = 1; hop <= hops && edge.length && (goal ? !came.has(goal) : links.size < limit); hop++) {
    const ids = edge.flatMap(members);
    const { rows } = await sql.query<{ id: ClaimId; here: EntityId; there: EntityId }>(
      `select x.id, x.here, o.entity_id as there from (
         select c.id, h.here, row_number() over (partition by h.here order by c.trust desc, coalesce(c.valid_from, c.created_at) desc) as place
           from unnest($2::text[]) h(here) join claim_entities l on l.brain_id = $1 and l.entity_id = h.here join claims c on c.brain_id = $1 and c.id = l.claim_id and c.status <> 'past'
          where exists (select 1 from claim_entities o where o.brain_id = $1 and o.claim_id = c.id and o.entity_id <> h.here)) x
         join claim_entities o on o.brain_id = $1 and o.claim_id = x.id and o.entity_id <> x.here
        where x.place <= ${PER_ENTITY} order by x.here, x.place, o.place`, [sql.brainId, ids]);
    const next: EntityId[] = [];
    for (const r of rows) {
      const [here, there] = [root(r.here), root(r.there)];
      if (here === there) continue;
      if (!goal && links.size < limit && !links.has(r.id)) links.set(r.id, hop);
      if (!came.has(there)) { came.set(there, { via: r.id, from: here }); next.push(there); }
    }
    edge = next;
  }
  if (goal) {
    if (!came.has(goal)) return [];
    const path: ClaimId[] = [];
    for (let at = came.get(goal); at; at = came.get(at.from)) path.unshift(at.via);
    return (await loadClaims(sql, path)).map((claim, i) => ({ claim, hop: i + 1 }));
  }
  return (await loadClaims(sql, [...links.keys()])).map((claim) => ({ claim, hop: links.get(claim.id)! }));
}

/** An entity by id, or by any name it goes by. Several come back when a name is shared. */
export async function lookup(sql: BrainSql, idOrName: string): Promise<Known[]> {
  if (isId('entity', idOrName)) return describe(sql, [idOrName]);
  const near = await mentioned(sql, idOrName, [idOrName], 12);
  const exact = near.filter((e) => [e.name, ...e.names, ...e.mails].some((n) => n.toLowerCase() === idOrName.trim().toLowerCase()));
  return exact.length ? exact : near.filter((e) => [e.name, ...e.names].some((n) => namesAgree(n, idOrName)));
}

/** The best-connected entities, of one type or all. */
export async function listEntities(sql: BrainSql, options: { type?: string | undefined; limit: number }): Promise<Entity[]> {
  const { rows } = await sql.query<{ id: EntityId }>(
    `select e.id from entities e left join claim_entities c on c.brain_id = e.brain_id and c.entity_id = e.id
      where e.brain_id = $1 and e.merged_into is null and ($2::text is null or e.type = $2) group by e.brain_id, e.id order by count(c.claim_id) desc, e.name limit $3`, [sql.brainId, options.type ?? null, options.limit]);
  return toEntities(sql, await describe(sql, rows.map((r) => r.id)));
}

export interface Drawing { nodes: { id: EntityId; type: string; name: string; weight: number }[]; links: { from: EntityId; to: EntityId; relation: string }[] }

/** The whole graph, thinned to its best-connected part, for drawing. */
export async function drawing(sql: BrainSql, limit: number): Promise<Drawing> {
  const { root } = await groups(sql);
  const { rows } = await sql.query<{ subject: EntityId; object: EntityId; relation: string }>(`select c.subject, l.entity_id as object, c.relation from claim_entities l join claims c on c.brain_id = l.brain_id and c.id = l.claim_id where l.brain_id = $1 and l.place > 0 and c.status <> 'past' limit 5000`, [sql.brainId]);
  const weight = new Map<EntityId, number>();
  const links = new Map<string, Drawing['links'][number]>();
  for (const r of rows) {
    const [from, to] = [root(r.subject), root(r.object)];
    if (from === to) continue;
    links.set([from, to, r.relation].join(), { from, to, relation: r.relation });
    for (const id of [from, to]) weight.set(id, (weight.get(id) ?? 0) + 1);
  }
  const top = new Set([...weight].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([id]) => id));
  return { nodes: (await describe(sql, [...top])).map((e) => ({ id: e.id, type: e.type, name: e.name, weight: weight.get(e.id) ?? 0 })), links: [...links.values()].filter((l) => top.has(l.from) && top.has(l.to)) };
}
