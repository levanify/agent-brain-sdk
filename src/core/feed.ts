/** Taking things in and letting go of them. No model is involved: what is fed can be found at once. */
import { Effect } from 'effect';
import { Conflict, Invalid, NotFound, readAs } from '../errors.js';
import { FeedInput, TRUST, type ClaimId, type DatedBy, type FeedResult, type SkillId, type SourceId, type Trust } from '../types.js';
import { newId } from './random.js';
import { dropUnsupported, retrust, reword } from './claims.js';
import { dateAtTop, isSure, written } from '../rules/dates.js';
import { InBrain } from './db.js';
import { forgetNames } from './entities.js';
import { mailOf, nameKey } from '../rules/names.js';
import { labelsOf, unlabel } from './labels.js';
import { withoutRepeats, type Kept } from '../rules/mail.js';
import { now } from './now.js';
import { noteLeftOut } from './policy.js';
import { trustOf } from '../rules/trust.js';
import { clean, oneLine, passages, sha, toVector, wordNumber, wordPrefix } from '../rules/text.js';

/** A message id is the same in everyone's mailbox, so two people feeding one email feed it once. Agents write it with or without its angle brackets. */
export const mailKey = (messageId: string): string => `mail:${messageId.trim().replace(/^<|>$/g, '')}`;
/** The keys of mails and invitations that came from outside with the id of one of the team. */
const BESIDE = '^(event|mail):.*#[0-9a-f]{12}$';
/** Stands among what was erased for "one of those with this id". It is no key of anything. */
const besideOf = (key: string): string => `${key}#`;
export const sameKey = (key: string): string => key.trim().replace(/^mail:(.+)$/i, (_, id: string) => mailKey(id));

/** What the caller already did or decided about a file or a text, that its content cannot say. */
export interface Intake {
  memberId: string | null; domains: string[];
  /** The file it was read from. With an id, the original is in the file store under it. */
  file?: { id: SourceId | null; name: string; type: string; size: number; hash: string } | undefined;
  /** Where the date comes from, if a file was asked for it. */
  datedBy?: DatedBy | undefined;
  /** Why no text could be taken from the file. */
  unread?: string | undefined;
  /** A document parser will read it better. Until then it is found by what there is, and not organised. */
  toRead?: boolean | undefined;
  /** Someone's instructions have to be applied first. Until then nobody finds it. */
  toScreen?: boolean | undefined;
  /** It was taken out of the very mail it is attached to, not only sent with its key. */
  exact?: boolean | undefined;
}

const REPLY = /^\s*(?:(?:re|aw|antw|sv|vs|r|rép|ré|回复|答复|回覆|答覆)\s*(?:\[\d+\])?\s*[:：]\s*)+/i;
/** The conversation a reply belongs to when it does not say: the last mail of that subject between two who are in this one too. */
const answered = Effect.fn('feed.answered')(function* (title: string, people: string[], at: Date) {
  const sql = yield* InBrain;
  const subject = title.replace(REPLY, '').trim();
  if (!subject || subject === title.trim()) return null;
  const rows = yield* sql.all<{ title: string; people: string[]; thread: string }>(
    `select title, people, thread from sources where brain_id = $1 and kind = 'email' and thread is not null and replaced_by is null and at <= $2 and at > $2::timestamptz - interval '90 days' and title ilike $3 order by at desc limit 50`,
    [sql.brainId, at, `%${subject.replace(/[\\%_]/g, '\\$&')}`]);
  const who = (p: string) => mailOf(p) ?? nameKey(p);
  const here = new Set(people.map(who));
  return rows.find((r) => r.title.replace(REPLY, '').trim().toLowerCase() === subject.toLowerCase() && new Set(r.people.map(who).filter((p) => here.has(p))).size > 1)?.thread ?? null;
});

function datedBy(at: Date | undefined, by: DatedBy | undefined, kind: string, shown: Date | null, carrier: { at: Date; dated_by: DatedBy } | undefined, now: Date): { at: Date; by: DatedBy } {
  if (at) return { at, by: by ?? 'given' };
  if (shown) return { at: shown, by: 'text' };
  if (carrier && carrier.dated_by !== 'added') return { at: carrier.at, by: 'mail' };
  return { at: now, by: kind === 'note' ? 'given' : 'added' };
}
/** The text shows when it was written, better than what was known. What was read from it already is of that day too. */
export const redate = Effect.fn('feed.redate')(function* (id: SourceId, at: Date) {
  const sql = yield* InBrain;
  yield* sql.run(`update evidence e set said_at = $3 from sources s where e.brain_id = $1 and e.source_id = $2 and s.brain_id = $1 and s.id = $2 and e.said_at is not distinct from (${written('s')})`, [sql.brainId, id, at]);
  yield* sql.run(`update sources set at = $3, dated_by = 'text' where brain_id = $1 and id = $2`, [sql.brainId, id, at]);
});

interface Carrier { id: SourceId; author: string | null; people: string[]; sent_to: string[]; copied_to: string[]; at: Date; dated_by: DatedBy; trust: Trust; to_screen: boolean }
/**
 * What a file came with. An outsider's mail with the id of the team's is kept beside it, or was replaced by it, and a
 * file that only names that id may be from either: then it is of the least trusted one. `exact`: it was taken out of this very mail.
 */
export const carrierOf = Effect.fn('feed.carrierOf')(function* (attachedTo: string, exact: boolean, domains: string[]) {
  const sql = yield* InBrain;
  const key = sameKey(attachedTo);
  const either = `brain_id = $1 and (key = $2 or (key ~ '${BESIDE}' and left(key, -13) = $2))`;
  const [found] = yield* sql.all<Carrier>(
    `select p.id, s.author, s.people, s.sent_to, s.copied_to, s.at, s.dated_by, s.trust, p.to_screen from (select * from sources where ${exact ? 'brain_id = $1 and key = $2 and replaced_by is null' : either} order by trust, replaced_by is not null, fed_at desc limit 1) s
       join sources p on p.brain_id = $1 and p.key = s.key and p.replaced_by is null`, [sql.brainId, key]);
  if (!found) return yield* new NotFound({ message: `Nothing with the key "${oneLine(attachedTo, 80)}" is here to attach this to. Feed that first.` });
  if (exact) return found;
  const left = yield* sql.all<{ author: string | null }>(`select author from left_out where ${either} and not allowed`, [sql.brainId, key]);
  const removed = found.trust > TRUST.external && (yield* isErased(besideOf(key)));
  if (removed || left.some((l) => trustOf({ kind: 'email', author: l.author ?? undefined, external: false }, domains) < found.trust)) return yield* new Conflict({ message: `Another mail with the key "${oneLine(attachedTo, 80)}" was ${removed ? 'removed' : 'left out'}, and this file may be from that one. Feed the mail whole, as a file.` });
  return found;
});

const done = (result: FeedResult): FeedResult => result;

const isErased = Effect.fn('feed.isErased')(function* (key: string) { const sql = yield* InBrain; return (yield* sql.run('select 1 from tombstones where brain_id = $1 and key_hash = $2', [sql.brainId, sha(key)])) > 0; });

export const feed = Effect.fn('feed.feed')(function* (ctx: Intake, raw: FeedInput) {
  const sql = yield* InBrain;
  const given = yield* Effect.fromResult(readAs(FeedInput)({ ...raw, text: raw.text || (ctx.unread ? '-' : raw.text) }));
  const input = { ...given, key: sameKey(given.key) };
  let text = ctx.unread && !raw.text.trim() ? '' : clean(input.text, Infinity);
  if (!text && !ctx.unread && !ctx.file) return yield* new Invalid({ message: 'Nothing was left after cleaning the text.' });
  const unread = text ? null : ctx.unread ?? 'It holds no text.';
  const { brainId } = sql;
  // One feed at a time per key, so two people feeding the same email at once feed it once.
  yield* sql.run('select pg_advisory_xact_lock(hashtextextended($1, 0))', [`${brainId}:${input.key}`]);
  if (yield* isErased(input.key)) return done({ id: null, status: 'erased' });

  const carrier = input.attachedTo ? (yield* carrierOf(input.attachedTo, ctx.exact ?? false, ctx.domains)) : undefined;
  const attach = (child: SourceId, brought: boolean) => (carrier && carrier.id !== child ? sql.run(
    'insert into attachments (brain_id, parent_id, child_id, name, brought) values ($1, $2, $3, $4, $5) on conflict do nothing', [sql.brainId, carrier.id, child, ctx.file?.name ?? input.title, brought]) : Effect.void);

  const line = (s: string) => oneLine(clean(s, 300));
  const title = line(input.title) || 'Untitled';
  const author = input.author ? line(input.author) : carrier?.author ?? null;
  const [to, cc] = [input.to.map(line), input.cc.map(line)];
  const metadata = JSON.stringify(input.metadata ?? {});
  // A forwarded estimate can come from outside even when the envelope came from the team.
  const external = input.external || input.kind === 'web';
  const hash = text ? sha(text) : `file:${ctx.file?.hash ?? sha(input.key)}`;
  // The same file from two places of one person is one source, and so is one that several mails bring. Of two people
  // each has their own, or one would lose it when the other changes theirs. Two emails never are: "Approved." may come from two people.
  const same = yield* sql.one<{ id: SourceId; key: string; to_screen: boolean }>(
    `select id, key, to_screen from sources where brain_id = $1 and replaced_by is null
        and (not $7 or trust = ${TRUST.external}) and metadata = $6::jsonb
        and (key = $3 or (kind <> 'email' and not $8 and $6::jsonb = '{}' and (fed_by is not distinct from $13 or ($14 and key like 'attachment:%')) and not exists (
          select 1 from sources other where other.brain_id = $1 and other.key = $3 and other.replaced_by is null
        )))
        and (not $8 or (kind = 'email' and title = $4
          and ($9::text is null or author = $9) and ($10::text[] is null or sent_to = $10)
          and ($11::text[] is null or copied_to = $11) and ($12::timestamptz is null or at = $12)))
        and ((text_hash = $2 and (key = $3 or (title = $4 and not (key like 'mail:%' and $3 like 'mail:%'))))
          or ($5::text is not null and file_hash = $5 and not (key like 'mail:%' and $3 like 'mail:%')))
      order by (key = $3) desc limit 1`,
    [sql.brainId, hash, input.key, title, ctx.file?.hash ?? null, metadata, external, input.kind === 'email',
      input.author ? author : null, raw.to ? to : null, raw.cc ? cc : null, input.at ?? null, ctx.memberId, Boolean(carrier)]);
  if (same) {
    // Only here because of the mails that bring it: then this one is another that does.
    yield* attach(same.id, (yield* sql.run('select 1 from attachments where brain_id = $1 and child_id = $2 and brought limit 1', [sql.brainId, same.id])) > 0);
    // Fed for its own sake as well: it no longer goes when the mail that brought it goes.
    if (!carrier) yield* sql.run('update attachments set brought = false where brain_id = $1 and child_id = $2', [sql.brainId, same.id]);
    // Something let in by hand or by another route no longer waits for a filter that only holds for the mail it also came with.
    if (same.to_screen && !ctx.toScreen && !carrier?.to_screen) yield* admit(same.id);
    return done({ id: same.id, status: 'unchanged', key: same.key });
  }

  const current = Effect.fnUntraced(function* (key: string) { const sql = yield* InBrain; return (yield* sql.one<{ id: SourceId; version: number; at: Date; trust: Trust; text_hash: string; to_screen: boolean; fed_by: string | null }>(
    'select id, version, at, trust, text_hash, to_screen, fed_by from sources where brain_id = $1 and key = $2 and replaced_by is null', [sql.brainId, key])); });
  let old = yield* current(input.key);
  const id = ctx.file?.id ?? (yield* newId('source'));
  // What someone notes down is of today. Anything else may be years old, so without a date it has none.
  const today = yield* now;
  const day = datedBy(input.at, ctx.datedBy, input.kind, input.at || !text ? null : dateAtTop(text, today), carrier, today);
  const { at } = day;
  const people = [...new Set([...(author ? [author] : []), ...to, ...cc, ...input.people.map(line)])];
  // A file is no better known than the mail it came with, whoever its own properties name.
  const own = trustOf({ ...input, author: author ?? undefined }, ctx.domains);
  const trust = carrier ? Math.min(carrier.trust, external || input.kind === 'email' ? own : carrier.trust) as Trust : own;
  const toScreen = Boolean(ctx.toScreen || carrier?.to_screen);
  let { key } = input;
  // Whoever writes a mail or an invitation chooses its id. An outsider who knows that of the team's cannot replace it.
  if (old && trust < old.trust && /^(?:event|mail):/.test(key)) {
    key = `${key}#${hash.slice(0, 12)}`;
    old = yield* current(key);
    if (old) { yield* attach(old.id, true); return done({ id: old.id, status: 'unchanged', key }); }
    if (yield* isErased(key)) return done({ id: null, status: 'erased' });
  }
  // An invitation that came late says what was planned before.
  if (old && key.startsWith('event:') && at < old.at) { yield* attach(old.id, true); return done({ id: old.id, status: 'unchanged', key }); }
  // A filter still has to look at this copy, and what it says must not take away what is here.
  if (old && toScreen && (!old.to_screen || old.fed_by !== ctx.memberId)) {
    const reason = 'It is here already, and a filter would first have to look at this copy.';
    yield* noteLeftOut({ key, title, author, at: input.at ? at : null, member: ctx.memberId, reason });
    return done({ status: 'left_out', id: null, reason });
  }
  let thread: string | null = null;
  if (input.kind === 'email' && input.key.startsWith('mail:')) {
    const refs = input.thread.map(mailKey);
    // Mail programs cut long lists of references, so whichever earlier mail is here says where the conversation began.
    thread = (yield* sql.one<{ thread: string }>('select thread from sources where brain_id = $1 and key = any($2::text[]) and thread is not null and replaced_by is null order by at limit 1', [sql.brainId, refs]))?.thread ?? refs[0] ?? (yield* answered(title, people, at)) ?? key;
    // Only where the original is kept: what is taken out of the text must still be there for whoever needs it.
    if (ctx.file?.id && text) text = withoutRepeats({ kind: input.kind, text, author, people, trust, at }, yield* sql.all<Kept>(
      'select id, author, at, text from sources where brain_id = $1 and thread = $2 and key <> $3 and replaced_by is null and not to_screen order by at desc limit 200', [sql.brainId, thread, input.key]), ctx.domains);
  }
  yield* sql.run(
    `insert into sources (brain_id, id, key, version, kind, title, author, people, at, url, text, text_hash, trust, why, fed_by, sent_to, copied_to, thread, file_name, media_type, file_size, file_hash, stored, unread, to_read, to_screen, dated_by, organised_at, metadata)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, case when $28 then now() end, $29::jsonb)`,
    [sql.brainId, id, key, (old?.version ?? 0) + 1, input.kind, title, author, people, at, input.url ?? null, text, hash, trust, clean(input.why, 500), ctx.memberId, to, cc, thread,
      ctx.file?.name ?? null, ctx.file?.type ?? null, ctx.file?.size ?? null, ctx.file?.hash ?? null, Boolean(ctx.file?.id), unread, Boolean(ctx.toRead), toScreen, day.by, !text && !ctx.toRead, metadata]);
  if (ctx.file?.id) yield* sql.run('delete from loose_files where brain_id = $1 and id = $2', [sql.brainId, id]);
  if (old) {
    // The old version stays readable as history, but answers come from the new one.
    yield* sql.run('update sources set replaced_by = $3, to_read = false, to_screen = false where brain_id = $1 and id = $2', [sql.brainId, old.id, id]);
    yield* unindex(old.id);
    yield* unlabel([old.id]);
    // What came with the old version and not with this one hangs on nothing now, so it stays with this.
    yield* sql.run('insert into attachments (brain_id, parent_id, child_id, name, brought) select brain_id, $3, child_id, name, brought from attachments where brain_id = $1 and parent_id = $2 on conflict do nothing', [sql.brainId, old.id, id]);
    yield* sql.run('insert into attachments (brain_id, parent_id, child_id, name, brought) select brain_id, parent_id, $3, name, brought from attachments where brain_id = $1 and child_id = $2 on conflict do nothing', [sql.brainId, old.id, id]);
  }
  yield* attach(id, true);
  if (!toScreen) yield* index(id);
  return done({ id, status: old ? 'updated' : 'added', key });
});

/** So many passages share one entry in the index of documents. A long document is found by its parts, or a fact deep inside would drown in its length. */
export const PART = 60;
const ROWS_AT_ONCE = 200;

/** Make a source findable. */
export const index = Effect.fn('feed.index')(function* (id: SourceId) {
  const sql = yield* InBrain;
  const s = (yield* sql.one<{ title: string; people: string[]; text: string; file_name: string | null; unread: string | null }>('select title, people, text, file_name, unread from sources where brain_id = $1 and id = $2', [sql.brainId, id]))!;
  yield* unindex(id);
  const prefix = wordPrefix(sql.brainId);
  const about = yield* labelsOf(id);
  const name = s.file_name && !s.title.includes(s.file_name) ? s.file_name : '';
  const cut = passages(s.text);
  // A picture or a program holds no words, and is still found by its name.
  const all = cut.length ? cut : [{ n: 0, heading: '', text: `[File "${s.file_name ?? s.title}". ${s.unread ?? 'It holds no text.'}]` }];
  for (let from = 0; from < all.length; from += PART) {
    const searched: string[] = [];
    const rows: { n: number; heading: string; text: string; terms: string; length: number }[] = [];
    for (const p of all.slice(from, from + PART)) {
      // Title, headings, people and labels are searched along with the words, so "Mei's email about cranes" finds it.
      searched.push([s.title, name, p.heading, s.people.join(' '), ...(about.get(p.n) ?? []), p.text].join('\n'));
      const { vector, length } = toVector(prefix, searched.at(-1)!);
      rows.push({ n: p.n, heading: p.heading, text: p.text, terms: vector, length });
    }
    for (let i = 0; i < rows.length; i += ROWS_AT_ONCE) yield* sql.run(
      `insert into passages (brain_id, source_id, n, id, heading, text, terms, length) select $1, $2, r.n, $2 || '#' || r.n, r.heading, r.text, r.terms::tsvector, r.length from jsonb_to_recordset($3::jsonb) as r(n int, heading text, text text, terms text, length int)`,
      [sql.brainId, id, JSON.stringify(rows.slice(i, i + ROWS_AT_ONCE))]);
    const whole = toVector(prefix, searched.join('\n'), Infinity);
    const [words, counts] = [[...whole.counts.keys()].map(wordNumber), Uint8Array.from(whole.counts.values())];
    if (from === 0) {
      yield* sql.run('update sources set terms = strip($3::tsvector), length = $4 where brain_id = $1 and id = $2', [sql.brainId, id, whole.vector, whole.length]);
      yield* sql.run('insert into source_words (brain_id, source_id, words, counts) values ($1, $2, $3::int[], $4)', [sql.brainId, id, words, counts]);
    } else yield* sql.run('insert into source_parts (brain_id, source_id, n, id, terms, length, words, counts) values ($1, $2, $3, $4, strip($5::tsvector), $6, $7::int[], $8)', [sql.brainId, id, from / PART, `${id}/${from / PART}`, whole.vector, whole.length, words, counts]);
  }
});
const unindex = Effect.fn('feed.unindex')(function* (id: SourceId) {
  const sql = yield* InBrain;
  yield* sql.run('update sources set terms = null, length = null where brain_id = $1 and id = $2', [sql.brainId, id]);
  for (const table of ['passages', 'source_words', 'source_parts']) yield* sql.run(`delete from ${table} where brain_id = $1 and source_id = $2`, [sql.brainId, id]);
});

/** The text a document parser took from a file, or why it could not. What the simple reader had stays if it is all there is. */
export const setText = Effect.fn('feed.setText')(function* (id: SourceId, read: { text: string; warning?: string | null } | { unread: string }) {
  const sql = yield* InBrain;
  const s = yield* sql.one<{ text: string; to_screen: boolean; dated_by: DatedBy }>('select text, to_screen, dated_by from sources where brain_id = $1 and id = $2 and replaced_by is null for update', [sql.brainId, id]);
  if (!s) return;
  const found = 'text' in read ? clean(read.text, Infinity) : '';
  // Half of what the simple reader saw is no better reading.
  const text = found.length >= s.text.length / 2 ? found || s.text : s.text;
  const unread = text ? null : 'unread' in read ? oneLine(read.unread, 300) : 'It holds no text.';
  const warning = 'text' in read ? read.warning : text ? read.unread : null;
  yield* sql.run('update sources set text = $3, unread = $4, read_warning = $6, to_read = false, read_to = 0, organised_at = case when $5 then now() end where brain_id = $1 and id = $2', [sql.brainId, id, text, unread, !text, warning ? oneLine(warning, 500) : null]);
  if (text !== s.text) yield* unlabel([id]);
  const shown = isSure(s.dated_by) ? null : dateAtTop(text, yield* now);
  if (shown) yield* redate(id, shown);
  if (!s.to_screen) yield* index(id);
});

const WITH_ALL_INSIDE = `with recursive inside as (select $2::text as id union select a.child_id from attachments a join inside i on a.brain_id = $1 and a.parent_id = i.id)`;
/** A filter let it in: from now on it is found and organised, with all that came with it. */
export const admit = Effect.fn('feed.admit')(function* (id: SourceId) {
  const sql = yield* InBrain;
  const rows = yield* sql.all<{ id: SourceId }>(`${WITH_ALL_INSIDE} update sources set to_screen = false, read_tries = 0, reading_until = null where brain_id = $1 and id = any(array(select id from inside)) and to_screen and replaced_by is null returning id`, [sql.brainId, id]);
  for (const r of rows) yield* index(r.id);
});
/** A filter had no verdict on it: it waits, with all that came with it, and longer each time, up to a day and a half. */
export const screenLater = Effect.fn('feed.screenLater')(function* (id: SourceId) {
  const sql = yield* InBrain;
  yield* sql.run(
    `${WITH_ALL_INSIDE} update sources set read_tries = read_tries + 1, reading_until = now() + interval '10 minutes' * power(6, least(read_tries, 3)) where brain_id = $1 and id = any(array(select id from inside)) and to_screen and replaced_by is null`, [sql.brainId, id]);
});

export interface Erased { sources: SourceId[]; claims: ClaimId[]; skills: SkillId[] }
/** What hangs together with a source: what it brought along, what it came with, and the rest of its conversation. */
export interface Linked { brought: SourceId[]; around: SourceId[] }

/**
 * `brought` always goes when the source goes: files that came with nothing else, and what was inside those.
 * `around` goes with it unless someone wants only the one: the mail a file came with, the other mails of the conversation, and what they brought.
 */
export const linkedTo = Effect.fn('feed.linkedTo')(function* (id: SourceId) {
  const sql = yield* InBrain;
  const links = yield* sql.all<{ parent_id: SourceId; child_id: SourceId; brought: boolean }>(
    `select a.parent_id, a.child_id, a.brought from attachments a where a.brain_id = $1 and exists (select 1 from sources p where p.brain_id = $1 and p.id = a.parent_id and p.replaced_by is null) and exists (select 1 from sources c where c.brain_id = $1 and c.id = a.child_id and c.replaced_by is null)`, [sql.brainId]);
  const below = (start: SourceId[]): Set<SourceId> => {
    const gone = new Set(start);
    for (let grew = true; grew;) {
      grew = false;
      for (const l of links) {
        if (gone.has(l.child_id) || !gone.has(l.parent_id)) continue;
        const all = links.filter((x) => x.child_id === l.child_id);
        if (all.some((x) => x.brought) && all.every((x) => gone.has(x.parent_id))) { gone.add(l.child_id); grew = true; }
      }
    }
    return gone;
  };
  const brought = below([id]);
  // Upwards to what it came with, and along the conversation of each. Not up again from a file many mails share, or one price list would take a year of mail with it.
  const above = new Set<SourceId>([id]);
  for (let grew = true; grew;) {
    grew = false;
    for (const l of links) if (above.has(l.child_id) && !above.has(l.parent_id)) { above.add(l.parent_id); grew = true; }
  }
  const talk = (yield* sql.all<{ id: SourceId }>(
    'select id from sources where brain_id = $1 and replaced_by is null and thread = any(array(select thread from sources where brain_id = $1 and id = any($2::text[]) and thread is not null))', [sql.brainId, [...above]])).map((r) => r.id);
  const all = below([...above, ...talk]);
  return { brought: [...brought].filter((x) => x !== id), around: [...all].filter((x) => !brought.has(x)) };
});

/** The version that counts now of what this is a version of. */
export const currentOf = Effect.fn('feed.currentOf')(function* (id: SourceId) { const sql = yield* InBrain; return (yield* sql.one<{ id: SourceId }>('select id from sources where brain_id = $1 and replaced_by is null and key = (select key from sources where brain_id = $1 and id = $2)', [sql.brainId, id]))?.id ?? null; });

/**
 * Remove a source and everything that rests on it alone: what came with it, its text, every version, its file, claims
 * with no other evidence, entities nothing speaks of any more. Skills built on it stop being served.
 * What it is linked to goes with it, unless `linked` is false.
 */
export const erase = Effect.fn('feed.erase')(function* (id: SourceId, options: { linked?: boolean | undefined; forget?: boolean | undefined } = {}) {
  const sql = yield* InBrain;
  const current = yield* currentOf(id);
  if (!current) return yield* new NotFound({ message: `There is no source ${id}.` });
  const { brought, around } = yield* linkedTo(current);
  const all = [current, ...brought, ...(options.linked === false ? [] : around)];
  const ids = yield* sql.all<{ id: SourceId; key: string; stored: boolean }>(
    'select id, key, stored from sources where brain_id = $1 and key = any(array(select key from sources where brain_id = $1 and id = any($2::text[])))', [sql.brainId, all]);
  const sources = ids.map((r) => r.id);
  // Erased on purpose is not taken back. What only a filter kept out may come again when the filter changes.
  if (!options.forget) yield* sql.run('insert into tombstones (brain_id, key_hash) select $1, * from unnest($2::text[]) on conflict do nothing', [sql.brainId, [...new Set(ids.flatMap((r) => (new RegExp(BESIDE).test(r.key) ? [r.key, besideOf(r.key.slice(0, -13))] : [r.key])).map(sha))]]);
  yield* sql.run(`insert into loose_files (brain_id, id, at) select $1, f, 'epoch' from unnest($2::text[]) f on conflict do nothing`, [sql.brainId, ids.filter((r) => r.stored).map((r) => r.id)]);
  const skills = (yield* sql.all<{ id: SkillId }>(
    `update skills set status = 'suspended', reason = 'A source it was built on was erased.' where brain_id = $1 and sources && $2::text[] and status in ('proposed', 'approved') returning id`, [sql.brainId, sources])).map((r) => r.id);
  const said = (yield* sql.all<{ id: ClaimId }>('select distinct claim_id as id from evidence where brain_id = $1 and source_id = any($2::text[])', [sql.brainId, sources])).map((r) => r.id);
  yield* sql.run('delete from sources where brain_id = $1 and id = any($2::text[])', [sql.brainId, sources]);
  // An owner's decision on a pair stays, without the words that led to it.
  yield* sql.run(`delete from merges where brain_id = $1 and source_id = any($2::text[]) and status = 'proposed'`, [sql.brainId, sources]);
  yield* sql.run(`update merges set reason = '' where brain_id = $1 and source_id = any($2::text[])`, [sql.brainId, sources]);
  yield* reword(yield* forgetNames(sources));
  const claims = yield* dropUnsupported();
  yield* retrust(said);
  return { sources, claims, skills };
});
