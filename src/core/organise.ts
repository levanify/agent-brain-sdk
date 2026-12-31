/**
 * Organising: read what was fed, once, and write down who and what it is about and what it says.
 *
 * The model reads; the code decides. What keeps it cheap and honest:
 *  - One call covers several small sources, or one stretch of a long one. Several calls run at once, and
 *    what they found is compared before any of it is saved, since none of them saw what the others read.
 *  - Nothing is queued. What is pending is whatever row says so, so a crash or a bad answer loses nothing.
 *  - A claim needs a quote that really is in the source. No quote, no claim.
 *  - An amount in a claim has to stand in the source: the model does not count or add up.
 *  - The date of a source or a claim has to stand in the text too, or it is the one known before, or none.
 *  - A newer claim closes an older one only if they share an entity, and it is at least as trusted.
 *    Otherwise both stand and an owner is asked.
 *  - It never rewrites its own writing. Pages come from claims, and claims come from sources.
 */
import { AccessRefused, AccessUnreachable } from '@agent-access/client/effect';
import { Database, type DatabaseError } from '@agent-kit/database/effect';
import { Cause, Effect, Exit, Result, Schema } from 'effect';
import type { EntityId, SourceId } from '../types.js';
import { InBrain, inBrain } from './db.js';
import { groups, mentioned } from './entities.js';
import { nameKeys } from '../rules/names.js';
import { COMPARE, prompt, withWishes } from '../rules/instructions.js';
import { schemaFor, UnusableAnswer, type ModelFailed, type Organiser } from './models.js';
import { policyFor } from './policy.js';
import { newUuid } from './random.js';
import { Answer, numbered, whenOf, type Context, type Held, type Link, type OldClaim, type Piece, type Reading, type SourceRow } from '../rules/reading.js';
import { save } from './record.js';
import { batches, BATCH_SOURCES, halved, split } from '../rules/stretches.js';
import { clip, day, oneLine, words } from '../rules/text.js';

const KNOWN_ENTITIES = 60;
/** The entities shown are the likeliest of this many. */
const ENTITIES_COMPARED = 1000;
const KNOWN_CLAIMS = 80;
/** The claims shown are the closest of this many, the latest first. */
const CLAIMS_COMPARED = 5000;
const LEASE_SECONDS = 600;
/** How much of what came before is shown with a reply or an attachment. */
const AROUND_MESSAGES = 3;
const AROUND_CHARS = 700;
/** Calls at the same time, unless the settings say otherwise. With eight, one thing was more often recorded twice. */
const AT_ONCE = 4;

const SCHEMA = schemaFor(Answer);
const readAnswer = Schema.decodeUnknownResult(Answer);

const Links = Schema.Struct({ links: Schema.Array(Schema.Struct({ new: Schema.String, old: Schema.String, how: Schema.Literals(['replaces', 'same']) })) });
const LINKS_SCHEMA = schemaFor(Links);
const readLinks = Schema.decodeUnknownResult(Links);
const misshapen = () => new UnusableAnswer({ message: 'The answer did not have the agreed shape.' });

/** One worker's hold on one brain. */
interface Turn<E> { brainId: string; lease: string; domains: string[]; /** These had no usable answer in this run. */ unusable: Set<SourceId>; model: Organiser<E>; done: OrganiseResult }
export interface OrganiseResult { sources: number; claims: number; entities: number; calls: number; /** Claims of the model that did not pass: no such quote, or about nothing it had listed. */ dropped: number; /** Sources the model gave no usable answer for. */ unusable: number }

/** A model failed. The background leaves this brain alone for a while, longer each time, and says why. */
export const waitAfter = Effect.fn('organise.waitAfter')(function* (brainId: string, why: string) {
  const db = yield* Database;
  yield* db.run('update brains set failures = failures + 1, last_error = $2, retry_at = now() + make_interval(mins => least(1440, 2 ^ least(failures + 1, 11))::int) where id = $1', [brainId, why.slice(0, 500)]);
});
export class TakenOver extends Schema.TaggedError<TakenOver, { readonly brand: unique symbol }>()('TakenOver', { message: Schema.String }) {}
const isUnusable = Schema.is(UnusableAnswer);
/** Whoever asked may not spend that much, or Agent Access is away. That is no fault of the brain's. */
export const isUnpaid = Schema.is(Schema.Union([AccessRefused, AccessUnreachable]));

/** Work through everything a brain has pending. Returns null if another worker has it. */
export const organise = Effect.fn('organise.organise')(function* <E>(brainId: string, model: Organiser<E>, atOnce: number = AT_ONCE) {
  const db = yield* Database;
  const lease = yield* newUuid;
  const taken = yield* db.one<{ domains: string[] }>(
    `update brains set lease = $2, lease_until = now() + make_interval(secs => $3) where id = $1 and (lease_until is null or lease_until < now()) returning domains`, [brainId, lease, LEASE_SECONDS]);
  if (!taken) return null;
  const done: OrganiseResult = { sources: 0, claims: 0, entities: 0, calls: 0, dropped: 0, unusable: 0 };
  const turn: Turn<E> = { brainId, lease, domains: taken.domains, unusable: new Set(), model, done };
  const free = db.run('update brains set lease_until = null where id = $1 and lease = $2', [brainId, lease]);
  const work = Effect.gen(function* () {
    for (let sources = yield* next(brainId, atOnce); sources.length; sources = yield* next(brainId, atOnce)) {
      const groups = batches(sources).flatMap(split);
      const unread = new Set<SourceId>();
      for (let i = 0; i < groups.length; i += atOnce) yield* round(turn, groups.slice(i, i + atOnce), unread);
    }
    done.unusable = turn.unusable.size;
    yield* db.run('update brains set lease_until = null, failures = 0, retry_at = null, last_error = null where id = $1 and lease = $2', [brainId, lease]);
    return done;
  });
  return yield* Effect.onExit(work, (exit) => {
    if (Exit.isSuccess(exit)) return Effect.void;
    const why = Cause.squash(exit.cause);
    // Nobody pays, or the server is stopping: then it does not have to wait. After any other failure it waits longer each
    // time, up to a day. The sources stay pending, and stay searchable.
    return Cause.hasInterrupts(exit.cause) || isUnpaid(why) ? free : Effect.andThen(free, waitAfter(brainId, why instanceof Error ? why.message : String(why)));
  });
});

/** The oldest pending sources first, so that later news replaces earlier news and not the reverse. */
const next = Effect.fn('organise.next')(function* (brainId: string, atOnce: number) {
  return yield* inBrain(brainId, Effect.gen(function* () {
    const sql = yield* InBrain;
    const rows = yield* sql.all<Omit<SourceRow, 'extract'>>(
      `select id, key, version, kind, title, author, people, sent_to, copied_to, at, dated_by, fed_at, text, trust, thread, read_to, fed_by from sources
        where brain_id = $1 and organised_at is null and replaced_by is null and not to_read and not to_screen order by at, id limit ${BATCH_SOURCES * atOnce}`, [sql.brainId]);
    const wanted = new Map<string | null, string>();
    for (const by of new Set(rows.map((r) => r.fed_by))) wanted.set(by, (yield* policyFor(by)).extract);
    return rows.map((r): SourceRow => ({ ...r, extract: wanted.get(r.fed_by)! }));
  }));
});

/**
 * Read several groups at once, compare them, and save them in order. If a comparison is of no use, that group and
 * the ones after it are read again one by one, with everything saved before in view. A group that failed is not
 * saved: its sources stay pending. `unread` holds them, so that a long one never counts as read with a stretch missing.
 */
const round = Effect.fn('organise.round')(function* <E>(turn: Turn<E>, groups: Piece[][], unread: Set<SourceId>) {
  const { done } = turn;
  const skip = (pieces: Piece[]) => { for (const p of pieces) unread.add(p.source.id); };
  const answers = yield* Effect.forEach(groups, (pieces) => Effect.result(read(turn, pieces)), { concurrency: 'unbounded' });
  answers.forEach((r, i) => { if (Result.isFailure(r)) skip(groups[i]!); });
  const readings = answers.flatMap((r) => (Result.isSuccess(r) ? r.success : []));
  const compared = yield* Effect.forEach(readings, (r, i) => Effect.result(compare(turn, readings.slice(0, i), r)), { concurrency: 'unbounded' });

  const found = compared.map((r) => (Result.isSuccess(r) ? r.success : null));
  const useless = compared.map((r) => Result.isFailure(r) && isUnusable(r.failure));

  const held = new Map<string, Held>();
  let oneByOne = false;
  for (const [i, first] of readings.entries()) {
    const links = found[i]!;
    const unusable = useless[i]!;
    if ((!links && !unusable) || first.pieces.some((p) => unread.has(p.source.id))) { skip(first.pieces); continue; }
    oneByOne ||= unusable;
    for (const r of oneByOne ? (yield* read(turn, first.pieces)) : [first]) {
      yield* hold(turn);
      const saved = yield* inBrain(turn.brainId, save(r, oneByOne || !links ? [] : links, held, turn.unusable));
      for (const [ref, claim] of saved.claims) held.set(`${i}.${ref}`, claim);
      done.sources += r.pieces.filter((p) => p.last).length;
      done.claims += saved.added;
      done.entities += saved.entities;
      done.dropped += saved.dropped;
    }
  }
  const [failure] = [...answers.flatMap(whyFailed), ...compared.flatMap(whyFailed)].filter((why) => !isUnusable(why));
  if (failure !== undefined) return yield* Effect.fail(failure);
});

const whyFailed = <A, E>(r: Result.Result<A, E>): E[] => (Result.isFailure(r) ? [r.failure] : []);

const hold = Effect.fn('organise.hold')(function* ({ brainId, lease }: Pick<Turn<never>, 'brainId' | 'lease'>) {
  const db = yield* Database;
  const held = yield* db.run(`update brains set lease_until = now() + make_interval(secs => $3) where id = $1 and lease = $2 and lease_until > now()`, [brainId, lease, LEASE_SECONDS]);
  if (!held) return yield* new TakenOver({ message: 'Took too long, and another worker took over.' });
});

/** What a reading replaces or repeats in the earlier ones of its round. Only claims about the same thing are compared. */
const compare = Effect.fn('organise.compare')(function* <E>({ model, done }: Turn<E>, earlier: Reading[], later: Reading) {
  const ours = about(later);
  const theirs = earlier.flatMap((r, i) => about(r).map((c) => ({ ...c, ref: `${i}.${c.ref}` })));
  const meet = (a: { things: string[] }, all: { things: string[] }[]) => all.some((b) => b.things.some((t) => a.things.includes(t)));
  const newer = ours.filter((c) => meet(c, theirs));
  const near = theirs.filter((c) => meet(c, ours));
  const none: Link[] = [];
  if (!near.length) return none;
  const alike = likeness(newer.map((c) => c.text).join('\n'), near.map((c) => c.text));
  const older = near.map((c, i) => ({ ...c, alike: alike[i]! })).sort((a, b) => b.alike - a.alike).slice(0, KNOWN_CLAIMS);
  const lines = (kind: string, all: typeof near) => all.map((c, i) => `${kind}${i + 1}. [${c.on}] ${oneLine(c.text)}`);
  const c = yield* model.complete({ system: COMPARE, user: ['# Older claims', ...lines('O', older), '', '# Newer claims', ...lines('C', newer)].join('\n'), schema: LINKS_SCHEMA });
  done.calls++;
  const { links } = yield* Effect.fromResult(Result.mapError(readLinks(c.json), misshapen));
  return links.flatMap((l): Link[] => {
    const [a, b] = [newer[numbered('C', l.new)], older[numbered('O', l.old)]];
    return a && b && meet(a, [b]) ? [{ claim: a.ref, earlier: b.ref, how: l.how }] : [];
  });
});

/** Usually one source is the cause of an answer of no use. Halve until it is alone, then let it go: it stays searchable. */
const read: <E>(turn: Turn<E>, pieces: Piece[]) => Effect.Effect<Reading[], Exclude<E, UnusableAnswer> | ModelFailed | DatabaseError | TakenOver, Database> = Effect.fn('organise.read')(function* <E>(turn: Turn<E>, pieces: Piece[]) {
  const context = yield* inBrain(turn.brainId, contextOf(pieces, turn.domains));
  const answer = yield* ask(turn, context, pieces).pipe(Effect.catchIf(isUnusable, () => Effect.succeed(null)));
  if (answer) return [{ context, pieces, answer }];
  const [first] = pieces;
  if (!first) return [];
  const half = Math.ceil(pieces.length / 2);
  const halves = pieces.length > 1 ? [pieces.slice(0, half), pieces.slice(half)] : halved(first)?.map((p) => [p]);
  if (halves) return (yield* Effect.forEach(halves, (some) => read(turn, some), { concurrency: 1 })).flat();
  turn.unusable.add(first.source.id);
  return [{ context, pieces, answer: { entities: [], claims: [], new_terms: [], written: [] } }];
});
const ask = Effect.fn('organise.ask')(function* <E>(turn: Turn<E>, context: Context, pieces: Piece[]) {
  const c = yield* turn.model.complete({ system: withWishes(pieces[0]!.source.extract), user: prompt(context, pieces), schema: SCHEMA });
  turn.done.calls++;
  yield* hold(turn);
  return yield* Effect.fromResult(Result.mapError(readAnswer(c.json), misshapen));
});

const contextOf = Effect.fn('organise.contextOf')(function* (pieces: Piece[], domains: string[]) {
  const sql = yield* InBrain;
  const brain = yield* sql.all<{ kind: string; name: string; about: string }>(`select kind, name, about from terms where brain_id = $1 and status = 'active' order by created_at, name`, [sql.brainId]);
  // A transaction has one client. Share the context across pieces of the same source.
  const context = new Map<SourceId, string>();
  for (const { source } of pieces) {
    if (!context.has(source.id)) context.set(source.id, yield* around(source));
  }
  const before = pieces.map(p => context.get(p.source.id)!);
  const text = pieces.map((p, i) => `${p.source.title}\n${p.source.people.join('\n')}\n${before[i]}\n${p.before}\n${p.text}`).join('\n');
  const near = yield* mentioned(text, pieces.flatMap((p) => p.source.people), ENTITIES_COMPARED);
  const { root, members } = yield* groups();
  const ids = near.flatMap((e) => members(e.id));
  const rows = yield* sql.all<OldClaim & { earlier: boolean; near: number }>(
    `select c.id, c.relation, c.text, c.trust, c.valid_from, e.at, e.earlier, l.things, l.near
       from (select claim_id as id from claim_entities where brain_id = $1 and entity_id = any($2::text[])
             union select e.claim_id from evidence e where e.brain_id = $1 and e.source_id = any(array(select id from sources where brain_id = $1 and key = any($3::text[])))) x
       cross join lateral (select * from claims c where c.brain_id = $1 and c.id = x.id and c.status = 'current' offset 0) c
       cross join lateral (select max(e.said_at) as at, max(s.at) as seen, bool_or(s.key = any($3::text[])) as earlier from evidence e join sources s on s.brain_id = e.brain_id and s.id = e.source_id where e.brain_id = $1 and e.claim_id = c.id) e
       cross join lateral (select array_agg(l.entity_id) as things, count(*) filter (where l.entity_id = any($2::text[]))::int as near from claim_entities l where l.brain_id = $1 and l.claim_id = c.id) l
      order by e.earlier desc, l.near desc, e.seen desc limit ${CLAIMS_COMPARED}`, [sql.brainId, ids, pieces.map((p) => p.source.key)]);
  // What the earlier version of a changed document said comes first: the new version keeps it or drops it.
  // Then what speaks of the same thing, however old: the claim a source makes out of date is often the oldest.
  const alike = likeness(text, rows.map((r) => r.text));
  const claims = rows.map((r, i) => ({ ...r, alike: alike[i]! })).sort((a, b) => Number(b.earlier) - Number(a.earlier) || b.alike - a.alike).slice(0, KNOWN_CLAIMS);
  // Of seventy Davids, the one meant is likely the one linked to what else the source speaks of.
  const linked = new Map<EntityId, number>();
  for (const c of claims) for (const e of c.things) linked.set(root(e), (linked.get(root(e)) ?? 0) + c.alike);
  const entities = near.map((e, i) => ({ e, i, linked: linked.get(e.id) ?? 0 })).sort((a, b) => b.linked - a.linked || a.i - b.i);
  const named = near.slice(0, KNOWN_ENTITIES / 2);
  const shown = [...named, ...entities.map((x) => x.e).filter((e) => !named.includes(e))].slice(0, KNOWN_ENTITIES);
  return { terms: brain, entities: shown, claims: claims.sort((a, b) => (a.at?.getTime() ?? 0) - (b.at?.getTime() ?? 0)), domains, before };
});

/** What came just before in the same conversation, and what a file was attached to. A reply says "yes, I will" and means what it answers. */
const around = Effect.fn('organise.around')(function* (source: SourceRow) {
  const sql = yield* InBrain;
  const say = (what: string, m: { title: string; author: string | null; at: Date; text: string }) => `${what}: "${m.title}"${m.author ? `, from ${m.author}` : ''}, ${day(m.at)}\n${clip(m.text, AROUND_CHARS)}`;
  const carrier = yield* sql.all<{ title: string; author: string | null; at: Date; text: string }>(
    'select s.title, s.author, s.at, s.text from attachments a join sources s on s.brain_id = a.brain_id and s.id = a.parent_id where a.brain_id = $1 and a.child_id = $2 and not s.to_screen order by s.at limit 1', [sql.brainId, source.id]);
  const earlier = source.thread ? (yield* sql.all<{ title: string; author: string | null; at: Date; text: string }>(
    `select title, author, at, text from sources where brain_id = $1 and thread = $2 and id <> $3 and at <= $4 and replaced_by is null and not to_screen order by at desc, id limit ${AROUND_MESSAGES}`, [sql.brainId, source.thread, source.id, source.at])).reverse() : [];
  return [...carrier.map((m) => say('This was attached to', m)), ...earlier.map((m) => say('Earlier in this conversation', m))].join('\n\n');
});

/** How much each text shares with what is being read, a word counting for more the fewer of them hold it. */
function likeness(read: string, texts: string[]): number[] {
  const asked = new Set(words(read));
  const shared = texts.map((t) => { const own = new Set(words(t)); return { size: own.size, words: [...own].filter((w) => asked.has(w)) }; });
  const holding = new Map<string, number>();
  for (const s of shared) for (const w of s.words) holding.set(w, (holding.get(w) ?? 0) + 1);
  return shared.map((s) => s.words.reduce((sum, w) => sum + Math.log(1 + texts.length / holding.get(w)!), 0) / Math.sqrt(s.size || 1));
}

/** The claims of a reading, with the names of what each is about and the day it speaks of. */
function about({ context, pieces, answer }: Reading): { ref: string; text: string; on: string; things: string[] }[] {
  const names = new Map(answer.entities.map((e) => {
    const known = context.entities[numbered('K', e.known)];
    return [e.ref, nameKeys([e.name, ...e.also, ...(known ? [known.name, ...known.names] : [])], e.type === 'person')] as const;
  }));
  const namesOf = (ref: string) => { const known = context.entities[numbered('K', ref)]; return names.get(ref) ?? nameKeys(known ? [known.name, ...known.names] : [ref], known?.type === 'person'); };
  return answer.claims.flatMap((c) => {
    const source = pieces[numbered('S', c.source)]?.source;
    return source ? [{ ref: c.ref, text: c.text, on: c.from ?? c.date ?? day(whenOf(source)), things: [c.subject, ...(c.object ? [c.object] : []), ...c.also_about].flatMap(namesOf) }] : [];
  });
}
