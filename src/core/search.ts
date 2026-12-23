/**
 * Finding things. Claims and passages are ranked by words (BM25, in plain Postgres) and, with an
 * embedder, by meaning. Names in the question are looked up first, so asking about "Skylark" also finds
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
import { estimateTokens, snippet, words } from './text.js';

/** A word in more rows than this says little; it scores, but never selects. */
const COMMON = 4000;
const MAX_WORDS = 48;
const CANDIDATES = 1000;
const K1 = 1.2;
const B = 0.75;
const RRF = 60;
const PASSAGE_CHARS = 1000;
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

  const claims = await rank(sql, brainId, 'claims', asked, extra, statuses, vector, embedModel);
  const { root, members } = await groups(sql, brainId);
  // A claim about something named in the question beats one that only shares its words, and is never too weak to show.
  const subjects = new Set(entities.flatMap((e) => members(e.id)));
  const about = (h: Hit) => Number(subjects.has(h.subject!)) + Number(!!h.object && subjects.has(h.object));
  for (const h of claims) h.score *= 1 + 0.25 * about(h);
  claims.sort((a, b) => b.score - a.score);
  const passages = await rank(sql, brainId, 'passages', asked, extra, statuses, vector, embedModel);

  let left = q.budget;
  const chosen: Claim[] = [];
  for (const c of await loadClaims(sql, brainId, pick(claims, q.limit, (h) => about(h) > 0))) {
    left -= estimateTokens(c.text) + 40;
    if (left < q.budget * 0.5 && chosen.length) break;
    chosen.push(c);
  }
  const weight = new Map([...asked, ...extra].map((w) => [w, 1]));
  const found: SearchResult['passages'] = [];
  for (const p of await loadPassages(sql, brainId, pick(passages, Math.ceil(q.limit / 2)))) {
    const text = snippet(p.text, weight, PASSAGE_CHARS);
    left -= estimateTokens(text) + 40;
    if (left < 0 && found.length) break;
    found.push({ ...p, text, score: Math.round(passages.find((h) => h.id === p.id)!.score * 1e4) / 1e4 });
  }
  // Things the best claims lead to are worth offering, after the ones that were named.
  const linked = [...new Set([...entities.map((e) => e.id), ...chosen.slice(0, 5).flatMap((c) => [c.subject.id, ...(c.object ? [c.object.id] : [])])])].slice(0, 8);
  const best = Math.max(0, ...claims.slice(0, 5).map((h) => h.covered), ...passages.slice(0, 5).map((h) => h.covered));
  // Agents pile up synonyms, and words the brain has never seen weigh most. A claim about the very thing asked for that also shares another word is an answer.
  const names = new Set(entities.flatMap((e) => words([e.name, ...e.names].join(' '))));
  const answered = chosen.some((c) => (subjects.has(c.subject.id) || (c.object && subjects.has(c.object.id))) && words(c.text).some((w) => asked.includes(w) && !names.has(w)));
  return { entities: await toEntities(sql, brainId, await describe(sql, brainId, linked.map(root))), claims: chosen, passages: found, weak: asked.length > 0 && best < ENOUGH && !answered };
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

async function rank(sql: Sql, brainId: string, table: 'claims' | 'passages', asked: string[], extra: string[], statuses: ClaimStatus[], vector: number[] | null, model: string | null): Promise<Hit[]> {
  const prefix = wordPrefix(brainId);
  const all = [...asked, ...extra];
  const { rows: [size] } = await sql.query<{ n: number; len: number }>(`select count(*)::int as n, coalesce(avg(length), 1)::float as len from ${table} where brain_id = $1`, [brainId]);
  if (!size?.n) return [];
  const frequency = new Map<string, number>();
  if (all.length) for (const r of (await sql.query<{ word: string; n: number }>(`select word, n from ${table}_frequency($1::text[], ${COMMON})`, [all.map((w) => `${prefix}:${w}`)])).rows) frequency.set(r.word.slice(prefix.length + 1), r.n);
  const idf = (w: string) => { const n = Math.min(size.n, frequency.get(w) ?? 0); return Math.log(1 + (size.n - n + 0.5) / (n + 0.5)); };
  const known = all.filter((w) => frequency.get(w)).sort((a, b) => frequency.get(a)! - frequency.get(b)!).slice(0, MAX_WORDS);
  const wanted = asked.reduce((sum, w) => sum + idf(w), 0);

  // Everything below is looked up by key, never joined. Embedded Postgres gathers no statistics, and a join planned blind compares every hit with every row.
  const columns = table === 'claims' ? 't.id, t.trust, t.subject, t.object' : 't.id, (select s.trust from sources s where s.brain_id = t.brain_id and s.id = t.source_id) as trust';
  // Passages of replaced versions are deleted when the new version arrives, so only claims have a status.
  const only = (n: number) => (table === 'claims' ? `t.status = any($${n}::text[])` : `$${n}::text[] is not null`);
  const lexical: Hit[] = [];
  if (known.length) {
    const quote = (w: string) => `'${prefix}:${w}'`;
    const picking: string[] = [];
    let reach = 0;
    for (const w of known) { reach += frequency.get(w)!; if (picking.length && reach > CANDIDATES * 2) break; picking.push(w); }
    const { rows } = await sql.query<Hit & { words: string[]; counts: number[]; length: number }>(
      `select ${columns}, t.length, hit.words, hit.counts from ${table} t cross join lateral (
          select array_agg(lexeme) as words, array_agg(cardinality(positions)) as counts from unnest(t.terms) where lexeme = any($3::text[])) hit
        where t.brain_id = $1 and t.id = any(array(select ${table}_matching($2::tsquery, ${CANDIDATES * 2}))) and ${only(4)}`,
      [brainId, picking.map(quote).join(' | '), known.map((w) => `${prefix}:${w}`), statuses]);
    for (const r of rows) {
      let score = 0;
      let covered = 0;
      r.words.forEach((key, i) => {
        const w = key.slice(prefix.length + 1);
        const tf = r.counts[i]!;
        const typed = asked.includes(w);
        if (typed) covered += idf(w);
        score += (typed ? 1 : 0.5) * idf(w) * (tf * (K1 + 1)) / (tf + K1 * (1 - B + B * (r.length / size.len)));
      });
      lexical.push({ ...r, score, covered: wanted ? covered / wanted : 0 });
    }
    lexical.sort((a, b) => b.score - a.score);
  }
  if (!vector || !model) return lexical;

  const { rows } = await sql.query<Hit & { near: number }>(
    `select ${columns}, 1 - (t.embedding <=> $2::vector) as near from ${table} t where t.brain_id = $1 and t.embedding_model = $3 and ${only(4)} order by t.embedding <=> $2::vector limit 60`,
    [brainId, `[${vector.join(',')}]`, model, statuses]);
  const fused = new Map<string, Hit>();
  for (const list of [lexical.slice(0, 100), rows.map((r) => ({ ...r, covered: r.near >= 0.5 ? r.near : 0 }))]) {
    list.forEach((h, i) => {
      const at = fused.get(h.id) ?? { ...h, score: 0 };
      fused.set(h.id, { ...at, score: at.score + 1 / (RRF + i + 1), covered: Math.max(at.covered, h.covered) });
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
