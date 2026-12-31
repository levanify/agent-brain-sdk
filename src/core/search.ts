/**
 * Finding things. Claims and documents are ranked by words (BM25, in plain Postgres) and, with an
 * embedder, by meaning. A document counts as a whole first and then by its best passage, which is what
 * is shown. Names in the question are looked up first, so asking about "Skylark" also finds
 * what was written while it was still called "Kestrel". No model is called except to embed the question.
 *
 * There is no vector index on purpose: one brain has thousands of rows, an exact scan takes
 * milliseconds, and a shared approximate index quietly loses results for small brains.
 */
import { Effect } from 'effect';
import { InBrain } from './db.js';
import { NotFound } from '../errors.js';
import { SCOPE, TRUST, trustName, type Claim, type ClaimId, type ClaimStatus, type EntityId, type EntityRef, type SearchInput, type SearchScope, type SearchResult, type SourceId, type SourceKind, type Trust } from '../types.js';
import { changes, claimTime, loadClaims } from './claims.js';
import { written } from '../rules/dates.js';
import { PART } from './feed.js';
import { describe, groups, mentioned } from './entities.js';
import { mailOf, namesAgree, spelling, type Known } from '../rules/names.js';
import { lookup, toEntities } from './graph.js';
import { naming, otherNames } from './labels.js';
import { CJK, clip, estimateTokens, oneLine, snippet, wordNumber, wordPrefix, words } from '../rules/text.js';

/** A word in more rows than this says little; it scores, but does not select. */
export const COMMON = 100_000;
const MAX_WORDS = 64;
const CANDIDATES = 2000;
/** How many of the best documents are looked at passage by passage, and what the best passage adds. */
const CLOSER = 100;
const PASSAGE_SHARE = 0.5;
/**
 * One line in a thick handbook hardly counts in the score of the whole. So documents that hold most of what was asked are
 * looked at as well, however long, and a passage can carry its document alone, at this share of its own score.
 */
const FULLEST = 30;
const PASSAGE_ALONE = 0.7;
/** No passage of so many words is long, also not among chat messages of ten. */
const NOT_LONG = 100;
/** What a place in the ranking by meaning counts, next to one by words. As equals, meaning pushed out good word matches in a large brain. */
const MEANING = 0.5;
const K1 = 1.2;
const B = 0.75;
const RRF = 60;
/** Parts nearest in meaning, before only a few of each document are kept. */
const NEAREST = 200;
const PASSAGE_CHARS = 1000;
/** So many parts of one document at most, or a single long one would be the whole answer. */
const PER_SOURCE = 3;
/** From so many parts on a document is long. What is found in it is shown with the rest of its section, or nobody sees the exception two paragraphs on. */
export const LONG = 12;
const SECTION_CHARS = 3200;
/** Room for whole sections and second parts, as a share of what a search may show. */
const SPARE = 0.75;
/** After the passages shown in full, this many more originals get one line each. */
const MORE = 15;
const MORE_CHARS = 160;
/** Outside sources may fill at most this share of an answer, however well they match. */
const OUTSIDE_SHARE = 0.5;
/** The best match must cover this much of what was asked, by how telling each word is. */
const ENOUGH = 0.4;

type Query = typeof SearchInput.Type;
/** A row that matched, how well, and how much of what was typed it holds. */
interface Hit<I extends string> { id: I; score: number; trust: Trust; covered: number }
interface ClaimHit extends Hit<ClaimId> { things: EntityId[] }
/** `s_...#3`: the fourth passage of a source. */
type PassageId = `${SourceId}#${number}`;
interface PassageHit extends Hit<PassageId> { source: SourceId }

export const search = Effect.fn('search.search')(function* (given: Query, vector: number[] | null, embedModel: string | null) {
  const scope = yield* scopeOf(given);
  const q = scope.unknown.length ? { ...given, query: [given.query, ...scope.unknown.map(bare)].join(' ').trim() } : given;
  const met = yield* contact(given);
  if (!q.query) return { ...(yield* newest(q, scope)), contact: met };
  const entities = named(q.query, yield* mentioned(q.query, [], 8));
  const asked = words(q.query).slice(0, 200);
  // The other names of what was asked about count as if they had been typed too, but not towards "was this answered".
  const extra = words([...entities, ...(yield* behind(entities.map((e) => e.id)))].flatMap((e) => [e.name, ...e.names]).join(' ')).filter((w) => !asked.includes(w));
  const statuses: ClaimStatus[] = q.history ? ['current', 'disputed', 'past'] : ['current', 'disputed'];

  const claims = yield* rankClaims(asked, extra, statuses, vector, embedModel, scope.claims);
  const { root, members } = yield* groups();
  // A claim about something named in the question beats one that only shares its words, and is never too weak to show.
  const subjects = new Set(entities.flatMap((e) => members(e.id)));
  const about = (h: ClaimHit) => Math.min(2, h.things.filter((e) => subjects.has(e)).length);
  for (const h of claims) h.score *= 1 + 0.25 * about(h);
  claims.sort((a, b) => b.score - a.score);
  const { passages, weight } = yield* rankPassages(asked, extra, vector, embedModel, scope.sources, Math.max(PER_SOURCE, q.within ? Math.ceil(q.limit / q.within.length) : 0));

  let left = q.budget;
  const chosen: Claim[] = [];
  for (const c of yield* loadClaims(pick(claims, q.limit, (h) => about(h) > 0))) {
    left -= estimateTokens(c.text) + 40;
    if (left < q.budget * 0.5 && chosen.length) break;
    chosen.push(c);
  }
  // Room the claims do not need goes to the originals.
  const full = Math.max(Math.ceil(q.limit / 2), q.limit - chosen.length);
  const found: SearchResult['passages'] = [];
  const more: SearchResult['more'] = [];
  const shown = new Map<SourceId, [number, number][]>();
  const seen = (id: SourceId, n: number) => (shown.get(id) ?? []).some(([from, to]) => n >= from && n <= to);
  const place = new Map(passages.map((h, i) => [h.id, i]));
  const ranks: number[] = [];
  const show = (p: Loaded, first: number, last: number, text: string) => {
    const at = place.get(p.id)!;
    const before = ranks.filter((r) => r < at).length;
    ranks.push(at);
    found.splice(before, 0, { ...p, n: first, last, text, score: Math.round(passages[at]!.score * 1e4) / 1e4 });
    shown.set(p.sourceId, [...shown.get(p.sourceId) ?? [], [first, last]]);
  };
  // Every document gets its place first. What is long, and second parts, have room of their own, or two long papers would push out the one that answers.
  let spare = q.budget * SPARE;
  const distinct = new Set<SourceId>();
  const firsts = pick(q.within ? passages : passages.filter(h => {
    if (distinct.has(h.source)) return false;
    distinct.add(h.source);
    return true;
  }), full + MORE);
  const among = new Set(passages.filter((h) => firsts.includes(h.id)).map((h) => h.source));
  const further = q.within ? [] : passages.filter((h) => among.has(h.source) && !firsts.includes(h.id)).slice(0, full).map((h) => h.id);
  const seconds: Section[] = [];
  for (const s of yield* sections(yield* loadPassages([...firsts, ...further]), weight)) {
    const { sourceId, n, title, kind, author, file, at, trust } = s.p;
    if (seen(sourceId, n)) continue;
    if (!q.within && shown.has(sourceId)) { seconds.push(s); continue; }
    const short = snippet(s.p.text, weight, PASSAGE_CHARS);
    if (found.length < full && (left -= estimateTokens(short) + 40) >= (found.length ? 0 : -Infinity)) {
      const longer = estimateTokens(s.text) - estimateTokens(short);
      if (longer <= spare) { spare -= Math.max(0, longer); show(s.p, s.first, s.last, s.text); } else show(s.p, n, n, short);
    } else if (more.length < MORE) {
      more.push({ sourceId, n, title, kind, author, file, at, trust, text: oneLine(snippet(s.p.text, weight, MORE_CHARS)) });
      shown.set(sourceId, [...shown.get(sourceId) ?? [], [n, n]]);
    }
  }
  const inFull = new Set(found.map((p) => p.sourceId));
  for (const s of seconds) {
    if (found.length >= full + Math.ceil(full / 2)) break;
    if (inFull.has(s.p.sourceId) && !seen(s.p.sourceId, s.p.n) && (spare -= estimateTokens(s.text) + 40) >= 0) show(s.p, s.first, s.last, s.text);
  }
  // Things the best claims lead to are worth offering, after the ones that were named.
  const linked = [...new Set([...entities.map((e) => e.id), ...chosen.slice(0, 5).flatMap((c) => thingsOf(c).map((e) => e.id))])].slice(0, 8);
  const best = Math.max(0, ...claims.slice(0, 5).map((h) => h.covered), ...passages.slice(0, 5).map((h) => h.covered));
  // Agents pile up synonyms, and words the brain has never seen weigh most. A claim about the very thing asked for that also shares another word is an answer.
  const names = new Set(entities.flatMap((e) => words([e.name, ...e.names].join(' '))));
  const answered = chosen.some((c) => thingsOf(c).some((e) => subjects.has(e.id)) && words(c.text).some((w) => asked.includes(w) && !names.has(w)));
  return { entities: yield* toEntities(yield* describe(linked.map(root))), claims: chosen, passages: found, more, maybe: scope.maybe, unknown: scope.unknown, contact: met, weak: asked.length > 0 && best < ENOUGH && !answered };
});

/** Which claims and which originals the conditions of a search leave. Null for all. */
export interface Scope { claims: Set<ClaimId> | null; sources: Set<SourceId> | null; /** What may be the same as something in `about`. */ maybe: EntityRef[]; /** Names in `about` that nothing here goes by. */ unknown: string[] }
/** Patterns for everything someone goes by, as it was typed, as it is known, and as an address spells it. */
const spellings = Effect.fn('search.spellings')(function* (who: string | undefined) {
  if (who === undefined) return null;
  const address = mailOf(who);
  if (address) {
    const literal = address.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
    return [`(^[[:space:]]*|<[[:space:]]*)${literal}[[:space:]]*>?[[:space:]]*$`];
  }
  const names = [who, ...(yield* lookup(who)).flatMap((e) => [e.name, ...e.names, ...e.mails])].map((n) => n.trim().toLowerCase()).filter((n) => n.length > 1);
  // "Ian Tan" is not in "Brian Tan". Only a script without spaces has no edges to go by.
  const letter = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}]/u.test(c) && !CJK.test(c);
  const whole = (n: string) => `${letter([...n][0]) ? '(^|[^[:alnum:]])' : ''}${n.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')}${letter([...n].at(-1)) ? '([^[:alnum:]]|$)' : ''}`;
  return [...new Set([...names.map(whole), ...names.flatMap((n) => spelling(n) ?? [])])];
});
const FULL_NAME = /^\p{Lu}[\p{L}.'’-]*(\s+\p{Lu}[\p{L}.'’-]*){1,3}$/u;
/** "When did I last speak to Rumi Tan?" is answered by who a mail is from and to. The words of it seldom say so. */
const contact = Effect.fn('search.contact')(function* (q: Query) {
  const sql = yield* InBrain;
  const name = q.about?.length === 1 ? bare(q.about[0]!) : q.about ? '' : q.query.trim();
  if (q.person !== undefined || q.from !== undefined || !FULL_NAME.test(name)) return null;
  const r = (yield* sql.one<{ sources: number; last: Date | null }>(
    `select count(*)::int as sources, max(${written('s')}) as last from sources s where s.brain_id = $1 and s.replaced_by is null and not s.to_screen and exists (select 1 from unnest(s.people) p where lower(p) ~ any($2::text[]))`, [sql.brainId, yield* spellings(name)]))!;
  return r.sources ? { name, sources: r.sources, last: r.last?.toISOString() ?? null } : null;
});
/** One predicate for ranked search and paged inventories. Keep date bounds separate
 * so the inventory can also count matching sources without a written date. */
export const sourceScope = Effect.fn('search.sourceScope')(function* (q: SearchScope) {
  const sql = yield* InBrain;
  const address = q.from && mailOf(q.from);
  const from = address ? null : (yield* spellings(q.from));
  const person = yield* spellings(q.person);
  const [to, cc] = [yield* spellings(q.to), yield* spellings(q.cc)];
  const patterns = (files: string[] | undefined) => files?.map((f) => { const p = f.toLowerCase().replace(/[\\%_]/g, '\\$&').replaceAll('*', '%'); return /[.*]/.test(f) ? (f.startsWith('.') ? `%${p}` : p) : `%.${p}`; }) ?? null;
  return {
    from: `from sources s where s.brain_id = $1 and s.replaced_by is null and not s.to_screen
        and ($2::text[] is null or s.kind = any($2)) and ($3::text[] is null or lower(s.file_name) like any($3))
        ${q.by ? 'and s.id in (select sources_by($18::text[]))' : ''}
        and ($17::text is null or s.sender_mailbox = $17)
        and ($4::text[] is null or lower(s.author) ~ any($4))
        and ($5::text[] is null or exists (select 1 from unnest(s.people) p where lower(p) ~ any($5)))
        and ($10::text[] is null or exists (select 1 from unnest(s.sent_to) t where lower(t) ~ any($10)))
        and ($11::text[] is null or exists (select 1 from unnest(s.copied_to) c where lower(c) ~ any($11)))
        and ($12::text[] is null or exists (
          select 1 from attachments a join sources child on child.brain_id = a.brain_id and child.id = a.child_id
          where a.brain_id = s.brain_id and a.parent_id = s.id and child.replaced_by is null and not child.to_screen
            and lower(a.name) like any($12)))
        and ($13::text is null or (s.kind = 'email' and strpos(lower(s.title), lower($13)) > 0))
        and ($14::text is null or (s.kind = 'email' and (s.id = $14 or s.thread = (
          select t.thread from sources t where t.brain_id = $1 and t.id = $14 and t.kind = 'email'
            and t.replaced_by is null and not t.to_screen))))
        and ($15::jsonb is null or s.metadata @> $15)
        and ($16::timestamptz is null or (
          (s.metadata->>'effectiveAt')::timestamptz <= $16
          and ((s.metadata->>'effectiveUntil') is null or (s.metadata->>'effectiveUntil')::timestamptz > $16)))
        and (not $8 or s.trust > ${TRUST.external})
        and ($9::text[] is null or s.id = any($9) or s.thread = any(array(select thread from sources where brain_id = $1 and id = any($9) and thread is not null))
          or s.id in (with recursive inside as (select unnest($9::text[]) as id union select a.child_id from attachments a join inside i on a.brain_id = $1 and a.parent_id = i.id) select id from inside))`,
    dates: `and ($6::timestamptz is null or ${written('s')} >= $6) and ($7::timestamptz is null or ${written('s')} < $7)`,
    args: [sql.brainId, q.kind ?? null, patterns(q.file), from, person, q.after ?? null, q.before ?? null, q.internal ?? false, q.within?.map((id) => id.replace(/#\d+$/, '')) ?? null, to, cc, patterns(q.attachment), q.subject ?? null, q.threadOf ?? null, q.metadata ? JSON.stringify(q.metadata) : null, q.effectiveOn ?? null, address ?? null, ...(q.by ? [q.by.map(n => n.toLowerCase())] : [])],
  };
});

/** A name in `about` that this brain does not know shuts nothing out, unless `strict`: the papers may well use another. */
export const scopeOf = Effect.fn('search.scopeOf')(function* (q: SearchScope, strict = false) {
  const sql = yield* InBrain;
  if (!SCOPE.some((k) => q[k] !== undefined)) return { claims: null, sources: null, maybe: [], unknown: [] };
  // Someone is meant by every name and address they go by, and by what was typed.
  let sources: Set<SourceId> | null = null;
  const limited = SCOPE.some((k) => k !== 'about' && k !== 'relation' && q[k] !== undefined);
  if (limited) {
    const { from, dates, args } = yield* sourceScope(q);
    sources = new Set((yield* sql.all<{ id: SourceId }>(`select s.id ${from} ${dates}`, args)).map(r => r.id));
  }
  const evidence = Effect.fnUntraced(function* (column: 'claim_id' | 'source_id', of: 'claim_id' | 'source_id', ids: string[]) { const sql = yield* InBrain; return (yield* sql.all<{ id: string }>(`select distinct ${column} as id from evidence where brain_id = $1 and ${of} = any($2::text[])`, [sql.brainId, ids])).map((r) => r.id); });
  if (q.about === undefined && q.relation === undefined) return { sources, claims: strict ? null : new Set((yield* evidence('claim_id', 'source_id', [...sources!])) as ClaimId[]), maybe: [], unknown: [] };
  const { members } = yield* groups();
  const maybe: EntityId[] = [];
  const unknown: string[] = [];
  let claims: Set<ClaimId> | null = null;
  /** Null stands for something said of a relation only. */
  for (const name of q.about ?? [null]) {
    const things = name === null ? null : (yield* meant(name));
    const spoken = (yield* sql.all<{ id: ClaimId }>(
      `select c.id from claims c where c.brain_id = $1 and ($2::text is null or c.relation = $2) ${things ? 'and c.id = any(array(select claim_id from claim_entities where brain_id = $1 and entity_id = any($3::text[])))' : ''}`, [sql.brainId, q.relation ?? null, ...(things ? [things.flatMap(members)] : [])])).map((r) => r.id);
    // A relation is something only claims have. A name also stands on the labels.
    let labelled = things && q.relation === undefined ? (yield* naming(things.flatMap(members), bare(name!))) : [];
    if (things && !things.length && !labelled.length && q.relation === undefined) {
      labelled = yield* wording(bare(name!));
      if (labelled.length) unknown.push(name!);
      if (labelled.length && !strict) continue;
    }
    if (things && !things.length && !labelled.length) return yield* new NotFound({ message: `Nothing here is called "${oneLine(name!, 100)}". Search without \`about\`.` });
    const speaking = new Set([...labelled, ...(yield* evidence('source_id', 'claim_id', spoken)) as SourceId[]]);
    sources = sources ? new Set([...sources].filter((s) => speaking.has(s))) : speaking;
    claims = new Set(spoken.filter((c) => !claims || claims.has(c)));
    if (things?.length) maybe.push(...(yield* sql.all<{ id: EntityId }>(`select case when a = any($2::text[]) then b else a end as id from merges where brain_id = $1 and status = 'proposed' and (a = any($2::text[]) or b = any($2::text[]))`, [sql.brainId, things.flatMap(members)])).map((r) => r.id));
  }
  if (limited) { const theirs = (yield* evidence('claim_id', 'source_id', [...sources!])) as ClaimId[]; claims = new Set(theirs.filter((c) => !claims || claims.has(c))); }
  return { claims, sources, maybe: (yield* describe(maybe)).slice(0, 5).map(({ id, type, name }) => ({ id, type, name })), unknown };
});
/** What holds every word of a name. In a brain that nobody organised or labelled no name is known, and agents ask about names all the same. */
const wording = Effect.fn('search.wording')(function* (name: string) {
  const sql = yield* InBrain;
  const asked = [...new Set(words(name))];
  if (!asked.length) return [];
  const all = (yield* sql.all<{ id: SourceId }>('select id from sources where brain_id = $1 and replaced_by is null and not to_screen', [sql.brainId])).map((r) => r.id);
  return [...(yield* holding(asked, new Set(all))).held].filter(([, held]) => asked.every((w) => held.has(w))).map(([id]) => id);
});
/** "project: Falcon" is asked as often as "Falcon", since labels are shown that way. */
const bare = (name: string): string => name.replace(/^[\p{L}_ ]{1,40}:\s*(?=\S)/u, '');
const meant = Effect.fn('search.meant')(function* (name: string) { const found = yield* lookup(name); return (found.length || bare(name) === name ? found : (yield* lookup(bare(name)))).map((e) => e.id); });

/** Without words to rank by: what fits the conditions, the latest first. */
const newest = Effect.fn('search.newest')(function* (q: Query, { claims, sources, maybe, unknown }: Scope) {
  const sql = yield* InBrain;
  const statuses = q.history ? ['current', 'disputed', 'past'] : ['current', 'disputed'];
  const c = (yield* sql.all<{ id: ClaimId }>(`select id from claims c where brain_id = $1 and id = any($2::text[]) and status = any($3::text[]) order by ${claimTime('c')} desc, id limit $4`, [sql.brainId, [...claims ?? []], statuses, q.limit])).map((r) => r.id);
  const p = (yield* sql.all<{ id: PassageId }>(
    `select p.id from sources s cross join lateral (select id from passages where brain_id = s.brain_id and source_id = s.id order by n limit 1) p where s.brain_id = $1 and s.id = any($2::text[]) order by ${written('s')} desc nulls last, s.id limit $3`, [sql.brainId, [...sources ?? []], q.limit + MORE])).map((r) => r.id);
  const found = yield* loadPassages(p);
  return {
    entities: [], maybe, unknown, claims: yield* loadClaims(c), weak: false, passages: found.slice(0, q.limit).map((x) => ({ ...x, text: clip(x.text, MORE_CHARS * 2), score: 0 })),
    more: found.slice(q.limit).map(({ sourceId, n, title, kind, author, file, at, trust, text }) => ({ sourceId, n, title, kind, author, file, at, trust, text: oneLine(text, MORE_CHARS) })),
  };
});

const thingsOf = (c: Claim): EntityRef[] => [c.subject, ...(c.object ? [c.object] : []), ...c.also];

/** What these are a code name for, or are hidden behind. A deal's papers use one name and people ask by the other. */
export const behind = Effect.fn('search.behind')(function* (ids: EntityId[]) {
  const sql = yield* InBrain;
  if (!ids.length) return [];
  const { members } = yield* groups();
  const all = ids.flatMap(members);
  const rows = yield* sql.all<{ id: EntityId }>(
    `select case when subject = any($2::text[]) then object else subject end as id from claims
      where brain_id = $1 and relation = 'code_name_for' and status = 'current' and object is not null and (subject = any($2::text[]) or object = any($2::text[]))`, [sql.brainId, all]);
  return yield* describe(rows.map((r) => r.id).filter((id) => !all.includes(id)));
});

/**
 * The things whose name really is in the question, whole or as its first word ("Kestrel" for "Kestrel Robotics").
 * A word that is part of a whole name there stands for nothing else: "Veridane Diagnostics" does not ask about the Veridane portal.
 */
export function named(query: string, things: Known[]): Known[] {
  const asked = words(query);
  const names = things.map((e) => [e.name, ...e.names].map((name) => ({ name, own: words(name) })).filter((n) => n.own.length));
  const whole = names.map((all) => all.filter((n) => n.own.every((w) => asked.includes(w))));
  const taken = new Set(whole.flat().filter((n) => n.own.length > 1).flatMap((n) => n.own));
  return things.filter((_, i) => whole[i]!.length || names[i]!.some(({ name, own }) => asked.includes(own[0]!) && !taken.has(own[0]!) && namesAgree(name.split(/\s+/)[0]!, name)));
}

function pick<H extends Hit<string>>(hits: H[], limit: number, always: (h: H) => boolean = () => false): H['id'][] {
  const out: H['id'][] = [];
  let outside = 0;
  for (const h of hits) {
    if (out.length >= limit) break;
    if (h.score < (hits[0]?.score ?? 0) * 0.12 && !always(h)) continue;
    if (h.trust === TRUST.external && ++outside > Math.max(2, limit * OUTSIDE_SHARE)) continue;
    out.push(h.id);
  }
  return out;
}

interface Row<I extends string> { id: I; length: number; words: string[]; counts: number[] }
/** How telling each word is, from how many rows of the brain hold it. */
interface Weights { asked: string[]; keys: string[]; idf: Map<string, number>; wanted: number }

/** BM25. `covered` is how much of what was typed the row holds, by how telling each word is. */
function score(r: Row<string>, w: Weights, average: number): { score: number; covered: number } {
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
const HELD = 'cross join lateral (select array_agg(lexeme) as words, array_agg(cardinality(positions)) as counts from unnest(t.terms) where lexeme = any($2::text[])) hit';
/** The same for a document or a part of one, from its list of words. $4 holds the numbers of the words in $2. */
const heldIn = (from: string) => `cross join lateral (select array_agg(a.word) as words, array_agg(get_byte(w.counts, array_position(w.words, a.number) - 1)) as counts
  from ${from} w, unnest($2::text[], $4::int[]) a(word, number) where array_position(w.words, a.number) is not null) hit`;
const LISTS = {
  claims: HELD,
  sources: heldIn('(select words, counts from source_words w where w.brain_id = t.brain_id and w.source_id = t.id)'),
  source_parts: heldIn('(select t.words, t.counts)'),
};
type Ranked = keyof typeof LISTS;

/**
 * The rows of these tables that match, best first. A long document is one row of `sources` and one of `source_parts` for
 * every further part, and they are ranked as one list. `T` is what `columns` adds to a row.
 */
const rank = Effect.fn('search.rank')(function* <I extends string, T extends object>(tables: { [K in Ranked]?: string }, asked: string[], extra: string[], within: ReadonlySet<string> | null, idIn: (row: Row<I> & T) => string) {
  const sql = yield* InBrain;
  const prefix = wordPrefix(sql.brainId);
  const keys = [...asked, ...extra].slice(0, MAX_WORDS).map((w) => `${prefix}:${w}`);
  const typed = asked.slice(0, MAX_WORDS).map((w) => `${prefix}:${w}`);
  // With a condition all that match are looked at, or the few that fit it could be missing from the best of the rest.
  const candidates = within ? COMMON : CANDIDATES;
  const found: { table: Ranked; columns: string; n: number; len: number; rows: { id: string; counts: number[] }[] }[] = [];
  for (const [table, columns] of Object.entries(tables) as [Ranked, string][]) {
    const [size] = yield* sql.all<{ n: number; len: number }>(`select count(*)::int as n, coalesce(sum(length), 0)::float as len from ${table} where brain_id = $1 and terms is not null`, [sql.brainId]);
    if (size?.n) found.push({ table, columns, ...size, rows: keys.length ? (yield* sql.all<{ id: string; counts: number[] }>(`select id, counts from ${table}_matching($1::text[], ${COMMON}, ${candidates})`, [keys])) : [] });
  }
  const size = found.reduce((sum, f) => sum + f.n, 0);
  const average = found.reduce((sum, f) => sum + f.len, 0) / (size || 1) || 1;
  const idf = new Map(keys.map((k, i) => { const n = found.reduce((sum, f) => sum + (f.rows[0]?.counts[i] ?? 0), 0); return [k, Math.log(1 + Math.max(0, size - n + 0.5) / (n + 0.5))]; }));
  const weights = { asked: typed, keys, idf, wanted: typed.reduce((sum, k) => sum + idf.get(k)!, 0) };
  const hits: (Row<I> & T & Hit<I>)[] = [];
  for (const { table, columns, rows } of found) {
    // The id of a part begins with that of its document.
    const ids = rows.map((r) => r.id).filter((id) => !within || within.has(id.split('/')[0]!));
    if (!ids.length) continue;
    const held = yield* sql.all<Row<I> & T & { trust: Trust }>(
      `select ${columns}, t.length, hit.words, hit.counts from ${table} t ${LISTS[table]} where t.brain_id = $1 and t.id = any($3::text[]) and hit.words is not null`,
      [sql.brainId, keys, ids, ...(table === 'claims' ? [] : [keys.map((k) => wordNumber(k.slice(prefix.length + 1)))])]);
    for (const r of held) if (!within || within.has(idIn(r))) hits.push({ ...r, ...score(r, weights, average) });
  }
  return { hits: hits.sort((a, b) => b.score - a.score), weights, cut: found.some((f) => f.rows[0]?.counts.some((n) => n >= COMMON) || f.rows.length >= candidates) };
});

const rankClaims = Effect.fn('search.rankClaims')(function* (asked: string[], extra: string[], statuses: ClaimStatus[], vector: number[] | null, model: string | null, within: Set<ClaimId> | null) {
  const sql = yield* InBrain;
  const columns = 't.id, t.trust, array(select l.entity_id from claim_entities l where l.brain_id = t.brain_id and l.claim_id = t.id) as things, t.status';
  const { hits } = yield* rank<ClaimId,{ status: ClaimStatus; things: EntityId[] }>({ claims: columns }, asked, extra, within, (r) => r.id);
  const lexical: ClaimHit[] = hits.filter((h) => statuses.includes(h.status));
  if (!vector || !model) return lexical;
  const near = yield* sql.all<Omit<ClaimHit, 'score' | 'covered'> & { near: number }>(
    `select ${columns}, 1 - (t.embedding <=> $2::vector) as near from claims t where t.brain_id = $1 and t.embedding_model = $3 and t.status = any($4::text[]) and ($5::text[] is null or t.id = any($5)) order by t.embedding <=> $2::vector limit 60`,
    [sql.brainId, `[${vector.join(',')}]`, model, statuses, within && [...within]]);
  return fuse(lexical, near.map((r) => ({ ...r, score: 0, covered: r.near })), (h) => h.id);
});

/**
 * Every one of these documents that holds any of these words, and which. The words of a long one may be spread over its
 * parts. With `where`, also the passage of each that holds the most of them.
 */
export const holding = Effect.fn('search.holding')(function* (asked: string[], within: Set<SourceId>, where = false) {
  const sql = yield* InBrain;
  const { hits, weights, cut } = yield* rank<string,{ source: SourceId; part: number }>({ sources: 't.id, t.trust, t.id as source, 0 as part', source_parts: 't.id, 0 as trust, t.source_id as source, t.n as part' }, asked, [], within, (r) => r.source);
  const word = (key: string) => key.slice(key.indexOf(':') + 1);
  const held = new Map<SourceId, Set<string>>();
  for (const h of hits) { const all = held.get(h.source) ?? new Set(); held.set(h.source, all); for (const k of h.words) all.add(word(k)); }
  const weight = new Map(weights.keys.map((k) => [word(k), weights.idf.get(k)!]));
  const parts = new Map<SourceId, number>();
  if (where && hits.length) {
    const rows = yield* sql.all<{ source: SourceId; n: number; words: string[] }>(
      `select u.source, t.n, hit.words from unnest($3::text[], $4::int[]) u(source, part)
         cross join lateral (select * from passages p where p.brain_id = $1 and p.source_id = u.source and p.n >= u.part * ${PART} and p.n < (u.part + 1) * ${PART} offset 0) t ${HELD} where hit.words is not null order by t.n`, [sql.brainId, weights.keys, hits.map((h) => h.source), hits.map((h) => h.part)]);
    const best = new Map<SourceId, number>();
    for (const r of rows) {
      const worth = r.words.reduce((sum, k) => sum + weights.idf.get(k)!, 0);
      if (worth > (best.get(r.source) ?? -1)) { best.set(r.source, worth); parts.set(r.source, r.n); }
    }
  }
  return { held, weight, cut, parts };
});

/** The best passages of the best documents, `per` of each at most. */
const rankPassages = Effect.fn('search.rankPassages')(function* (asked: string[], extra: string[], vector: number[] | null, model: string | null, within: Set<SourceId> | null, per: number) {
  const sql = yield* InBrain;
  interface Unit { source: SourceId; part: number }
  const { hits, weights } = yield* rank<string,Unit>({
    sources: 't.id, t.trust, t.id as source, 0 as part',
    source_parts: 't.id, (select s.trust from sources s where s.brain_id = t.brain_id and s.id = t.source_id) as trust, t.source_id as source, t.n as part',
  }, asked, extra, within, (r) => r.source);
  const weight = new Map(weights.keys.map((k) => [k.slice(k.indexOf(':') + 1), weights.idf.get(k)!]));
  const units = [...hits.slice(0, CLOSER), ...hits.slice(CLOSER).sort((x, y) => y.covered - x.covered || y.score - x.score).slice(0, FULLEST)];
  const unitOf = new Map(units.map((h) => [`${h.source}/${h.part}`, h]));
  const rows = units.length ? (yield* sql.all<Row<PassageId> & Unit>(
    `select t.id, t.source_id as source, u.part, t.length, hit.words, hit.counts from unnest($3::text[], $4::int[]) u(source, part)
       cross join lateral (select * from passages p where p.brain_id = $1 and p.source_id = u.source and p.n >= u.part * ${PART} and p.n < (u.part + 1) * ${PART} offset 0) t ${HELD} where hit.words is not null`,
    [sql.brainId, weights.keys, units.map((h) => h.source), units.map((h) => h.part)])) : [];
  const average = Math.max(NOT_LONG, rows.reduce((sum, r) => sum + r.length, 0) / (rows.length || 1));
  const best = <T extends { source: SourceId }>(ranked: T[]): T[] => {
    const taken = new Map<SourceId, number>();
    return ranked.filter(({ source }) => { const n = (taken.get(source) ?? 0) + 1; taken.set(source, n); return n <= per; });
  };
  const lexical = best(rows.map((r): PassageHit => {
    const s = score(r, weights, average);
    const unit = unitOf.get(`${r.source}/${r.part}`)!;
    return { id: r.id, source: r.source, trust: unit.trust, covered: s.covered, score: Math.max(unit.score, PASSAGE_ALONE * s.score) + PASSAGE_SHARE * s.score };
  }).sort((a, b) => b.score - a.score));
  if (!vector || !model) return { passages: lexical, weight };
  const near = yield* sql.all<Omit<PassageHit, 'score' | 'covered'> & { near: number }>(
    `select t.id, t.source_id as source, (select s.trust from sources s where s.brain_id = t.brain_id and s.id = t.source_id) as trust, 1 - (t.embedding <=> $2::vector) as near
       from passages t where t.brain_id = $1 and t.embedding_model = $3 and ($4::text[] is null or t.source_id = any($4)) order by t.embedding <=> $2::vector limit ${NEAREST}`, [sql.brainId, `[${vector.join(',')}]`, model, within && [...within]]);
  return { passages: fuse(lexical, best(near).map((r) => ({ ...r, score: 0, covered: r.near })), (h) => h.id), weight };
});

/** Two rankings as one, by place. Closeness in meaning counts as an answer only when it is close. */
function fuse<T extends Hit<string>>(lexical: T[], near: T[], key: (h: T) => string): T[] {
  const fused = new Map<string, T>();
  for (const [share, list] of [[1, lexical.slice(0, 100)], [MEANING, near.map((h) => ({ ...h, covered: h.covered >= 0.5 ? h.covered : 0 }))]] as const) {
    list.forEach((h, i) => {
      const at = fused.get(key(h)) ?? { ...h, score: 0 };
      fused.set(key(h), { ...at, score: at.score + share / (RRF + i + 1), covered: Math.max(at.covered, h.covered) });
    });
  }
  return [...fused.values()].sort((a, b) => b.score - a.score);
}

export const loadPassages = Effect.fn('search.loadPassages')(function* (ids: PassageId[]) {
  const sql = yield* InBrain;
  if (!ids.length) return [];
  const rows = yield* sql.all<{ id: PassageId; source_id: SourceId; n: number; heading: string; text: string; title: string; kind: SourceKind; author: string | null; sent_to: string[]; copied_to: string[]; file: string | null; at: Date | null; trust: Trust; parts: number; labels: string[] | null }>(
    `select p.id, p.source_id, p.n, (select max(x.n) + 1 from passages x where x.brain_id = p.brain_id and x.source_id = p.source_id) as parts,
        (select array_agg(l.type || ': ' || l.value order by l.type, l.value) from labels l where l.brain_id = p.brain_id and l.source_id = p.source_id and l.n = p.n) as labels, p.heading, p.text, s.title, s.kind, s.author, s.sent_to, s.copied_to, case when s.stored then s.file_name end as file, ${written('s')} as at, s.trust from passages p join sources s on s.brain_id = p.brain_id and s.id = p.source_id
      where p.brain_id = $1 and p.id = any($2::text[])`, [sql.brainId, ids]);
  const changed = yield* changes(rows.map((r) => r.source_id));
  const also = yield* otherNames(rows.map((r) => r.source_id));
  return ids.flatMap((id) => rows.filter((r) => r.id === id).map((r) => ({
    id, sourceId: r.source_id, n: r.n, last: r.n, parts: r.parts, title: r.title, kind: r.kind, author: r.author, to: r.sent_to, cc: r.copied_to, file: r.file, at: r.at?.toISOString() ?? null, trust: trustName(r.trust), heading: r.heading, text: r.text, labels: (r.labels ?? []).map((l) => (also.has(l) ? `${l} (${also.get(l)!})` : l)),
    ...split(changed.filter((c) => c.source_id === r.source_id && squash(r.text).includes(squash(c.quote)))),
  })));
});
type Loaded = Effect.Success<ReturnType<typeof loadPassages>>[number];
interface Section { p: Loaded; first: number; last: number; text: string }
/** What to show of each: in a long document the section it stands in, elsewhere the stretch that fits best. */
const sections = Effect.fn('search.sections')(function* (found: Loaded[], weight: Map<string, number>) {
  const sql = yield* InBrain;
  const long = found.filter((p) => p.parts >= LONG);
  const near = long.length ? (yield* sql.all<{ source_id: SourceId; n: number; heading: string; text: string }>(
    `select p.source_id, p.n, p.heading, p.text from unnest($2::text[], $3::int[]) w(source, n) cross join lateral (select * from passages p where p.brain_id = $1 and p.source_id = w.source and p.n between w.n - 2 and w.n + 2 offset 0) p`,
    [sql.brainId, long.map((p) => p.sourceId), long.map((p) => p.n)])) : [];
  return found.map((p) => {
    if (p.parts < LONG) return { p, first: p.n, last: p.n, text: snippet(p.text, weight, PASSAGE_CHARS) };
    const part = (n: number) => near.find((x) => x.source_id === p.sourceId && x.n === n && x.heading === p.heading);
    let [first, last, text] = [p.n, p.n, p.text];
    for (const step of [1, -1, 1, -1]) {
      const next = part(step > 0 ? last + 1 : first - 1);
      if (!next || text.length + next.text.length > SECTION_CHARS) continue;
      if (step > 0) { last++; text += `\n\n${next.text}`; } else { first--; text = `${next.text}\n\n${text}`; }
    }
    return { p, first, last, text };
  });
});
const split = (found: { now: string; disputed: boolean }[]) => ({ changed: found.filter((c) => !c.disputed).map((c) => c.now), disputed: found.filter((c) => c.disputed).map((c) => c.now) });
const squash = (s: string) => s.replace(/\s+/g, ' ').toLowerCase();
