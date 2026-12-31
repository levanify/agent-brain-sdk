/**
 * Claims, from the moment one is written to the day it ends. Everything that adds, closes or settles a
 * claim is here, so its status, its dates and what replaced it always agree.
 *
 *   current ──► past       a later claim, a correction, a new version of its source, or its own last day
 *   current ──► disputed   it contradicts a better-supported claim
 *   disputed ─► current or past, when an owner decides
 *
 * Losing the claim that closed or disputed it makes a claim current again, unless a later one had replaced that one too.
 */
import { Effect } from 'effect';
import { Conflict } from '../errors.js';
import { TRUST, trustName, type ClaimId, type ClaimStatus, type EntityId, type SourceId, type SourceKind, type Trust } from '../types.js';
import { newId } from './random.js';
import { InBrain } from './db.js';
import { now } from './now.js';
import { describe, groups } from './entities.js';
import { toVector, wordPrefix } from '../rules/text.js';

const CLAIMS_ON_PAGE = 300;

export interface NewClaim { subject: EntityId; relation: string; object: EntityId | null; also?: EntityId[]; text: string; from: Date | null; until: Date | null; trust: Trust; source: SourceId; quote: string; /** The day the source said it, if that is known. */ said: Date | null }

/** What a claim is about is searched along with what it says, under every name it goes by. */
const termsOf = Effect.fn('claims.termsOf')(function* (text: string, things: EntityId[]) {
  const sql = yield* InBrain;
  const names = (yield* describe(things)).flatMap((e) => [e.name, ...e.names]).filter((n) => !text.includes(n));
  return toVector(wordPrefix(sql.brainId), [text, ...names].join('\n'));
});
/** These things lost a name, so what is said of them is no longer found by it. */
export const reword = Effect.fn('claims.reword')(function* (things: EntityId[]) {
  const sql = yield* InBrain;
  const rows = yield* sql.all<{ id: ClaimId; text: string; things: EntityId[] }>(
    `select c.id, c.text, (select array_agg(l.entity_id) from claim_entities l where l.brain_id = $1 and l.claim_id = c.id) as things from claims c
      where c.brain_id = $1 and c.id = any(array(select claim_id from claim_entities where brain_id = $1 and entity_id = any($2::text[])))`, [sql.brainId, things]);
  for (const c of rows) {
    const { vector, length } = yield* termsOf(c.text, c.things);
    yield* sql.run('update claims set terms = $3::tsvector, length = $4 where brain_id = $1 and id = $2', [sql.brainId, c.id, vector, length]);
  }
});

/** A claim and the words it rests on are written together: there is no claim without evidence. */
export const addClaim = Effect.fn('claims.addClaim')(function* (c: NewClaim) {
  const sql = yield* InBrain;
  const id = yield* newId('claim');
  const things = [...new Set([c.subject, ...(c.object ? [c.object] : []), ...(c.also ?? [])])];
  const { vector, length } = yield* termsOf(c.text, things);
  yield* sql.run(
    `insert into claims (brain_id, id, subject, relation, object, text, valid_from, valid_until, trust, terms, length) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::tsvector, $11)`,
    [sql.brainId, id, c.subject, c.relation, c.object, c.text, c.from, c.until, c.trust, vector, length]);
  // Without an object, the others still start at place 2: what stands at place 1 is what the relation points to.
  const place = (e: EntityId, i: number) => (e === c.subject ? 0 : e === c.object ? 1 : i + 2);
  yield* sql.run('insert into claim_entities (brain_id, claim_id, entity_id, place) select $1, $2, * from unnest($3::text[], $4::int[])', [sql.brainId, id, things, things.map(place)]);
  yield* addEvidence(id, c.source, c.quote, c.said);
  return id;
});
export const addEvidence = Effect.fn('claims.addEvidence')(function* (claim: ClaimId, source: SourceId, quote: string, said: Date | null) { const sql = yield* InBrain; return yield* sql.run('insert into evidence (brain_id, claim_id, source_id, quote, said_at) values ($1, $2, $3, $4, $5) on conflict do nothing', [sql.brainId, claim, source, quote, said]); });
/** What a claim is sorted by: when it began to be true, or else when it was last said. Without either it comes last. */
export const claimTime = (c: string): string => `coalesce(${c}.valid_from, (select max(e.said_at) from evidence e where e.brain_id = ${c}.brain_id and e.claim_id = ${c}.id), '-infinity')`;

/** These claims lost evidence: each is trusted no further than the best of what is left. The word of an owner stays. */
export const retrust = Effect.fn('claims.retrust')(function* (claims: ClaimId[]) { const sql = yield* InBrain; return yield* sql.run(
  `update claims c set trust = least(c.trust, (select max(s.trust) from evidence e join sources s on s.brain_id = e.brain_id and s.id = e.source_id where e.brain_id = $1 and e.claim_id = c.id))
    where c.brain_id = $1 and c.id = any($2::text[]) and c.trust < $3`, [sql.brainId, claims, TRUST.confirmed]); });

/** Said before, by one more source: it may be better trusted now. */
export const supportClaim = Effect.fn('claims.supportClaim')(function* (claim: ClaimId, by: { source: SourceId; quote: string; trust: Trust; said: Date | null }) {
  const sql = yield* InBrain;
  yield* addEvidence(claim, by.source, by.quote, by.said);
  yield* sql.run('update claims set trust = greatest(trust, $3) where brain_id = $1 and id = $2', [sql.brainId, claim, by.trust]);
});

interface ClaimRow { id: ClaimId; subject: EntityId; relation: string; object: EntityId | null; text: string; status: ClaimStatus; valid_from: Date | null; valid_until: Date | null; replaced_by: ClaimId | null; disputes: ClaimId | null; trust: Trust }

/** Claims with their evidence, in the order asked for. */
export const loadClaims = Effect.fn('claims.loadClaims')(function* (ids: ClaimId[]) {
  const sql = yield* InBrain;
  if (!ids.length) return [];
  const rows = yield* sql.all<ClaimRow>('select id, subject, relation, object, text, status, valid_from, valid_until, replaced_by, disputes, trust from claims where brain_id = $1 and id = any($2::text[])', [sql.brainId, ids]);
  const evidence = yield* sql.all<{ claim_id: ClaimId; source_id: SourceId; title: string; kind: SourceKind; author: string | null; at: Date | null; trust: Trust; quote: string }>(
    `select e.claim_id, e.source_id, s.title, s.kind, s.author, e.said_at as at, s.trust, e.quote from evidence e join sources s on s.brain_id = e.brain_id and s.id = e.source_id
      where e.brain_id = $1 and e.claim_id = any($2::text[]) order by s.trust desc, e.said_at desc nulls last, s.at desc`, [sql.brainId, ids]);
  const others = yield* sql.all<{ claim_id: ClaimId; entity_id: EntityId }>('select claim_id, entity_id from claim_entities where brain_id = $1 and claim_id = any($2::text[]) and place > 1 order by place', [sql.brainId, ids]);
  const { root } = yield* groups();
  const refs = new Map((yield* describe([...rows.flatMap((r) => [r.subject, ...(r.object ? [r.object] : [])]), ...others.map((o) => o.entity_id)])).map((e) => [e.id, { id: e.id, type: e.type, name: e.name }]));
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.flatMap((id) => {
    const r = byId.get(id);
    if (!r) return [];
    const said = evidence.filter((e) => e.claim_id === id).map((e) => ({ sourceId: e.source_id, title: e.title, kind: e.kind, author: e.author, at: e.at?.toISOString() ?? null, trust: trustName(e.trust), quote: e.quote }));
    return [{
      id, date: said.flatMap((e) => e.at ?? []).sort().at(-1) ?? null, subject: refs.get(root(r.subject))!, relation: r.relation, object: r.object ? refs.get(root(r.object)) ?? null : null, text: r.text, status: r.status,
      also: [...new Set(others.filter((o) => o.claim_id === id).map((o) => root(o.entity_id)))].filter((e) => e !== root(r.subject) && (!r.object || e !== root(r.object))).flatMap((e) => refs.get(e) ?? []),
      from: r.valid_from?.toISOString() ?? null, until: r.valid_until?.toISOString() ?? null, replacedBy: r.replaced_by, disputes: r.disputes, trust: trustName(r.trust),
      evidence: said,
    }];
  });
});

/** The claims about an entity, what is true now first and then the best supported and latest. */
export const claimsAbout = Effect.fn('claims.claimsAbout')(function* (entity: EntityId) {
  const sql = yield* InBrain;
  const { members } = yield* groups();
  const rows = yield* sql.all<{ id: ClaimId }>(
    `select id from claims c where brain_id = $1 and id = any(array(select claim_id from claim_entities where brain_id = $1 and entity_id = any($2::text[]))) order by (status = 'past'), trust desc, ${claimTime('c')} desc limit ${CLAIMS_ON_PAGE}`, [sql.brainId, members(entity)]);
  return yield* loadClaims(rows.map((r) => r.id));
});
export const claimsFrom = Effect.fn('claims.claimsFrom')(function* (source: SourceId) {
  const sql = yield* InBrain;
  const rows = yield* sql.all<{ claim_id: ClaimId }>('select claim_id from evidence where brain_id = $1 and source_id = $2', [sql.brainId, source]);
  return yield* loadClaims(rows.map((r) => r.claim_id));
});
/** Everything a claim replaced, directly or through others. */
export const claimsBefore = Effect.fn('claims.claimsBefore')(function* (claim: ClaimId) {
  const sql = yield* InBrain;
  const rows = yield* sql.all<{ id: ClaimId }>(
    `with recursive back as (select id from claims where brain_id = $1 and replaced_by = $2 union select c.id from claims c join back b on c.brain_id = $1 and c.replaced_by = b.id) select id from back limit 50`, [sql.brainId, claim]);
  return yield* loadClaims(rows.map((r) => r.id));
});

/** Old text goes on saying what was true when it was written. These are the parts that no longer are, and the parts that better sources contradict. */
export const changes = Effect.fn('claims.changes')(function* (sourceIds: SourceId[]) {
  const sql = yield* InBrain;
  if (!sourceIds.length) return [];
  return yield* sql.all<{ source_id: SourceId; quote: string; now: string; disputed: boolean }>(
    `select e.source_id, e.quote, n.text as now, c.status = 'disputed' as disputed from evidence e join claims c on c.brain_id = e.brain_id and c.id = e.claim_id join claims n on n.brain_id = c.brain_id and n.id = case c.status when 'past' then c.replaced_by when 'disputed' then c.disputes end
      where e.brain_id = $1 and e.source_id = any($2::text[])`, [sql.brainId, [...new Set(sourceIds)]]);
});

interface Dated { id: ClaimId; trust: Trust; from: Date | null }
/**
 * Two claims that cannot both hold. The later one wins, unless less is known about where it comes from. If nobody knows
 * when one was said, neither is out of date: both stay, each with what is known of its day, and whoever asks sees that.
 */
export const contradict = Effect.fn('claims.contradict')(function* (a: Dated, b: Dated) {
  const sql = yield* InBrain;
  const dated = a.from !== null && b.from !== null;
  if (!dated && a.trust === b.trust) return;
  const [newer, older] = (dated ? a.from! >= b.from! : a.trust < b.trust) ? [a, b] : [b, a];
  if (dated && newer.trust >= older.trust) {
    // What starts next month has not replaced anything yet: the old claim holds until that day.
    yield* sql.run(`update claims set status = case when $3::timestamptz > now() then status else 'past' end, valid_until = $3, replaced_by = $4 where brain_id = $1 and id = $2 and status <> 'past'`, [sql.brainId, older.id, newer.from, newer.id]);
  } else yield* sql.run(`update claims set status = 'disputed', disputes = $3 where brain_id = $1 and id = $2 and status = 'current'`, [sql.brainId, newer.id, older.id]);
});

/** Claims whose last day has come. */
export const expire = Effect.fn('claims.expire')(function* () {
  const sql = yield* InBrain;
  yield* sql.run(`update claims set status = 'past' where brain_id = $1 and status = 'current' and valid_until <= now()`, [sql.brainId]);
});

/** What only the old version of a document said, and the new version no longer does, has ended. */
export const retireUnrepeated = Effect.fn('claims.retireUnrepeated')(function* (source: { key: string; at: Date }) {
  const sql = yield* InBrain;
  yield* sql.run(
    `update claims c set status = 'past', valid_until = coalesce(valid_until, $3) where c.brain_id = $1 and c.status <> 'past'
        and exists (select 1 from evidence e join sources s on s.brain_id = e.brain_id and s.id = e.source_id where e.brain_id = c.brain_id and e.claim_id = c.id and s.key = $2)
        and not exists (select 1 from evidence e join sources s on s.brain_id = e.brain_id and s.id = e.source_id where e.brain_id = c.brain_id and e.claim_id = c.id and s.replaced_by is null)`,
    [sql.brainId, source.key, source.at]);
});

/** Claims with no evidence left, then entities with no claims left. */
export const dropUnsupported = Effect.fn('claims.dropUnsupported')(function* () {
  const sql = yield* InBrain;
  type Link = Pick<ClaimRow, 'id' | 'status' | 'replaced_by' | 'disputes' | 'valid_until'>;
  const lost = new Map((yield* sql.all<Link>(
    `delete from claims c where brain_id = $1 and not exists (select 1 from evidence e where e.brain_id = c.brain_id and e.claim_id = c.id) returning id, status, replaced_by, disputes, valid_until`, [sql.brainId])).map((r) => [r.id, r]));
  const gone = [...lost.keys()];
  if (gone.length) {
    // What had replaced a claim that is gone, however many went, and since when.
    const after = (c: Link, id: ClaimId): { by: ClaimId | null; until: Date | null } => {
      let last = lost.get(id)!;
      while (last.replaced_by && lost.has(last.replaced_by)) last = lost.get(last.replaced_by)!;
      return last.replaced_by && last.replaced_by !== c.id ? { by: last.replaced_by, until: last.valid_until } : { by: null, until: null };
    };
    const rows = yield* sql.all<Link>('select id, status, replaced_by, disputes, valid_until from claims where brain_id = $1 and (replaced_by = any($2::text[]) or disputes = any($2::text[]))', [sql.brainId, gone]);
    const today = yield* now;
    for (const c of rows) {
      // It stands against that one now, or on its own again.
      const disputes = c.disputes && lost.has(c.disputes) ? after(c, c.disputes).by : c.disputes;
      const ended = c.replaced_by && lost.has(c.replaced_by) ? after(c, c.replaced_by) : null;
      const past = ended ? ended.until !== null && ended.until <= today : c.status === 'past';
      yield* sql.run('update claims set status = $3, replaced_by = $4, valid_until = $5, disputes = $6 where brain_id = $1 and id = $2',
        [sql.brainId, c.id, past ? 'past' : disputes ? 'disputed' : 'current', ended ? ended.by : c.replaced_by, ended ? ended.until : c.valid_until, disputes]);
    }
  }
  // Names learned from sources that are gone go too, unless the entity still has claims to hang them on, or a text that names it.
  yield* sql.run(
    `delete from entities e where brain_id = $1
       and not exists (select 1 from claim_entities c where c.brain_id = e.brain_id and c.entity_id = e.id)
       and not exists (select 1 from names n join labels l on l.brain_id = n.brain_id and l.key = n.key and l.type = e.type where n.brain_id = e.brain_id and n.entity_id = e.id)
       and not exists (select 1 from entities m where m.brain_id = e.brain_id and m.merged_into = e.id)`, [sql.brainId]);
  return gone;
});

/** Take a claim out as if nobody had said it. What it had replaced or disputed stands again. */
export const removeClaim = Effect.fn('claims.removeClaim')(function* (id: ClaimId) {
  const sql = yield* InBrain;
  yield* sql.run('delete from evidence where brain_id = $1 and claim_id = $2', [sql.brainId, id]);
  yield* dropUnsupported();
});

/** An owner says which of two contradicting claims to believe. */
export const settle = Effect.fn('claims.settle')(function* (disputed: ClaimId, believeIt: boolean) {
  const sql = yield* InBrain;
  const c = yield* sql.one<{ disputes: ClaimId; at: Date }>(`select disputes, coalesce(nullif(${claimTime('c')}, '-infinity'), created_at) as at from claims c where brain_id = $1 and id = $2 and status = 'disputed' for update`, [sql.brainId, disputed]);
  if (!c) return yield* new Conflict({ message: 'This was already decided.' });
  const [keep, close] = believeIt ? [disputed, c.disputes] : [c.disputes, disputed];
  // Either may have ended since: to believe what used to be true does not make it true today, and what replaced the other stays.
  yield* sql.run(`update claims set status = case status when 'past' then 'past' else 'current' end, disputes = null, trust = $3 where brain_id = $1 and id = $2`, [sql.brainId, keep, TRUST.confirmed]);
  yield* sql.run(`update claims set status = 'past', disputes = null, valid_until = $3, replaced_by = $4 where brain_id = $1 and id = $2 and status <> 'past'`, [sql.brainId, close, c.at, keep]);
});
