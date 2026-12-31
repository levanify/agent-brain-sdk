/** Saves what the organiser found. The model proposes and this decides: which claims count, what they are about and what they replace. */
import type { DatabaseError } from '@agent-kit/database/effect';
import { Effect } from 'effect';
import { InBrain } from './db.js';
import { TRUST, type ClaimId, type EntityId, type SourceId } from '../types.js';
import { addClaim, contradict, dropUnsupported, expire, retireUnrepeated, supportClaim } from './claims.js';
import { dayShown, momentOf, saysDay, soFar } from '../rules/dates.js';
import { alsoAt, groups, resolve } from './entities.js';
import { addressOf, mailOf, nameKey } from '../rules/names.js';
import { redate } from './feed.js';
import { partsOf, saidIn, type Part } from '../rules/mail.js';
import { numbered, whenOf, type Answer, type Context, type Held, type Link, type Piece, type Reading, type SourceRow } from '../rules/reading.js';
import { day, hasItsNumbers, oneLine, quotes } from '../rules/text.js';

const MAX_CLAIM_CHARS = 400;
const MOST_THINGS = 40;

const date = (s: string | null): Date | null => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) ? momentOf(s) : null);

/** Everything learned from these pieces is saved with "this was read", or not at all. */
export const save = Effect.fn('record.save')(function* ({ context, pieces, answer }: Reading, links: Link[], round: Map<string, Held>, unusable: ReadonlySet<SourceId> = new Set()) {
  const sql = yield* InBrain;
  const ids = pieces.map((p) => p.source.id);
  // If someone erased or replaced a source while the model was reading, its answer may repeat it. Drop the answer; the rest is read again.
  const still = yield* sql.all<Pick<SourceRow, 'id' | 'at' | 'dated_by'>>('select id, at, dated_by from sources where brain_id = $1 and id = any($2::text[]) and organised_at is null and replaced_by is null and not to_read for update', [sql.brainId, ids]);
  if (still.length !== ids.length) return { claims: new Map<string, Held>(), added: 0, entities: 0, dropped: 0 };

  const before = yield* sql.run('select 1 from entities where brain_id = $1', [sql.brainId]);
  const sourceOf = (ref: string) => pieces[numbered('S', ref)];
  const oldOf = (ref: string | null): Held | undefined => { const c = context.claims[numbered('O', ref)]; return c && { ...c, from: c.valid_from ?? c.at }; };
  // An earlier stretch of a long one, saved a moment ago, may have shown when it was written.
  for (const p of pieces) Object.assign(p.source, still.find((r) => r.id === p.source.id));
  for (const w of answer.written) {
    const p = sourceOf(w.source);
    const at = p && dayShown(w, `${p.source.title}\n${p.text}`, p.source);
    if (!at) continue;
    yield* redate(p.source.id, at);
    Object.assign(p.source, { at, dated_by: 'text' });
  }
  /** The day an entry of a log or of minutes says it is from, if it really says so, and else that of the whole. */
  const saidAt = (c: Answer['claims'][number], { source, text }: Piece): Date | null => {
    const [own, whole] = [date(c.date), whenOf(source)];
    if (!own || day(own) === day(whole)) return whole;
    const all = `${source.title}\n${text}`;
    const year = own.getUTCFullYear();
    return soFar(own, whole ?? source.fed_at) && saysDay(all, own, whole?.getUTCFullYear() === year || all.includes(String(year)) ? year : undefined) ? own : whole;
  };
  const linked = (ref: string, how: Link['how']) => links.filter((l) => l.claim === ref && l.how === how).flatMap((l) => round.get(l.earlier) ?? []);

  // Only claims whose quote is really there count, and that did no sums of their own, and only entities those claims speak of.
  const claims = answer.claims.filter((c) => {
    const p = sourceOf(c.source);
    return p && c.text.trim() && c.text.length <= MAX_CLAIM_CHARS && quotes(p.text, c.quote, 3)
      && hasItsNumbers(c.text, [p.source.title, p.source.text, p.before, p.source.at.toISOString(), ...context.claims.map((o) => o.text)].join('\n'));
  });
  const parts = new Map(pieces.map((p) => [p.source.id, partsOf(p.source, context.domains)]));
  const saidOf = (c: Answer['claims'][number]): Part => saidIn(parts.get(sourceOf(c.source)!.source.id)!, c.quote);
  const entityOf = resolver(context, pieces, parts, answer, (ref) => claims.filter((c) => [c.subject, c.object, ...c.also_about].includes(ref)).map(saidOf));

  const types = new Set(context.terms.filter((t) => t.kind === 'relation').map((t) => t.name));
  const saved = new Map<string, Held>();
  let added = 0;
  const { root } = yield* groups();
  // The same sentence about the same thing is the same claim, whether or not the model noticed.
  const texts = context.claims.map((o) => ({ key: nameKey(o.text), claim: { ...o, from: o.valid_from ?? o.at } as Held }));
  const repeated = (text: string, things: EntityId[]) => texts.find((t) => t.key === nameKey(text) && t.claim.things.some((e) => things.includes(root(e))))?.claim;
  for (const c of claims) {
    const piece = sourceOf(c.source)!;
    const { source } = piece;
    const refs = [c.subject, c.object, ...c.also_about.slice(0, MOST_THINGS)];
    const found: (EntityId | null)[] = [];
    for (const ref of refs) found.push(ref ? (yield* entityOf(ref, source)) : null);
    // What the model calls the subject may be missing from its own list. A claim that is about something else as well still has a page to stand on.
    const things = [...new Set(found.flatMap((e) => (e ? [root(e)] : [])))];
    const [subject] = things;
    if (!subject) continue;
    const object = found[0] && found[1] && found[1] !== subject ? found[1] : null;
    const quote = oneLine(c.quote, 400);
    const said = saidOf(c);
    const when = said.own ? saidAt(c, piece) : said.at;
    // "From today" begins when it was said, not at midnight, or this morning's news would beat what this afternoon's says.
    const starts = date(c.from);
    const from = starts && when && day(starts) === day(when) ? when : starts ?? (said.own ? null : said.at);
    const own = saved.get(c.same_as ?? '');
    const old = oldOf(c.same_as) ?? own ?? linked(c.ref, 'same')[0] ?? repeated(c.text, things);
    if (old) {
      yield* supportClaim(old.id, { source: source.id, quote, trust: said.trust, said: when });
      saved.set(c.ref, old);
      continue;
    }
    const id = yield* addClaim({ subject, relation: types.has(c.relation) ? c.relation : 'related_to', object, also: things.filter((e) => e !== subject && e !== object), text: oneLine(c.text), from, until: date(c.until), trust: said.trust, source: source.id, quote, said: when });
    const made = { id, things, trust: said.trust, from: from ?? when };
    saved.set(c.ref, made);
    texts.push({ key: nameKey(c.text), claim: made });
    added++;

    for (const target of [...c.replaces.map((ref) => oldOf(ref) ?? saved.get(ref)), ...linked(c.ref, 'replaces')]) {
      if (!target || target.id === id) continue;
      const theirs = target.things.map(root);
      if (!things.some((e) => theirs.includes(root(e))) || (yield* onTwoSides(id, target.id))) continue;
      yield* contradict(made, target);
    }
  }

  for (const p of pieces.filter((x) => !x.last)) yield* sql.run('update sources set read_to = $3 where brain_id = $1 and id = $2', [sql.brainId, p.source.id, p.to]);
  for (const p of pieces.filter((x) => x.last)) {
    yield* sql.run('update sources set organised_at = now() where brain_id = $1 and id = $2', [sql.brainId, p.source.id]);
    // No answer says nothing of what the new version left out.
    if (p.source.version > 1 && !unusable.has(p.source.id)) yield* retireUnrepeated(p.source);
  }
  yield* noteTerms(context, answer);
  yield* expire();
  yield* dropUnsupported();
  return { claims: saved, added, dropped: answer.claims.length - saved.size, entities: (yield* sql.run('select 1 from entities where brain_id = $1', [sql.brainId])) - before };
});

/**
 * Are these about two people of two companies? Then the one cannot have taken over the job of the other: whoever buys
 * for a customer and whoever looks after that customer here both deal with it.
 */
const onTwoSides = Effect.fn('record.onTwoSides')(function* (a: ClaimId, b: ClaimId) {
  const sql = yield* InBrain;
  const rows = yield* sql.all<{ who: EntityId; at: string[] }>(
    `select e.id as who, array_agg(distinct split_part(n.key, '@', 3)) as at from claims c
       join entities e on e.brain_id = c.brain_id and e.id = c.subject and e.type = 'person'
       join names n on n.brain_id = e.brain_id and n.entity_id = e.id and n.key like '@%'
      where c.brain_id = $1 and c.id in ($2, $3) group by e.id`, [sql.brainId, a, b]);
  return rows.length === 2 && !rows[0]!.at.some((d) => rows[1]!.at.includes(d));
});

const only = <T>(all: T[]): T | undefined => (all.length === 1 ? all[0] : undefined);

/** Refs in the answer to entities in the brain, made only when a claim that survived needs them. */
const resolver = (context: Context, pieces: Piece[], parts: Map<SourceId, Part[]>, answer: Answer, saidAbout: (ref: string) => Part[]) => {
  const types = new Set(context.terms.filter((t) => t.kind === 'entity').map((t) => t.name));
  const byRef = new Map(answer.entities.map((e) => [e.ref, e]));
  const made = new Map<string, EntityId | null>();
  // An address is taken only if it really appears: in the headers, or in the words.
  const real = (mail: string | null) => (mail && pieces.some((p) => p.source.people.some((x) => mailOf(x) === mail.toLowerCase()) || p.text.toLowerCase().includes(mail.toLowerCase())) ? mail.toLowerCase() : null);
  const byName = (name: string) => only(answer.entities.filter((e) => nameKey(name) && nameKey(e.name) === nameKey(name)));
  /** In one answer a company cannot be called what the answer calls another. */
  const ofAnother = (e: Answer['entities'][number], name: string) => e.type !== 'person' && answer.entities.some((o) => o !== e && o.type === e.type && nameKey(o.name) === nameKey(name) && nameKey(e.name) !== nameKey(name));
  const shownAs = (ref: string): Answer['entities'][number] | undefined => {
    const k = context.entities[numbered('K', ref)] ?? only(context.entities.filter((x) => [x.name, ...x.names].some((n) => nameKey(n) === nameKey(ref))));
    return k && { ref, known: `K${context.entities.indexOf(k) + 1}`, type: k.type, name: k.name, also: [], email: null, renamed: false, not: [] };
  };
  /** Everyone the headers of this one name, also those of mails it quotes. */
  const inHeaders = (s: SourceRow) => [...s.people, ...parts.get(s.id)!.flatMap((p) => p.author ?? [])];
  /**
   * The headers say who is who, mail by mail. The organiser may take two who write under one name for one person, and
   * one of them may only pretend. Where a mail does not say which, it is the one the most trusted mails were from.
   */
  const addressIn = (names: string[], said: string | null, source: SourceRow): string | null => {
    const here = addressOf(names, inHeaders(source), said);
    if (here) return here;
    const elsewhere = pieces.map((p) => ({ mail: addressOf(names, inHeaders(p.source), said), trust: p.source.trust })).filter((x) => x.mail);
    const best = Math.max(...elsewhere.map((x) => x.trust));
    const likely = [...new Set(elsewhere.filter((x) => x.trust === best).map((x) => x.mail!))];
    return !likely.length || (said && likely.includes(said)) ? said : only(likely) ?? null;
  };
  const entityOf: (ref: string, source: SourceRow) => Effect.Effect<EntityId | null, DatabaseError, InBrain> = Effect.fnUntraced(function* (ref: string, source: SourceRow) {
    if (made.has(ref)) return made.get(ref)!;
    // Not in its own list, but perhaps named by the number or the exact name of one it was shown.
    const e = byRef.get(ref) ?? byName(ref) ?? shownAs(ref);
    if (e && e.ref !== ref) return yield* entityOf(e.ref, source);
    if (!e) { made.set(ref, null); return null; }
    const type = types.has(e.type) ? e.type : 'topic';
    // "David (surname not given)" is called David.
    const tidy = (n: string) => oneLine(type === 'person' ? n.replace(/\s*[([][^)\]]*[)\]]\s*$/, '') : n, 200);
    if (!nameKey(tidy(e.name))) { made.set(ref, null); return null; }
    const names = [e.name, ...e.also].map(tidy).filter(Boolean);
    const mail = type === 'person' ? addressIn(names, real(e.email), source) : real(e.email);
    // One entry of the organiser's list can turn out to be several people, one for each address.
    const who = `${ref} ${mail ?? ''}`;
    if (made.has(who)) return made.get(who)!;
    const known = context.entities[numbered('K', e.known)] ?? null;
    const from = saidAbout(ref);
    const id = yield* resolve({
      type, name: tidy(e.name), also: e.also.map(tidy).filter((n) => n && !ofAnother(e, n)), mail, known, renamed: e.renamed,
      not: e.not.flatMap((k) => context.entities[numbered('K', k)]?.id ?? []).filter((k) => k !== known?.id), shown: context.entities.filter((k) => k.id !== known?.id),
    }, source.id,
      // A colleague may rename anything. Someone outside may only rename what they belong to.
      Effect.fnUntraced(function* (entity) {
        if (from.some(s => s.trust > TRUST.external)) return true;
        for (const s of from) if (yield* belongs(s.author, entity)) return true;
        return false;
      }));
    made.set(who, id);
    if (type === 'person' && mail && source.trust > TRUST.external && source.author && mailOf(source.author) === mail) yield* alsoAt(id, names[0]!, mail, parts.get(source.id)!.find((p) => p.own)!.text, source.id);
    return id;
  });
  return entityOf;
};

const belongs = Effect.fn('record.belongs')(function* (author: string | null, entity: EntityId) {
  const sql = yield* InBrain;
  const mail = author && mailOf(author);
  if (!mail) return false;
  const { members } = yield* groups();
  return (yield* sql.run(
    `select 1 from claims c join names n on n.brain_id = c.brain_id and n.entity_id = c.subject
      where c.brain_id = $1 and n.key = $2 and c.object = any($3::text[]) and c.relation in ('works_at', 'has_role', 'owns') and c.status = 'current' limit 1`, [sql.brainId, `@${mail}`, members(entity)])) > 0;
});

const noteTerms = Effect.fn('record.noteTerms')(function* (context: Context, answer: Answer) {
  const sql = yield* InBrain;
  const known = new Set(context.terms.map((t) => `${t.kind}:${t.name}`));
  for (const t of answer.new_terms.slice(0, 5)) {
    const name = nameKey(t.name).replaceAll(' ', '_').slice(0, 40);
    if (!/^[a-z][a-z0-9_]*$/.test(name) || known.has(`${t.of}:${name}`)) continue;
    yield* sql.run(
      `insert into terms (brain_id, kind, name, about, status, origin, wanted) values ($1, $2, $3, $4, 'proposed', 'brain', 1)
       on conflict (brain_id, kind, name) do update set wanted = terms.wanted + 1`, [sql.brainId, t.of, name, oneLine(t.about, 300)]);
  }
});
