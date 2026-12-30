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
import { randomUUID } from 'node:crypto';
import { AccessError } from '@agent-access/client';
import { z } from 'zod';
import type { EntityId, SourceId } from '../types.js';
import type { BrainSql, Db } from './db.js';
import { groups, mentioned, nameKeys } from './entities.js';
import { COMPARE, prompt, withWishes } from './instructions.js';
import { schemaFor, UnusableAnswer, type Organiser } from './models.js';
import { policyFor } from './policy.js';
import { Answer, numbered, whenOf, type Context, type Held, type Link, type OldClaim, type Piece, type Reading, type SourceRow } from './reading.js';
import { save } from './record.js';
import { batches, BATCH_SOURCES, halved, split } from './stretches.js';
import { clip, day, oneLine, words } from './text.js';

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

const Links = z.object({ links: z.array(z.object({ new: z.string(), old: z.string(), how: z.enum(['replaces', 'same']) })) });
const LINKS_SCHEMA = schemaFor(Links);

/** One worker's hold on one brain. */
interface Turn { brainId: string; lease: string; domains: string[]; /** These had no usable answer in this run. */ unusable: Set<SourceId> }
export interface OrganiseResult { sources: number; claims: number; entities: number; calls: number; /** Claims of the model that did not pass: no such quote, or about nothing it had listed. */ dropped: number; /** Sources the model gave no usable answer for. */ unusable: number }

/** A model failed. The background leaves this brain alone for a while, longer each time, and says why. */
export const waitAfter = (db: Db, brainId: string, why: unknown): Promise<unknown> => db.admin.query(
  'update brains set failures = failures + 1, last_error = $2, retry_at = now() + make_interval(mins => least(1440, 2 ^ least(failures + 1, 11))::int) where id = $1', [brainId, (why as Error).message.slice(0, 500)]);

export class OrganiseWorker {
  constructor(private readonly db: Db, private readonly model: Organiser, private readonly atOnce: number = AT_ONCE) {}

  /** Work through everything a brain has pending. Returns null if another worker has it. */
  async run(brainId: string, signal?: AbortSignal): Promise<OrganiseResult | null> {
    const lease = randomUUID();
    const taken = await this.db.admin.query<{ domains: string[] }>(
      `update brains set lease = $2, lease_until = now() + make_interval(secs => $3) where id = $1 and (lease_until is null or lease_until < now()) returning domains`, [brainId, lease, LEASE_SECONDS]);
    if (!taken.rows[0]) return null;
    const turn: Turn = { brainId, lease, domains: taken.rows[0].domains, unusable: new Set() };
    const done: OrganiseResult = { sources: 0, claims: 0, entities: 0, calls: 0, dropped: 0, unusable: 0 };
    try {
      for (let sources = await this.next(brainId); sources.length; sources = await this.next(brainId)) {
        const groups = batches(sources).flatMap(split);
        const unread = new Set<SourceId>();
        for (let i = 0; i < groups.length; i += this.atOnce) {
          signal?.throwIfAborted();
          await this.round(turn, groups.slice(i, i + this.atOnce), unread, done);
        }
      }
      done.unusable = turn.unusable.size;
      await this.db.admin.query('update brains set lease_until = null, failures = 0, retry_at = null, last_error = null where id = $1 and lease = $2', [brainId, lease]);
    } catch (e) {
      // Whoever asked may not spend that much, or the server is stopping. That is no fault of the brain's, so it does not have to wait.
      if (e instanceof AccessError || signal?.aborted) await this.db.admin.query('update brains set lease_until = null where id = $1 and lease = $2', [brainId, lease]);
      // Wait longer after each failure, up to a day. The sources stay pending, and stay searchable.
      else {
        await this.db.admin.query('update brains set lease_until = null where id = $1 and lease = $2', [brainId, lease]);
        await waitAfter(this.db, brainId, e);
      }
      throw e;
    }
    return done;
  }

  /** The oldest pending sources first, so that later news replaces earlier news and not the reverse. */
  private async next(brainId: string): Promise<SourceRow[]> {
    return this.db.inBrain(brainId, async (sql) => {
      const { rows } = await sql.query<Omit<SourceRow, 'extract'>>(
      `select id, key, version, kind, title, author, people, sent_to, copied_to, at, dated_by, fed_at, text, trust, thread, read_to, fed_by from sources
        where brain_id = $1 and organised_at is null and replaced_by is null and not to_read and not to_screen order by at, id limit ${BATCH_SOURCES * this.atOnce}`, [sql.brainId]);
      const wanted = new Map<string | null, string>();
      for (const by of new Set(rows.map((r) => r.fed_by))) wanted.set(by, (await policyFor(sql, by)).extract);
      return rows.map((r) => ({ ...r, extract: wanted.get(r.fed_by)! }));
    });
  }

  /**
   * Read several groups at once, compare them, and save them in order. If a comparison is of no use, that group and
   * the ones after it are read again one by one, with everything saved before in view. A group that failed is not
   * saved: its sources stay pending. `unread` holds them, so that a long one never counts as read with a stretch missing.
   */
  private async round(turn: Turn, groups: Piece[][], unread: Set<SourceId>, done: OrganiseResult): Promise<void> {
    const skip = (pieces: Piece[]) => { for (const p of pieces) unread.add(p.source.id); };
    const read = await Promise.allSettled(groups.map((pieces) => this.read(turn, pieces, done)));
    read.forEach((r, i) => { if (r.status === 'rejected') skip(groups[i]!); });
    const readings = read.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
    const compared = await Promise.allSettled(readings.map((r, i) => this.compare(readings.slice(0, i), r, done)));

    const held = new Map<string, Held>();
    let oneByOne = false;
    for (const [i, first] of readings.entries()) {
      const links = compared[i]!;
      const unusable = links.status === 'rejected' && links.reason instanceof UnusableAnswer;
      if ((links.status === 'rejected' && !unusable) || first.pieces.some((p) => unread.has(p.source.id))) { skip(first.pieces); continue; }
      oneByOne ||= unusable;
      for (const r of oneByOne ? await this.read(turn, first.pieces, done) : [first]) {
        await this.hold(turn);
        const saved = await this.db.inBrain(turn.brainId, (sql) => save(sql, r, oneByOne || links.status === 'rejected' ? [] : links.value, held, turn.unusable));
        for (const [ref, claim] of saved.claims) held.set(`${i}.${ref}`, claim);
        done.sources += r.pieces.filter((p) => p.last).length;
        done.claims += saved.added;
        done.entities += saved.entities;
        done.dropped += saved.dropped;
      }
    }
    const failed = [...read, ...compared].find((r) => r.status === 'rejected' && !(r.reason instanceof UnusableAnswer));
    if (failed?.status === 'rejected') throw failed.reason;
  }

  private async hold({ brainId, lease }: Turn): Promise<void> {
    const held = await this.db.admin.query(`update brains set lease_until = now() + make_interval(secs => $3) where id = $1 and lease = $2 and lease_until > now() returning id`, [brainId, lease, LEASE_SECONDS]);
    if (!held.count) throw new Error('Took too long, and another worker took over.');
  }

  /** What a reading replaces or repeats in the earlier ones of its round. Only claims about the same thing are compared. */
  private async compare(earlier: Reading[], later: Reading, done: OrganiseResult): Promise<Link[]> {
    const ours = about(later);
    const theirs = earlier.flatMap((r, i) => about(r).map((c) => ({ ...c, ref: `${i}.${c.ref}` })));
    const meet = (a: { things: string[] }, all: { things: string[] }[]) => all.some((b) => b.things.some((t) => a.things.includes(t)));
    const newer = ours.filter((c) => meet(c, theirs));
    const near = theirs.filter((c) => meet(c, ours));
    if (!near.length) return [];
    const alike = likeness(newer.map((c) => c.text).join('\n'), near.map((c) => c.text));
    const older = near.map((c, i) => ({ ...c, alike: alike[i]! })).sort((a, b) => b.alike - a.alike).slice(0, KNOWN_CLAIMS);
    const lines = (kind: string, all: typeof near) => all.map((c, i) => `${kind}${i + 1}. [${c.on}] ${oneLine(c.text)}`);
    const c = await this.model.complete({ system: COMPARE, user: ['# Older claims', ...lines('O', older), '', '# Newer claims', ...lines('C', newer)].join('\n'), schema: LINKS_SCHEMA });
    done.calls++;
    const parsed = Links.safeParse(c.json);
    if (!parsed.success) throw new UnusableAnswer('The answer did not have the agreed shape.');
    return parsed.data.links.flatMap((l) => {
      const [a, b] = [newer[numbered('C', l.new)], older[numbered('O', l.old)]];
      return a && b && meet(a, [b]) ? [{ claim: a.ref, earlier: b.ref, how: l.how }] : [];
    });
  }

  private async read(turn: Turn, pieces: Piece[], done: OrganiseResult): Promise<Reading[]> {
    const context = await this.db.inBrain(turn.brainId, (sql) => this.context(sql, pieces, turn.domains));
    let answer: Answer;
    try {
      const c = await this.model.complete({ system: withWishes(pieces[0]!.source.extract), user: prompt(context, pieces), schema: SCHEMA });
      done.calls++;
      await this.hold(turn);
      const parsed = Answer.safeParse(c.json);
      if (!parsed.success) throw new UnusableAnswer('The answer did not have the agreed shape.');
      answer = parsed.data;
    } catch (e) {
      if (!(e instanceof UnusableAnswer)) throw e;
      // Usually one source is the cause. Halve until it is alone, then let it go: it stays searchable.
      if (pieces.length > 1) {
        const half = Math.ceil(pieces.length / 2);
        return [...await this.read(turn, pieces.slice(0, half), done), ...await this.read(turn, pieces.slice(half), done)];
      }
      const halves = halved(pieces[0]!);
      if (halves) return [...await this.read(turn, [halves[0]], done), ...await this.read(turn, [halves[1]], done)];
      turn.unusable.add(pieces[0]!.source.id);
      answer = { entities: [], claims: [], new_terms: [], written: [] };
    }
    return [{ context, pieces, answer }];
  }

  private async context(sql: BrainSql, pieces: Piece[], domains: string[]): Promise<Context> {
    const brain = (await sql.query<{ kind: string; name: string; about: string }>(`select kind, name, about from terms where brain_id = $1 and status = 'active' order by created_at, name`, [sql.brainId])).rows;
    // A transaction has one client. Share the context across pieces of the same source.
    const context = new Map<SourceId, string>();
    for (const { source } of pieces) {
      if (!context.has(source.id)) context.set(source.id, await this.around(sql, source));
    }
    const before = pieces.map(p => context.get(p.source.id)!);
    const text = pieces.map((p, i) => `${p.source.title}\n${p.source.people.join('\n')}\n${before[i]}\n${p.before}\n${p.text}`).join('\n');
    const near = await mentioned(sql, text, pieces.flatMap((p) => p.source.people), ENTITIES_COMPARED);
    const { root, members } = await groups(sql);
    const ids = near.flatMap((e) => members(e.id));
    const { rows } = await sql.query<OldClaim & { earlier: boolean; near: number }>(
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
  }

  /** What came just before in the same conversation, and what a file was attached to. A reply says "yes, I will" and means what it answers. */
  private async around(sql: BrainSql, source: SourceRow): Promise<string> {
    const say = (what: string, m: { title: string; author: string | null; at: Date; text: string }) => `${what}: "${m.title}"${m.author ? `, from ${m.author}` : ''}, ${day(m.at)}\n${clip(m.text, AROUND_CHARS)}`;
    const carrier = (await sql.query<{ title: string; author: string | null; at: Date; text: string }>(
      'select s.title, s.author, s.at, s.text from attachments a join sources s on s.brain_id = a.brain_id and s.id = a.parent_id where a.brain_id = $1 and a.child_id = $2 and not s.to_screen order by s.at limit 1', [sql.brainId, source.id])).rows;
    const earlier = source.thread ? (await sql.query<{ title: string; author: string | null; at: Date; text: string }>(
      `select title, author, at, text from sources where brain_id = $1 and thread = $2 and id <> $3 and at <= $4 and replaced_by is null and not to_screen order by at desc, id limit ${AROUND_MESSAGES}`, [sql.brainId, source.thread, source.id, source.at])).rows.reverse() : [];
    return [...carrier.map((m) => say('This was attached to', m)), ...earlier.map((m) => say('Earlier in this conversation', m))].join('\n\n');
  }
}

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
