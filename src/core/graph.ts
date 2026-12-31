/** The graph. A link is a claim between two entities, so it is read from the claims and never stored twice. */
import { Effect } from 'effect';
import { InBrain } from './db.js';
import { isId } from '../ids.js';
import type { Claim, ClaimId, EntityId, EntityRef } from '../types.js';
import { claimTime, loadClaims } from './claims.js';
import { written } from '../rules/dates.js';
import { describe, groups, mentioned } from './entities.js';
import { nameKey, namesAgree, type Known } from '../rules/names.js';

/** With how many claims speak of each, under any of its merged names. One query, as a list can hold a thousand; a lookup for each and not a join, which embedded Postgres plans badly. */
export const toEntities = Effect.fn('graph.toEntities')(function* (known: Known[]) {
  const sql = yield* InBrain;
  if (!known.length) return [];
  const { members } = yield* groups();
  const pairs = known.flatMap((e) => members(e.id).map((id) => [id, e.id] as const));
  const rows = yield* sql.all<{ id: EntityId; claims: number; sources: number; latest: Date | null }>(
    `select h.id, (select count(distinct c.claim_id) from claim_entities c where c.brain_id = $1 and c.entity_id = any(h.members))::int as claims, s.sources, s.latest
       from (select id, array_agg(member) as members from unnest($2::text[], $3::text[]) x(member, id) group by id) h
       cross join lateral (select count(*)::int as sources, max(${written('s')}) as latest from sources s where s.brain_id = $1 and s.id = any(array(
         select l.source_id from names n join labels l on l.brain_id = $1 and l.key = n.key where n.brain_id = $1 and n.entity_id = any(h.members)
         union select e.source_id from claim_entities c join evidence e on e.brain_id = $1 and e.claim_id = c.claim_id where c.brain_id = $1 and c.entity_id = any(h.members)))) s`,
    [sql.brainId, pairs.map(([member]) => member), pairs.map(([, id]) => id)]);
  const held = new Map(rows.map((r) => [r.id, r]));
  return known.map((e) => { const h = held.get(e.id); return { id: e.id, type: e.type, name: e.name, also: [...e.names, ...e.mails], claims: h?.claims ?? 0, sources: h?.sources ?? 0, latest: h?.latest?.toISOString() ?? null }; });
});

export interface Link { claim: Claim; hop: number }
const PER_ENTITY = 25;
/** That two are linked through a city, or through something with more claims than this, such as the owner of the mailbox, says nothing about them. */
const CROWDED = 150;

/**
 * Walk outwards from an entity, or towards another one. The best-supported, latest links of each entity
 * are followed first and only so many of them, so one famous name cannot drag in the whole brain. Between two, a way around
 * what is linked to everything is looked for first.
 */
export const related = Effect.fn('graph.related')(function* (from: EntityId, options: { to?: EntityId | undefined; hops?: number | undefined; limit?: number }) {
  const around = options.to ? (yield* walk(from, { ...options, around: true })) : [];
  return around.length ? around : yield* walk(from, options);
});
const walk = Effect.fn('graph.walk')(function* (from: EntityId, options: { to?: EntityId | undefined; hops?: number | undefined; limit?: number; around?: boolean }) {
  const sql = yield* InBrain;
  const { root, members } = yield* groups();
  const goal = options.to ? root(options.to) : null;
  const hops = goal ? 4 : Math.min(options.hops ?? 1, 3);
  const limit = options.limit ?? 40;
  const came = new Map<EntityId, { via: ClaimId; from: EntityId } | null>([[root(from), null]]);
  const links = new Map<ClaimId, number>();
  let edge = [root(from)];
  for (let hop = 1; hop <= hops && edge.length && (goal ? !came.has(goal) : links.size < limit); hop++) {
    const ids = edge.flatMap(members);
    const rows = yield* sql.all<{ id: ClaimId; here: EntityId; there: EntityId }>(
      `select x.id, x.here, o.entity_id as there from (
         select c.id, h.here, row_number() over (partition by h.here order by c.trust desc, ${claimTime('c')} desc) as place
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
    if (options.around && next.length) {
      const busy = yield* sql.all<{ id: EntityId }>(
        `select id from unnest($2::text[]) h(id) where exists (select 1 from entities where brain_id = $1 and id = h.id and type = 'place') or (select count(*) from (select 1 from claim_entities where brain_id = $1 and entity_id = h.id limit ${CROWDED + 1}) x) > ${CROWDED}`, [sql.brainId, next.flatMap(members)]);
      const skip = new Set(busy.map((b) => root(b.id)));
      edge = next.filter((id) => !skip.has(id));
    }
  }
  if (goal) {
    if (!came.has(goal)) return [];
    const path: ClaimId[] = [];
    for (let at = came.get(goal); at; at = came.get(at.from)) path.unshift(at.via);
    return (yield* loadClaims(path)).map((claim, i) => ({ claim, hop: i + 1 }));
  }
  return (yield* loadClaims([...links.keys()])).map((claim) => ({ claim, hop: links.get(claim.id)! }));
});

/** An entity by id, or by any name it goes by. Several come back when a name is shared. */
export const lookup = Effect.fn('graph.lookup')(function* (idOrName: string) {
  if (isId('entity', idOrName)) return yield* describe([idOrName]);
  const near = yield* mentioned(idOrName, [idOrName], 12);
  const exact = near.filter((e) => [e.name, ...e.names, ...e.mails].some((n) => n.toLowerCase() === idOrName.trim().toLowerCase()));
  return exact.length ? exact : near.filter((e) => [e.name, ...e.names].some((n) => namesAgree(n, idOrName)));
});

export interface EntityQuery { type?: string | undefined; /** Words of the name, or of any other name it has. */ words?: string | undefined; limit?: number | undefined; offset?: number | undefined }
/** What this brain knows by name, of one type or all, what is spoken of most first. */
export const listEntities = Effect.fn('graph.listEntities')(function* ({ type, words = '', limit = 200, offset = 0 }: EntityQuery) {
  const sql = yield* InBrain;
  const rows = yield* sql.all<{ id: EntityId; total: number }>(
    `with said as materialized (select entity_id, count(*) as n from claim_entities where brain_id = $1 group by entity_id),
        labelled as materialized (select n.entity_id, count(distinct l.source_id) as n from labels l join names n on n.brain_id = $1 and n.key = l.key where l.brain_id = $1 group by n.entity_id)
      select e.id, count(*) over ()::int as total from entities e left join said on said.entity_id = e.id left join labelled on labelled.entity_id = e.id where e.brain_id = $1 and e.merged_into is null and ($2::text is null or e.type = $2)
        and (cardinality($3::text[]) = 0 or exists (select 1 from names n where n.brain_id = $1 and (n.entity_id = e.id or n.entity_id in (select m.id from entities m where m.brain_id = $1 and m.merged_into = e.id))
          and not exists (select 1 from unnest($3::text[]) w where position(w in n.key) = 0)))
      order by coalesce(said.n, 0) + coalesce(labelled.n, 0) desc, e.name, e.id
      limit $4 offset $5`, [sql.brainId, type ?? null, nameKey(words).split(' ').filter(Boolean), limit, offset]);
  return { total: rows[0]?.total ?? 0, entities: yield* toEntities(yield* describe(rows.map((r) => r.id))) };
});

export interface Drawing {
  /** How many sources a link needs to be here. */
  sources: number;
  /** Linked to so much of the brain that a map with them shows nothing else. They are left out unless asked for. */
  crowded: EntityRef[];
  nodes: { id: EntityId; type: string; name: string; links: number }[];
  links: { from: EntityId; to: EntityId; sources: number; claims: number }[];
  /** Of the whole brain, also what is not drawn. */
  all: { nodes: number; links: number };
}
/** With fewer things than this left, a map of only the well-supported links says too little. */
const ENOUGH_TO_DRAW = 30;

/**
 * The graph for a person to look at. On real mail three links in four rest on one source, and one or two things are linked
 * to nearly everything, so all of it is a tangle. What is drawn are the links that several sources support, strongest first.
 */
export const drawing = Effect.fn('graph.drawing')(function* (options: { sources?: number | undefined; crowded?: boolean | undefined; limit?: number | undefined } = {}) {
  const sql = yield* InBrain;
  const { root } = yield* groups();
  const rows = yield* sql.all<{ things: EntityId[]; sources: string[] }>(
    `select (select array_agg(l.entity_id) from claim_entities l where l.brain_id = c.brain_id and l.claim_id = c.id) as things,
        (select array_agg(e.source_id) from evidence e where e.brain_id = c.brain_id and e.claim_id = c.id) as sources
       from claims c where c.brain_id = $1 and c.status <> 'past'`, [sql.brainId]);
  const pairs = new Map<string, { from: EntityId; to: EntityId; by: Set<string>; claims: number }>();
  const near = new Map<EntityId, Set<EntityId>>();
  for (const r of rows) {
    const things = [...new Set((r.things ?? []).map(root))].sort();
    for (const [i, from] of things.entries()) for (const to of things.slice(i + 1)) {
      const key = `${from} ${to}`;
      const pair = pairs.get(key) ?? { from, to, by: new Set<string>(), claims: 0 };
      pairs.set(key, pair);
      pair.claims++;
      for (const s of r.sources ?? []) pair.by.add(s);
      for (const [a, b] of [[from, to], [to, from]] as const) (near.get(a) ?? near.set(a, new Set()).get(a)!).add(b);
    }
  }
  const crowded = new Set([...near].filter(([, to]) => to.size >= 20 && to.size > near.size / 10).map(([id]) => id));
  const open = [...pairs.values()].filter((p) => options.crowded || (!crowded.has(p.from) && !crowded.has(p.to)));
  const thingsOf = (links: typeof open) => new Set(links.flatMap((l) => [l.from, l.to]));
  const backed = (n: number) => open.filter((p) => p.by.size >= n);
  const sources = options.sources ?? (thingsOf(backed(2)).size >= ENOUGH_TO_DRAW ? 2 : 1);
  const drawn = new Set<EntityId>();
  const limit = options.limit ?? 300;
  const links = backed(sources).sort((a, b) => b.by.size - a.by.size || b.claims - a.claims);
  for (const l of links) if (drawn.size + Number(!drawn.has(l.from)) + Number(!drawn.has(l.to)) <= limit) drawn.add(l.from).add(l.to);
  const known = new Map((yield* describe([...drawn, ...crowded])).map((e) => [e.id, { id: e.id, type: e.type, name: e.name }]));
  return {
    sources, crowded: [...crowded].flatMap((id) => known.get(id) ?? []), all: { nodes: near.size, links: pairs.size },
    nodes: [...drawn].flatMap((id) => known.get(id) ?? []).map((e) => ({ ...e, links: near.get(e.id)!.size })),
    links: links.filter((l) => drawn.has(l.from) && drawn.has(l.to)).map((l) => ({ from: l.from, to: l.to, sources: l.by.size, claims: l.claims })),
  };
});
