/**
 * Finding things. Claims and documents are ranked by words (BM25, in plain Postgres) and, with an
 * embedder, by meaning. A document counts as a whole first and then by its best passage, which is what
 * is shown. Names in the question are looked up first, so asking about "Skylark" also finds
 * what was written while it was still called "Kestrel". No model is called except to embed the question.
 *
 * There is no vector index on purpose: one brain has thousands of rows, an exact scan takes
 * milliseconds, and a shared approximate index quietly loses results for small brains.
 */
import { TRUST, trustName, type Claim, type ClaimStatus, type Entity, type EntityRef, type SearchInput, type SearchResult, type SourceKind } from '../types.js';
import type { z } from 'zod';
import type { Sql } from './db.js';
import { describe, groups, mentioned, namesAgree, type Known } from './entities.js';
import { wordPrefix } from './feed.js';
import { estimateTokens, oneLine, snippet, words } from './text.js';

/** A word in more rows than this says little; it scores, but does not select. */
const COMMON = 100_000;
const MAX_WORDS = 64;
const CANDIDATES = 2000;
/** How many of the best documents are looked at passage by passage, and what the best passage adds. */
const CLOSER = 100;
const PASSAGE_SHARE = 0.5;
/** What a place in the ranking by meaning counts, next to one by words. As equals, meaning pushed out good word matches in a large brain. */
const MEANING = 0.5;
const K1 = 1.2;
const B = 0.75;
const RRF = 60;
const PASSAGE_CHARS = 1000;
/** After the passages shown in full, this many more originals get one line each. */
const MORE = 15;
const MORE_CHARS = 160;
/** Outside sources may fill at most this share of an answer, however well they match. */
const OUTSIDE_SHARE = 0.5;
/** The best match must cover this much of what was asked, by how telling each word is. */
const ENOUGH = 0.4;

type Query = z.output<typeof SearchInput>;
interface Hit { id: string; score: number; trust: number; covered: number; subject?: string; object?: string | null }

export async function search(sql: Sql, brainId: string, q: Query, vector: number[] | null, embedModel: string | null): Promise<SearchResult> {
  const entities = (await mentioned(sql, brainId, q.query, [], 8)).filter((e) => [e.name, ...e.names].some((n) => named(q.query, n)));
  const asked = words(q.query).slice(0, 200);
  // The other names of what was asked about count as if they had been typed too, but not towards "was this answered".
  const extra = words(entities.flatMap((e) => [e.name, ...e.names]).join(' ')).filter((w) => !asked.includes(w));
  const statuses: ClaimStatus[] = q.history ? ['current', 'disputed', 'past'] : ['current', 'disputed'];

  const claims = await rankClaims(sql, brainId, asked, extra, statuses, vector, embedModel);
  const { root, members } = await groups(sql, brainId);
  // A claim about something named in the question beats one that only shares its words, and is never too weak to show.
  const subjects = new Set(entities.flatMap((e) => members(e.id)));
  const about = (h: Hit) => Number(subjects.has(h.subject!)) + Number(!!h.object && subjects.has(h.object));
  for (const h of claims) h.score *= 1 + 0.25 * about(h);
  claims.sort((a, b) => b.score - a.score);
  const { passages, weight } = await rankPassages(sql, brainId, asked, extra, vector, embedModel);

  let left = q.budget;
  const chosen: Claim[] = [];
  for (const c of await loadClaims(sql, brainId, pick(claims, q.limit, (h) => about(h) > 0))) {
    left -= estimateTokens(c.text) + 40;
    if (left < q.budget * 0.5 && chosen.length) break;
    chosen.push(c);
  }
  // Room the claims do not need goes to the originals.
  const full = Math.max(Math.ceil(q.limit / 2), q.limit - chosen.length);
  const found: SearchResult['passages'] = [];
  const more: SearchResult['more'] = [];
  for (const p of await loadPassages(sql, brainId, pick(passages, full + MORE))) {
    const { sourceId, title, kind, at, trust } = p;
    const text = snippet(p.text, weight, PASSAGE_CHARS);
    if (found.length < full && (left -= estimateTokens(text) + 40) >= (found.length ? 0 : -Infinity)) found.push({ ...p, text, score: Math.round(passages.find((h) => h.id === p.id)!.score * 1e4) / 1e4 });
    else if (more.length < MORE) more.push({ sourceId, title, kind, at, trust, text: oneLine(snippet(p.text, weight, MORE_CHARS)) });
  }
  // Things the best claims lead to are worth offering, after the ones that were named.
  const linked = [...new Set([...entities.map((e) => e.id), ...chosen.slice(0, 5).flatMap((c) => [c.subject.id, ...(c.object ? [c.object.id] : [])])])].slice(0, 8);
  const best = Math.max(0, ...claims.slice(0, 5).map((h) => h.covered), ...passages.slice(0, 5).map((h) => h.covered));
  // Agents pile up synonyms, and words the brain has never seen weigh most. A claim about the very thing asked for that also shares another word is an answer.
  const names = new Set(entities.flatMap((e) => words([e.name, ...e.names].join(' '))));
  const answered = chosen.some((c) => (subjects.has(c.subject.id) || (c.object && subjects.has(c.object.id))) && words(c.text).some((w) => asked.includes(w) && !names.has(w)));
  return { entities: await toEntities(sql, brainId, await describe(sql, brainId, linked.map(root))), claims: chosen, passages: found, more, weak: asked.length > 0 && best < ENOUGH && !answered };
}

/** Is this name really in the question, whole or as its first word ("Kestrel" for "Kestrel Robotics")? */
const named = (query: string, name: string): boolean => {
  const asked = words(query);
  const own = words(name);
  return own.length > 0 && (own.every((w) => asked.includes(w)) || (asked.includes(own[0]!) && namesAgree(name.split(/\s+/)[0]!, name)));
};

function pick(hits: Hit[], limit: number, always: (h: Hit) => boolean = () => false): string[] {
  const out: string[] = [];
  let outside = 0;
  for (const h of hits) {
    if (out.length >= limit) break;
    if (h.score < (hits[0]?.score ?? 0) * 0.12 && !always(h)) continue;
    if (h.trust === TRUST.external && ++outside > Math.max(2, limit * OUTSIDE_SHARE)) continue;
    out.push(h.id);
  }
  return out;
}

interface Row { id: string; length: number; words: string[]; counts: number[] }
/** How telling each word is, from how many rows of the brain hold it. */
interface Weights { asked: string[]; keys: string[]; idf: Map<string, number>; wanted: number }

/** BM25. `covered` is how much of what was typed the row holds, by how telling each word is. */
function score(r: Row, w: Weights, average: number): { score: number; covered: number } {
  let [score, covered] = [0, 0];
  r.words.forEach((key, i) => {
    const typed = w.asked.includes(key);
    const idf = w.idf.get(key)!;
    if (typed) covered += idf;
    score += (typed ? 1 : 0.5) * idf * (r.counts[i]! * (K1 + 1)) / (r.counts[i]! + K1 * (1 - B + B * (r.length / average)));
  });
  return { score, covered: w.wanted ? covered / w.wanted : 0 };
}
/** The asked words a row holds, and how often. Looked up by key, never joined: embedded Postgres gathers no statistics, and a join planned blind compares every hit with every row. */
const held = (words: string) => `cross join lateral (select array_agg(lexeme) as words, array_agg(cardinality(positions)) as counts from unnest(t.terms) where lexeme = any(${words})) hit`;

async function rank<T>(sql: Sql, brainId: string, table: 'claims' | 'sources', columns: string, asked: string[], extra: string[]): Promise<{ hits: (Row & T & Hit)[]; weights: Weights }> {
  const prefix = wordPrefix(brainId);
  const keys = [...asked, ...extra].slice(0, MAX_WORDS).map((w) => `${prefix}:${w}`);
  const typed = asked.slice(0, MAX_WORDS).map((w) => `${prefix}:${w}`);
  const { rows: [size] } = await sql.query<{ n: number; len: number }>(`select count(*)::int as n, coalesce(avg(length), 1)::float as len from ${table} where brain_id = $1 and terms is not null`, [brainId]);
  const found = keys.length && size?.n ? (await sql.query<{ id: string; counts: number[] }>(`select id, counts from ${table}_matching($1::text[], ${COMMON}, ${CANDIDATES})`, [keys])).rows : [];
  const idf = new Map(keys.map((k, i) => { const n = found[0]?.counts[i] ?? 0; return [k, Math.log(1 + Math.max(0, size!.n - n + 0.5) / (n + 0.5))]; }));
  const weights = { asked: typed, keys, idf, wanted: typed.reduce((sum, k) => sum + idf.get(k)!, 0) };
  if (!found.length) return { hits: [], weights };
  const { rows } = await sql.query<Row & T & { trust: number }>(`select ${columns}, t.length, hit.words, hit.counts from ${table} t ${held('$2::text[]')} where t.brain_id = $1 and t.id = any($3::text[])`, [brainId, keys, found.map((f) => f.id)]);
  return { hits: rows.map((r) => ({ ...r, ...score(r, weights, size!.len) })).sort((a, b) => b.score - a.score), weights };
}

async function rankClaims(sql: Sql, brainId: string, asked: string[], extra: string[], statuses: ClaimStatus[], vector: number[] | null, model: string | null): Promise<Hit[]> {
  const columns = 't.id, t.trust, t.subject, t.object, t.status';
  const { hits } = await rank<{ status: ClaimStatus }>(sql, brainId, 'claims', columns, asked, extra);
  const lexical: Hit[] = hits.filter((h) => statuses.includes(h.status));
  if (!vector || !model) return lexical;
  const near = (await sql.query<Hit & { near: number }>(
    `select ${columns}, 1 - (t.embedding <=> $2::vector) as near from claims t where t.brain_id = $1 and t.embedding_model = $3 and t.status = any($4::text[]) order by t.embedding <=> $2::vector limit 60`,
    [brainId, `[${vector.join(',')}]`, model, statuses])).rows;
  return fuse(lexical, near.map((r) => ({ ...r, covered: r.near })), (h) => h.id);
}

/** The best passage of each of the best documents. */
async function rankPassages(sql: Sql, brainId: string, asked: string[], extra: string[], vector: number[] | null, model: string | null): Promise<{ passages: (Hit & { source: string })[]; weight: Map<string, number> }> {
  const { hits, weights } = await rank(sql, brainId, 'sources', 't.id, t.trust', asked, extra);
  const weight = new Map(weights.keys.map((k) => [k.slice(k.indexOf(':') + 1), weights.idf.get(k)!]));
  const documents = new Map(hits.slice(0, CLOSER).map((h) => [h.id, h]));
  const rows = documents.size ? (await sql.query<Row & { source: string }>(
    `select t.id, t.source_id as source, t.length, hit.words, hit.counts from passages t ${held('$2::text[]')} where t.brain_id = $1 and t.source_id = any($3::text[]) and hit.words is not null`,
    [brainId, weights.keys, [...documents.keys()]])).rows : [];
  const average = rows.reduce((sum, r) => sum + r.length, 0) / (rows.length || 1);
  const best = new Map<string, Hit & { source: string }>();
  for (const r of rows) {
    const s = score(r, weights, average);
    if (s.score > (best.get(r.source)?.score ?? 0)) best.set(r.source, { id: r.id, source: r.source, trust: documents.get(r.source)!.trust, ...s });
  }
  const lexical = [...best.values()].map((p) => ({ ...p, score: documents.get(p.source)!.score + PASSAGE_SHARE * p.score })).sort((a, b) => b.score - a.score);
  if (!vector || !model) return { passages: lexical, weight };
  const near = (await sql.query<Hit & { source: string; near: number }>(
    `select t.id, t.source_id as source, (select s.trust from sources s where s.brain_id = t.brain_id and s.id = t.source_id) as trust, 1 - (t.embedding <=> $2::vector) as near
       from passages t where t.brain_id = $1 and t.embedding_model = $3 order by t.embedding <=> $2::vector limit 60`, [brainId, `[${vector.join(',')}]`, model])).rows;
  const nearest = near.filter((r, i) => near.findIndex((o) => o.source === r.source) === i).map((r) => ({ ...r, covered: r.near }));
  return { passages: fuse(lexical, nearest, (h) => h.source), weight };
}

/** Two rankings as one, by place. Closeness in meaning counts as an answer only when it is close. */
function fuse<T extends Hit>(lexical: T[], near: T[], key: (h: T) => string): T[] {
  const fused = new Map<string, T>();
  for (const [share, list] of [[1, lexical.slice(0, 100)], [MEANING, near.map((h) => ({ ...h, covered: h.covered >= 0.5 ? h.covered : 0 }))]] as const) {
    list.forEach((h, i) => {
      const at = fused.get(key(h)) ?? { ...h, score: 0 };
      fused.set(key(h), { ...at, score: at.score + share / (RRF + i + 1), covered: Math.max(at.covered, h.covered) });
    });
  }
  return [...fused.values()].sort((a, b) => b.score - a.score);
}

interface ClaimRow { id: string; subject: string; relation: string; object: string | null; text: string; status: ClaimStatus; valid_from: Date | null; valid_until: Date | null; replaced_by: string | null; disputes: string | null; trust: number }

/** Claims with their evidence, in the order asked for. */
export async function loadClaims(sql: Sql, brainId: string, ids: string[]): Promise<Claim[]> {
  if (!ids.length) return [];
  const rows = (await sql.query<ClaimRow>('select id, subject, relation, object, text, status, valid_from, valid_until, replaced_by, disputes, trust from claims where brain_id = $1 and id = any($2::text[])', [brainId, ids])).rows;
  const evidence = (await sql.query<{ claim_id: string; source_id: string; title: string; kind: SourceKind; at: Date; trust: number; quote: string }>(
    `select e.claim_id, e.source_id, s.title, s.kind, s.at, s.trust, e.quote from evidence e join sources s on s.brain_id = e.brain_id and s.id = e.source_id
      where e.brain_id = $1 and e.claim_id = any($2::text[]) order by s.trust desc, s.at desc`, [brainId, ids])).rows;
  const { root } = await groups(sql, brainId);
  const refs = new Map((await describe(sql, brainId, rows.flatMap((r) => [r.subject, ...(r.object ? [r.object] : [])]))).map((e) => [e.id, { id: e.id, type: e.type, name: e.name }]));
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.flatMap((id) => {
    const r = byId.get(id);
    if (!r) return [];
    return [{
      id, subject: refs.get(root(r.subject))!, relation: r.relation, object: r.object ? refs.get(root(r.object)) ?? null : null, text: r.text, status: r.status,
      from: r.valid_from?.toISOString() ?? null, until: r.valid_until?.toISOString() ?? null, replacedBy: r.replaced_by, disputes: r.disputes, trust: trustName(r.trust),
      evidence: evidence.filter((e) => e.claim_id === id).map((e) => ({ sourceId: e.source_id, title: e.title, kind: e.kind, at: e.at.toISOString(), trust: trustName(e.trust), quote: e.quote })),
    }];
  });
}

async function loadPassages(sql: Sql, brainId: string, ids: string[]) {
  if (!ids.length) return [];
  const { rows } = await sql.query<{ id: string; source_id: string; n: number; heading: string; text: string; title: string; kind: SourceKind; at: Date; trust: number }>(
    `select p.id, p.source_id, p.n, p.heading, p.text, s.title, s.kind, s.at, s.trust from passages p join sources s on s.brain_id = p.brain_id and s.id = p.source_id
      where p.brain_id = $1 and p.id = any($2::text[])`, [brainId, ids]);
  const changed = await changes(sql, brainId, rows.map((r) => r.source_id));
  return ids.flatMap((id) => rows.filter((r) => r.id === id).map((r) => ({
    id, sourceId: r.source_id, n: r.n, title: r.title, kind: r.kind, at: r.at.toISOString(), trust: trustName(r.trust), heading: r.heading, text: r.text,
    changed: changed.filter((c) => c.source_id === r.source_id && squash(r.text).includes(squash(c.quote))).map((c) => c.now),
  })));
}
const squash = (s: string) => s.replace(/\s+/g, ' ').toLowerCase();

/** Old text goes on saying what was true when it was written. These are the parts that no longer are. */
export async function changes(sql: Sql, brainId: string, sourceIds: string[]): Promise<{ source_id: string; quote: string; now: string }[]> {
  if (!sourceIds.length) return [];
  return (await sql.query<{ source_id: string; quote: string; now: string }>(
    `select e.source_id, e.quote, n.text as now from evidence e join claims c on c.brain_id = e.brain_id and c.id = e.claim_id join claims n on n.brain_id = c.brain_id and n.id = c.replaced_by
      where e.brain_id = $1 and e.source_id = any($2::text[]) and c.status = 'past'`, [brainId, [...new Set(sourceIds)]])).rows;
}

export async function toEntities(sql: Sql, brainId: string, known: Known[]): Promise<Entity[]> {
  const { members } = await groups(sql, brainId);
  const out: Entity[] = [];
  for (const e of known) {
    const { rows } = await sql.query<{ n: number }>(`select count(*)::int as n from claims where brain_id = $1 and (subject = any($2::text[]) or object = any($2::text[]))`, [brainId, members(e.id)]);
    out.push({ id: e.id, type: e.type, name: e.name, also: [...e.names, ...e.mails], claims: rows[0]!.n });
  }
  return out;
}

export interface Link { claim: Claim; hop: number }
const PER_ENTITY = 25;

/**
 * Walk outwards from an entity, or towards another one. The best-supported, latest links of each entity
 * are followed first and only so many of them, so one famous name cannot drag in the whole brain.
 */
export async function related(sql: Sql, brainId: string, from: string, options: { to?: string | undefined; hops?: number; limit?: number }): Promise<Link[]> {
  const { root, members } = await groups(sql, brainId);
  const goal = options.to ? root(options.to) : null;
  const hops = goal ? 4 : Math.min(options.hops ?? 1, 3);
  const limit = options.limit ?? 40;
  const came = new Map<string, { via: string; from: string } | null>([[root(from), null]]);
  const links = new Map<string, number>();
  let edge = [root(from)];
  for (let hop = 1; hop <= hops && edge.length && (goal ? !came.has(goal) : links.size < limit); hop++) {
    const ids = edge.flatMap(members);
    const { rows } = await sql.query<{ id: string; here: string; there: string }>(
      `select id, here, there from (
         select c.id, h.here, case when c.subject = h.here then c.object else c.subject end as there, row_number() over (partition by h.here order by c.trust desc, coalesce(c.valid_from, c.created_at) desc) as place
           from unnest($2::text[]) h(here) join claims c on c.brain_id = $1 and (c.subject = h.here or c.object = h.here) and c.object is not null and c.status <> 'past') x
        where place <= ${PER_ENTITY}`, [brainId, ids]);
    const next: string[] = [];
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
    const path: string[] = [];
    for (let at = came.get(goal); at; at = came.get(at.from)) path.unshift(at.via);
    return (await loadClaims(sql, brainId, path)).map((claim, i) => ({ claim, hop: i + 1 }));
  }
  return (await loadClaims(sql, brainId, [...links.keys()])).map((claim) => ({ claim, hop: links.get(claim.id)! }));
}

/** An entity by id, or by any name it goes by. Several come back when a name is shared. */
export async function lookup(sql: Sql, brainId: string, idOrName: string): Promise<Known[]> {
  if (/^e_[0-9a-f]+$/.test(idOrName)) return describe(sql, brainId, [idOrName]);
  const near = await mentioned(sql, brainId, idOrName, [idOrName], 12);
  const exact = near.filter((e) => [e.name, ...e.names, ...e.mails].some((n) => n.toLowerCase() === idOrName.trim().toLowerCase()));
  return exact.length ? exact : near.filter((e) => [e.name, ...e.names].some((n) => namesAgree(n, idOrName)));
}
export type { EntityRef };
