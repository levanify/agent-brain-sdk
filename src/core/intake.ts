/**
 * From a file or a text to sources: the filters of the brain, the original into the file store, and everything that is
 * inside. `feed.ts` writes one source in one transaction; this decides what to write and does what no transaction may
 * wait for.
 */
import { createHash } from 'node:crypto';
import type { DocParserFailure } from '@agent-doc-parser/client/effect';
import { FileUnreadable, ParserRefused, ParserUnavailable } from '@agent-doc-parser/client/effect';
import type { Database, DatabaseError } from '@agent-kit/database/effect';
import { Cause, Effect, Exit, Schema } from 'effect';
import { NotFound, readAs, type BrainRefusal } from '../errors.js';
import { METADATA, TRUST, type FeedInput, type FeedResult, type FileResult, type SourceId } from '../types.js';
import { InBrain, inBrain } from './db.js';
import { carrierOf, feed, sameKey, setText, type Intake } from './feed.js';
import type { FileStore, StoreFailed } from './files.js';
import { now } from './now.js';
import type { Parser } from './ocr.js';
import { allowed, keptOut, noteLeftOut, policyFor } from './policy.js';
import { newId } from './random.js';
import { NEEDS_PARSER, readFileAs, type ReadFile } from './read.js';
import { oneLine } from '../rules/text.js';
import { momentOf } from '../rules/dates.js';
import { each, failures, paidFor } from './together.js';

export interface Door {
  brainId: string; memberId: string | null; domains: string[];
  files: FileStore | null; parser: Parser | null;
  /** Told of each source that is new, in the same transaction. */
  fed: (id: SourceId) => Effect.Effect<void, DatabaseError, InBrain>;
}
const DEEPEST = 6;
const blob = (brainId: string, id: string) => `${brainId}/${id}`;

/** The rules, by code. A mail that passes them may still have to wait for a model to apply someone's instructions. */
const admission = Effect.fn('intake.admission')(function* (door: Door, input: FeedInput, file: { name: string; size: number } | null, exact: boolean) {
  const key = sameKey(input.key);
  const wanted = yield* allowed(key);
  if (wanted?.fixed) return { out: null, toScreen: false };
  const policy = yield* policyFor(door.memberId);
  const kind = input.kind ?? 'document';
  const mail = kind === 'email' && !input.attachedTo;
  const from = input.attachedTo ? (yield* carrierOf(input.attachedTo, exact, door.domains)) : undefined;
  // The rules are for mail. A document someone picked by hand, and what a mail that was let in brought along, are
  // only stopped by a rule that speaks of files or kinds, not by "leave out everything else".
  const own = mail ? policy.filters : policy.filters.filter((f) => f.file || f.largerThanMb !== undefined || f.kind);
  // What an editor let in after all still has to pass the fixed rules.
  const rules = wanted ? own.filter((f) => f.fixed) : own;
  const at = input.at === undefined ? undefined : momentOf(input.at as string | Date);
  const out = keptOut(rules, { file, domains: door.domains, now: yield* now, input: { title: input.title, text: input.text, author: input.author ?? from?.author ?? undefined, external: input.external, kind, to: input.to ?? from?.sent_to ?? [], cc: input.cc ?? from?.copied_to ?? [], people: input.people ?? [], at } });
  if (out && !input.attachedTo) yield* noteLeftOut({ key, title: oneLine(input.title, 300), author: input.author ?? null, at: at ?? null, member: door.memberId, ...out });
  return { out: out?.reason ?? null, toScreen: mail && !wanted && Boolean(policy.screen) };
});

const leftOut = (reason: string): FeedResult => ({ status: 'left_out', id: null, reason });
export const takeText = Effect.fn('intake.takeText')(function* (door: Door, input: FeedInput) {
  return yield* inBrain(door.brainId, Effect.gen(function* () {
    const { out, toScreen } = yield* admission(door, input, null, false);
    return out ? leftOut(out) : yield* write(door, { toScreen }, input);
  }));
});
const write = Effect.fn('intake.write')(function* (door: Door, how: Omit<Intake, 'memberId' | 'domains'>, input: FeedInput) {
  const r = yield* feed({ ...how, memberId: door.memberId, domains: door.domains }, input);
  if (r.status === 'added' || r.status === 'updated') yield* door.fed(r.id);
  return r;
});

export interface FileOptions { metadata?: FeedInput['metadata']; key?: string | undefined; external?: boolean | undefined; attachedTo?: string | undefined; why?: string | undefined }

type Took = Effect.Effect<FileResult, BrainRefusal | StoreFailed | DatabaseError, Database>;
/** A file as it is, and everything inside it: the files of a mail, the mails of a mailbox, the contents of an archive. */
export const takeFile: (door: Door, name: string, bytes: Uint8Array, options?: FileOptions, depth?: number) => Took = Effect.fn('intake.takeFile')(function* (door: Door, name: string, bytes: Uint8Array, options: FileOptions = {}, depth = 0) {
  const metadata = yield* Effect.fromResult(readAs(METADATA)(options.metadata));
  const read = yield* readFileAs(name, bytes);
  const hash = createHash('sha256').update(bytes).digest('hex');
  // What came in something is known by that: every mail has an "image001.png". A mail in a mail is still itself, and so is a meeting.
  const key = short(options.key ?? (options.attachedTo && !/^(?:mail|event):/.test(read.key) ? attachmentKey(options.attachedTo, name) : read.key));
  // Whoever sent it can write a subject of any length, or to ten thousand people.
  const lines = (all: readonly string[] | undefined) => (all ?? []).map((l) => oneLine(l, 300)).filter(Boolean).slice(0, 5000);
  const input: FeedInput = {
    key, metadata, kind: read.kind ?? 'document', title: oneLine(read.title, 300) || 'File', text: read.text, external: Boolean(options.external || read.external), why: options.why ?? '',
    ...(read.author ? { author: oneLine(read.author, 300) } : {}), ...(read.at ? { at: read.at } : {}), ...(read.url ? { url: read.url } : {}), ...(options.attachedTo ? { attachedTo: options.attachedTo } : {}),
    to: lines(read.to), cc: lines(read.cc), people: lines(read.people), thread: (read.thread ?? []).filter((t) => t.length <= 480).slice(0, 5000),
  };
  const file = { name: name.split(/[\\/]/).at(-1)!, type: read.type, size: bytes.length };
  const better = bytes.length > 0 && betterRead(door.parser, read, file.name);
  const plan = yield* inBrain(door.brainId, planned(door, input, { name, size: bytes.length, hash, key }, depth > 0));
  let done: FeedResult;
  if (plan.out !== null) done = leftOut(plan.out);
  else {
    const { files } = door;
    if (plan.id && files) yield* files.put(blob(door.brainId, plan.id), bytes, read.type);
    // The parser gave it up, or the store lost it.
    else if (plan.again && files && better) yield* tryAgain(door.brainId, files, plan.again, bytes, read.type);
    done = yield* inBrain(door.brainId, write(door, { toScreen: plan.toScreen, exact: depth > 0, unread: read.unread, datedBy: read.datedBy, file: { id: plan.id, hash, ...file }, toRead: better && plan.id !== null }, input));
    if (plan.id && files && done.id !== plan.id) {
      // Here since before originals were kept: now it has one.
      if (done.status === 'unchanged') yield* keepOriginal(door.brainId, files, done.id, bytes, { ...file, hash });
      yield* drop(door.brainId, files, [plan.id]);
    }
  }
  const inside: FileResult[] = [];
  // What is inside goes in also when the mail itself was here before: it may have been fed without its files.
  if (done.id && read.inside.length) {
    // It may be here under another name, or go by another than it says. That is what holds what is inside.
    const { id } = done;
    const known = yield* inBrain(door.brainId, InBrain.use((sql) => sql.one<{ key: string }>('select key from sources where brain_id = $1 and id = $2', [sql.brainId, id])));
    const holder = known?.key ?? key;
    for (const f of read.inside) {
      if (depth >= DEEPEST) { inside.push({ status: 'left_out', id: null, reason: 'It is packed too deep.', title: f.name, unread: null, inside: [] }); continue; }
      inside.push(yield* takeFile(door, f.name, f.bytes, { attachedTo: holder, external: options.external }, depth + 1));
    }
  }
  return { ...done, title: read.title, unread: read.unread && !better ? read.unread : null, inside };
});
interface Plan { /** Why it stays out. */ out: string | null; toScreen: boolean; /** Where its original goes, if that is not here yet. */ id: SourceId | null; /** One that is here, and was given up. */ again: SourceId | null }
const planned = Effect.fn('intake.planned')(function* (door: Door, input: FeedInput, f: { name: string; size: number; hash: string; key: string }, exact: boolean) {
  const sql = yield* InBrain;
  const { out, toScreen } = yield* admission(door, input, { name: f.name, size: f.size }, exact);
  const plan: Plan = { out, toScreen, id: null, again: null };
  if (out) return plan;
  // Nothing is stored for a file that is here already.
  const here = yield* sql.one<{ id: SourceId; read_tries: number }>(
    `select id, read_tries from sources where brain_id = $1 and file_hash = $2 and stored and replaced_by is null
       and metadata = $3::jsonb and key = $4 and (not $5 or trust = ${TRUST.external})`,
    [sql.brainId, f.hash, JSON.stringify(input.metadata ?? {}), f.key, input.external || input.kind === 'web']);
  if (here) return { ...plan, again: here.read_tries >= TRIES ? here.id : null };
  if (!door.files) return plan;
  const id = yield* newId('source');
  yield* sql.run('insert into loose_files (brain_id, id) values ($1, $2)', [sql.brainId, id]);
  return { ...plan, id };
});
const attachmentKey = (parent: string, name: string): string => `attachment:${sameKey(parent).replace(/^(?:mail|attachment|file):/, '')}/${name}`;
/** Files in files in files have long names. */
const short = (key: string): string => (key.length <= 480 ? key : `${/^[a-z]+:/.exec(key)?.[0] ?? ''}${createHash('sha256').update(key).digest('hex')}/${key.slice(-200)}`);
const tryAgain = Effect.fn('intake.tryAgain')(function* (brainId: string, files: FileStore, id: SourceId, bytes: Uint8Array, type: string) {
  yield* files.put(blob(brainId, id), bytes, type);
  yield* inBrain(brainId, InBrain.use((sql) => sql.run('update sources set to_read = true, read_tries = 0, reads_failed = 0, tried_at = null, reading_until = null where brain_id = $1 and id = $2 and replaced_by is null', [sql.brainId, id])));
});
const keepOriginal = Effect.fn('intake.keepOriginal')(function* (brainId: string, files: FileStore, id: SourceId, bytes: Uint8Array, f: { name: string; type: string; size: number; hash: string }) {
  const wanted = yield* inBrain(brainId, InBrain.use((sql) => sql.run('insert into loose_files (brain_id, id) select brain_id, id from sources where brain_id = $1 and id = $2 and not stored on conflict do nothing', [sql.brainId, id])));
  if (!wanted) return;
  yield* files.put(blob(brainId, id), bytes, f.type);
  yield* inBrain(brainId, Effect.gen(function* () {
    const sql = yield* InBrain;
    const kept = yield* sql.run('update sources set stored = true, file_name = $3, media_type = $4, file_size = $5, file_hash = $6 where brain_id = $1 and id = $2 and not stored', [sql.brainId, id, f.name, f.type, f.size, f.hash]);
    if (kept) yield* sql.run('delete from loose_files where brain_id = $1 and id = $2', [sql.brainId, id]);
  }));
});

/** Scans, pictures and the layout of a PDF take a parser. The rest is read well enough here, and at once. */
const betterRead = (parser: Parser | null, read: ReadFile, name: string): boolean =>
  Boolean(parser && read.ending !== '' && (read.ending === '.pdf' || read.unread) && parser.reads(name.toLowerCase().endsWith(read.ending) ? name : `${name}${read.ending}`));

const READ_AT_ONCE = 8;
const READING = '90 minutes';
/** A file that fails while others go well. */
export const TRIES = 5;
/** The store failed, or has no such file. */
class NotStored extends Schema.TaggedError<NotStored, { readonly brand: unique symbol }>()('NotStored', { message: Schema.String }) {}
/** What older versions said of these, though no parser of theirs could read them. */
const WRONGLY_BLAMED = `unread like 'The document parser could not read it:%' and media_type in ('application/msword', 'application/rtf', 'application/vnd.ms-excel', 'application/vnd.ms-powerpoint')`;

const isRefused = Schema.is(ParserRefused);
const isOfParser = Schema.is(Schema.Union([FileUnreadable, ParserUnavailable, ParserRefused]));
const isOfFile = Schema.is(Schema.Union([NotStored, FileUnreadable, ParserUnavailable, ParserRefused]));

/** Files a document parser has still to read. Those from before there was one are read now too. `notRead` says why some are still waiting. `lastRead`: when this parser last finished a file, of any brain. */
export const readPending = Effect.fn('intake.readPending')(function* (brainId: string, files: FileStore, parser: Parser, lastRead: Effect.Effect<string | null, DatabaseError, Database>) {
  let read = 0;
  let notRead: string | null = null;
  const putBack = (ids: SourceId[]) => inBrain(brainId, InBrain.use((sql) => sql.run('update sources set reading_until = null where brain_id = $1 and id = any($2::text[])', [sql.brainId, ids])));
  const one = Effect.fn('intake.readOne')(function* ({ id, file_name }: Row) {
    const original = files.get(blob(brainId, id)).pipe(
      Effect.catchTag('StoreFailed', (e) => Effect.fail(new NotStored({ message: `The file store did not give the original: ${e.message}` }))),
      Effect.filterOrFail((bytes) => bytes !== null, () => new NotStored({ message: 'The original file is missing from the store.' })));
    const found = yield* Effect.exit(Effect.flatMap(original, (bytes) => parsed(parser, file_name, bytes)));
    if (Exit.isFailure(found)) {
      if (Cause.hasInterrupts(found.cause)) return yield* Effect.interrupt;
      const thrown = Cause.squash(found.cause);
      // A bug in reading this file is told as the reason, and holds up no other work.
      const why = isOfFile(thrown) ? thrown : new ParserUnavailable({ message: thrown instanceof Error ? thrown.message : String(thrown), cause: thrown });
      if (why._tag !== 'NotStored' && (isRefused(why) || !(yield* parser.ready))) { yield* putBack([id]); return yield* why; }
      const last = yield* lastRead;
      if (yield* inBrain(brainId, failed(id, why, last))) notRead = why.message;
      return;
    }
    yield* inBrain(brainId, Effect.gen(function* () {
      const sql = yield* InBrain;
      yield* setText(id, found.value);
      if (found.value.finished) yield* sql.run('update sources set tried_at = now() where brain_id = $1 and id = $2', [sql.brainId, id]);
    }));
    read++;
  });
  for (;;) {
    const rows = yield* inBrain(brainId, Effect.gen(function* () {
      const sql = yield* InBrain;
      yield* sql.run(`update sources set to_read = true, organised_at = null where brain_id = $1 and (unread = $2 or (${WRONGLY_BLAMED})) and stored and not to_read and replaced_by is null`, [sql.brainId, NEEDS_PARSER]);
      return yield* sql.all<Row>(`update sources set reading_until = now() + interval '${READING}' where brain_id = $1 and id = any(array(
        select id from sources where brain_id = $1 and to_read and not to_screen and replaced_by is null and (reading_until is null or reading_until < now()) order by fed_at, id limit ${READ_AT_ONCE} for update skip locked)) returning id, file_name`, [sql.brainId]);
    }));
    if (!rows.length) return { read, notRead };
    // Asked first, because `parse` waits up to an hour for a service that is down.
    if (!(yield* parser.ready)) {
      yield* putBack(rows.map((r) => r.id));
      return { read, notRead: 'It is not ready. It is down or still starting, or its address is wrong.' };
    }
    const all = yield* each(rows, (row) => Effect.onInterrupt(one(row), () => putBack([row.id])));
    // The parser is down or refuses everything: all that is left keeps waiting, and the reason is told.
    for (const why of failures(all)) if (!isOfParser(Cause.squash(why))) return yield* Effect.failCause(why);
    const stopped = failures(all).map(Cause.squash).filter(isOfParser);
    const refused = stopped.find(isRefused);
    if (refused) return { read, notRead: `${refused.message} Someone has to change its address, key or settings.` };
    const [first] = stopped;
    if (first) return { read, notRead: first.message };
  }
});
interface Row { id: SourceId; file_name: string }
/**
 * One file could not be read, though the parser is up. The others go on, and it comes back later and not with the same
 * ones, longer each time: it may be what brings them down. It is to blame only if the parser finished another file since
 * the last try, and after enough of those it is given up until someone feeds it again. False if that is now.
 */
const failed = Effect.fn('intake.failed')(function* (id: SourceId, why: NotStored | DocParserFailure, lastRead: string | null) {
  const sql = yield* InBrain;
  const [r] = yield* sql.all<{ read_tries: number; reads_failed: number }>(
    `update sources s set tried_at = now(), reads_failed = reads_failed + 1, read_tries = read_tries + coalesce($3::timestamptz > coalesce(s.tried_at, s.fed_at), false)::int
      where brain_id = $1 and id = $2 returning read_tries, reads_failed`, [sql.brainId, id, lastRead]);
  const tries = r?.read_tries ?? 0;
  if (tries < TRIES) yield* sql.run(`update sources set reading_until = now() + interval '10 minutes' * 6 ^ least($3::int - 1, 3) * (1 + random() / 2) where brain_id = $1 and id = $2`, [sql.brainId, id, r?.reads_failed ?? 1]);
  else yield* setText(id, { unread: why._tag === 'NotStored' ? why.message : `The document parser did not finish it in ${TRIES} tries: ${why.message}` });
  return tries < TRIES;
});

type Found = ({ text: string; warning: string | null } | { unread: string }) & { /** The parser took a text from it. */ finished?: boolean };
const parsed = Effect.fn('intake.parsed')(function* (parser: Parser, name: string, bytes: Uint8Array) {
  const found = (what: Found) => what;
  // A file without an ending, or with a wrong one, is sent under the one it should have.
  const own = yield* readFileAs(name, bytes);
  const right = name.toLowerCase().endsWith(own.ending) ? name : `${name}${own.ending}`;
  if (!parser.reads(right)) {
    if (own.text) return found({ text: own.text, warning: own.inside.length ? 'What is inside was not read. Feed the file again, and it is.' : null });
    return found({ unread: !own.unread || own.unread === NEEDS_PARSER ? `Nothing here can read "${own.ending}" files.` : own.unread });
  }
  return yield* paidFor(parser.parse(right, bytes)).pipe(
    // The page is what a person looks for in the original.
    Effect.map(({ text, pages, missing }) => found({ finished: true, warning: missing, text: pages && pages.length > 1 ? pages.map((p, i) => (p ? `# Page ${i + 1}\n\n${p.replace(/^# /gm, '## ')}` : '')).filter(Boolean).join('\n\n') : text })),
    Effect.catchTag('FileUnreadable', (e) => Effect.succeed(found({ unread: `The document parser could not read it: ${e.message}` }))));
});

/** Files nobody needs any more: of what was erased, and of what was stored and then not fed. */
export const sweep = Effect.fn('intake.sweep')(function* (brainId: string, files: FileStore) {
  const loose = yield* inBrain(brainId, InBrain.use((sql) => sql.all<{ id: SourceId }>(`select id from loose_files where brain_id = $1 and at < now() - interval '1 day' limit 1000`, [sql.brainId])));
  yield* drop(brainId, files, loose.map((r) => r.id));
});
const drop = Effect.fn('intake.drop')(function* (brainId: string, files: FileStore, ids: SourceId[]) {
  for (const id of ids) {
    yield* files.remove(blob(brainId, id));
    yield* inBrain(brainId, InBrain.use((sql) => sql.run('delete from loose_files where brain_id = $1 and id = $2', [sql.brainId, id])));
  }
});
export const original = Effect.fn('intake.original')(function* (files: FileStore | null, brainId: string, id: SourceId) {
  const bytes = files ? yield* files.get(blob(brainId, id)) : null;
  if (!bytes) return yield* new NotFound({ message: 'The original file is not kept here.' });
  return bytes;
});
