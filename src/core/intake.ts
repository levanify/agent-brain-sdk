/**
 * From a file or a text to sources: the filters of the brain, the original into the file store, and everything that is
 * inside. `feed.ts` writes one source in one transaction; this decides what to write and does what no transaction may
 * wait for.
 */
import { createHash } from 'node:crypto';
import { DocParserError, type DocParser } from '@agent-doc-parser/client';
import { BrainError, FeedInput, TRUST, type FeedResult, type FileResult, type SourceId } from '../types.js';
import { newId } from '../ids.js';
import type { BrainSql, Db } from './db.js';
import { carrierOf, feed, sameKey, setText, type Intake } from './feed.js';
import type { FileStore } from './files.js';
import { allowed, keptOut, noteLeftOut, policyFor } from './policy.js';
import { NEEDS_PARSER, readFileAs, type ReadFile } from './read.js';
import { oneLine } from './text.js';

export interface Door {
  db: Db; brainId: string; memberId: string | null; domains: string[];
  files: FileStore | null; parser: DocParser | null;
  /** Told of each source that is new, in the same transaction. */
  fed: (sql: BrainSql, id: SourceId) => Promise<unknown>;
}
const DEEPEST = 6;
const blob = (brainId: string, id: string) => `${brainId}/${id}`;

/** The rules, by code. A mail that passes them may still have to wait for a model to apply someone's instructions. */
async function admission(sql: BrainSql, door: Door, input: FeedInput, file: { name: string; size: number } | null, exact = false): Promise<{ out: string | null; toScreen: boolean }> {
  const key = sameKey(input.key);
  const wanted = await allowed(sql, key);
  if (wanted?.fixed) return { out: null, toScreen: false };
  const policy = await policyFor(sql, door.memberId);
  const kind = input.kind ?? 'document';
  const mail = kind === 'email' && !input.attachedTo;
  const from = input.attachedTo ? await carrierOf(sql, input.attachedTo, exact, door.domains) : undefined;
  // The rules are for mail. A document someone picked by hand, and what a mail that was let in brought along, are
  // only stopped by a rule that speaks of files or kinds, not by "leave out everything else".
  const own = mail ? policy.filters : policy.filters.filter((f) => f.file || f.largerThanMb !== undefined || f.kind);
  // What an editor let in after all still has to pass the fixed rules.
  const rules = wanted ? own.filter((f) => f.fixed) : own;
  const at = input.at === undefined ? undefined : new Date(input.at as string | Date);
  const out = keptOut(rules, { file, domains: door.domains, input: { title: input.title, text: input.text, author: input.author ?? from?.author ?? undefined, external: input.external, kind, to: input.to ?? from?.sent_to ?? [], cc: input.cc ?? from?.copied_to ?? [], people: input.people ?? [], at } });
  if (out && !input.attachedTo) await noteLeftOut(sql, { key, title: oneLine(input.title, 300), author: input.author ?? null, at: at ?? null, member: door.memberId, ...out });
  return { out: out?.reason ?? null, toScreen: mail && !wanted && Boolean(policy.screen) };
}

export async function takeText(door: Door, input: FeedInput): Promise<FeedResult> {
  return door.db.inBrain(door.brainId, async (sql) => {
    const { out, toScreen } = await admission(sql, door, input, null);
    return out ? { status: 'left_out', id: null, reason: out } : write(sql, door, { toScreen }, input);
  });
}
async function write(sql: BrainSql, door: Door, how: Omit<Intake, 'memberId' | 'domains'>, input: FeedInput): Promise<FeedResult> {
  const r = await feed(sql, { ...how, memberId: door.memberId, domains: door.domains }, input);
  if (r.status === 'added' || r.status === 'updated') await door.fed(sql, r.id);
  return r;
}

export interface FileOptions { metadata?: FeedInput['metadata']; key?: string | undefined; external?: boolean | undefined; attachedTo?: string | undefined; why?: string | undefined }

/** A file as it is, and everything inside it: the files of a mail, the mails of a mailbox, the contents of an archive. */
export async function takeFile(door: Door, name: string, bytes: Uint8Array, options: FileOptions = {}, depth = 0): Promise<FileResult> {
  const metadata = FeedInput.shape.metadata.parse(options.metadata);
  const read = await readFileAs(name, bytes);
  const hash = createHash('sha256').update(bytes).digest('hex');
  // What came in something is known by that: every mail has an "image001.png". A mail in a mail is still itself, and so is a meeting.
  const key = short(options.key ?? (options.attachedTo && !/^(?:mail|event):/.test(read.key) ? attachmentKey(options.attachedTo, name) : read.key));
  // Whoever sent it can write a subject of any length, or to ten thousand people.
  const lines = (all: string[] | undefined) => (all ?? []).map((l) => oneLine(l, 300)).filter(Boolean).slice(0, 5000);
  const input: FeedInput = {
    key, metadata, kind: read.kind ?? 'document', title: oneLine(read.title, 300) || 'File', text: read.text, external: Boolean(options.external || read.external), why: options.why ?? '',
    ...(read.author ? { author: oneLine(read.author, 300) } : {}), ...(read.at ? { at: read.at } : {}), ...(read.url ? { url: read.url } : {}), ...(options.attachedTo ? { attachedTo: options.attachedTo } : {}),
    to: lines(read.to), cc: lines(read.cc), people: lines(read.people), thread: (read.thread ?? []).filter((t) => t.length <= 480).slice(0, 5000),
  };
  const file = { name: name.split(/[\\/]/).at(-1)!, type: read.type, size: bytes.length };
  const better = bytes.length > 0 && betterRead(door.parser, read, file.name);
  const r = await door.db.inBrain(door.brainId, async (sql) => {
    const { out, toScreen } = await admission(sql, door, input, { name, size: bytes.length }, depth > 0);
    if (out) return { status: 'left_out', id: null, reason: out } as const;
    // Nothing is stored for a file that is here already.
    const here = (await sql.query<{ id: SourceId; read_tries: number }>(
      `select id, read_tries from sources where brain_id = $1 and file_hash = $2 and stored and replaced_by is null
         and metadata = $3::jsonb and key = $4 and (not $5 or trust = ${TRUST.external})`,
      [sql.brainId, hash, JSON.stringify(input.metadata ?? {}), key, input.external || input.kind === 'web'])).rows[0];
    if (door.files && !here) {
      const id = newId('source');
      await sql.query('insert into loose_files (brain_id, id) values ($1, $2)', [sql.brainId, id]);
      return { id, toScreen, status: 'store' } as const;
    }
    return { id: null, toScreen, status: 'feed', again: here && here.read_tries >= TRIES ? here.id : null } as const;
  });
  let done: FeedResult;
  if (r.status === 'left_out') done = r;
  else {
    if (r.id) await door.files!.put(blob(door.brainId, r.id), bytes, read.type);
    // The parser gave it up, or the store lost it.
    else if (r.status === 'feed' && r.again && better) await tryAgain(door, r.again, bytes, read.type);
    done = await door.db.inBrain(door.brainId, (sql) => write(sql, door, { toScreen: r.toScreen, exact: depth > 0, unread: read.unread, datedBy: read.datedBy, file: { id: r.id, hash, ...file }, toRead: better && r.id !== null }, input));
    if (r.id && done.id !== r.id) {
      // Here since before originals were kept: now it has one.
      if (done.status === 'unchanged') await keepOriginal(door, done.id, bytes, { ...file, hash });
      await drop(door.db, door.brainId, door.files!, [r.id]);
    }
  }
  // It may be here under another name, or go by another than it says. That is what holds what is inside.
  const holder = done.id && read.inside.length ? (await door.db.inBrain(door.brainId, (sql) => sql.query<{ key: string }>('select key from sources where brain_id = $1 and id = $2', [sql.brainId, done.id]))).rows[0]?.key ?? key : key;
  const inside: FileResult[] = [];
  // What is inside goes in also when the mail itself was here before: it may have been fed without its files.
  if (done.id) for (const f of read.inside) {
    if (depth >= DEEPEST) { inside.push({ status: 'left_out', id: null, reason: 'It is packed too deep.', title: f.name, unread: null, inside: [] }); continue; }
    inside.push(await takeFile(door, f.name, f.bytes, { attachedTo: holder, external: options.external }, depth + 1));
  }
  return { ...done, title: read.title, unread: read.unread && !better ? read.unread : null, inside };
}
const attachmentKey = (parent: string, name: string): string => `attachment:${sameKey(parent).replace(/^(?:mail|attachment|file):/, '')}/${name}`;
/** Files in files in files have long names. */
const short = (key: string): string => (key.length <= 480 ? key : `${/^[a-z]+:/.exec(key)?.[0] ?? ''}${createHash('sha256').update(key).digest('hex')}/${key.slice(-200)}`);
async function tryAgain(door: Door, id: SourceId, bytes: Uint8Array, type: string): Promise<void> {
  await door.files!.put(blob(door.brainId, id), bytes, type);
  await door.db.inBrain(door.brainId, (sql) => sql.query('update sources set to_read = true, read_tries = 0, reads_failed = 0, tried_at = null, reading_until = null where brain_id = $1 and id = $2 and replaced_by is null', [sql.brainId, id]));
}
async function keepOriginal(door: Door, id: SourceId, bytes: Uint8Array, f: { name: string; type: string; size: number; hash: string }): Promise<void> {
  const wanted = await door.db.inBrain(door.brainId, (sql) => sql.query('insert into loose_files (brain_id, id) select brain_id, id from sources where brain_id = $1 and id = $2 and not stored on conflict do nothing', [sql.brainId, id]));
  if (!wanted.count) return;
  await door.files!.put(blob(door.brainId, id), bytes, f.type);
  await door.db.inBrain(door.brainId, async (sql) => {
    const { count } = await sql.query('update sources set stored = true, file_name = $3, media_type = $4, file_size = $5, file_hash = $6 where brain_id = $1 and id = $2 and not stored', [sql.brainId, id, f.name, f.type, f.size, f.hash]);
    if (count) await sql.query('delete from loose_files where brain_id = $1 and id = $2', [sql.brainId, id]);
  });
}

/** Scans, pictures and the layout of a PDF take a parser. The rest is read well enough here, and at once. */
const betterRead = (parser: DocParser | null, read: ReadFile, name: string): boolean =>
  Boolean(parser && read.ending !== '' && (read.ending === '.pdf' || read.unread) && parser.reads(name.toLowerCase().endsWith(read.ending) ? name : `${name}${read.ending}`));

const READ_AT_ONCE = 8;
const READING = '90 minutes';
/** A file that fails while others go well. */
export const TRIES = 5;
/** The store failed, or has no such file. */
class NotStored extends Error {}
/** What older versions said of these, though no parser of theirs could read them. */
const WRONGLY_BLAMED = `unread like 'The document parser could not read it:%' and media_type in ('application/msword', 'application/rtf', 'application/vnd.ms-excel', 'application/vnd.ms-powerpoint')`;

/** Files a document parser has still to read. Those from before there was one are read now too. `notRead` says why some are still waiting. `lastRead`: when this parser last finished a file, of any brain. */
export async function readPending(db: Db, brainId: string, files: FileStore, parser: DocParser, lastRead: () => Promise<string | null>, signal?: AbortSignal): Promise<{ read: number; notRead: string | null }> {
  let read = 0;
  let notRead: string | null = null;
  const putBack = (ids: SourceId[]) => db.inBrain(brainId, (sql) => sql.query('update sources set reading_until = null where brain_id = $1 and id = any($2::text[])', [sql.brainId, ids]));
  for (;;) {
    interface Row { id: SourceId; file_name: string }
    const rows = await db.inBrain(brainId, async (sql) => {
      await sql.query(`update sources set to_read = true, organised_at = null where brain_id = $1 and (unread = $2 or (${WRONGLY_BLAMED})) and stored and not to_read and replaced_by is null`, [sql.brainId, NEEDS_PARSER]);
      return (await sql.query<Row>(`update sources set reading_until = now() + interval '${READING}' where brain_id = $1 and id = any(array(
        select id from sources where brain_id = $1 and to_read and not to_screen and replaced_by is null and (reading_until is null or reading_until < now()) order by fed_at, id limit ${READ_AT_ONCE} for update skip locked)) returning id, file_name`, [sql.brainId])).rows;
    });
    if (!rows.length) return { read, notRead };
    // Asked first, because `parse` waits up to an hour for a service that is down.
    if (!await parser.ready()) {
      await putBack(rows.map((r) => r.id));
      return { read, notRead: 'It is not ready. It is down or still starting, or its address is wrong.' };
    }
    const all = await Promise.allSettled(rows.map(async ({ id, file_name }) => {
      let found: Found;
      try {
        const bytes = await files.get(blob(brainId, id)).catch((e: Error) => { throw new NotStored(`The file store did not give the original: ${e.message}`); });
        if (!bytes) throw new NotStored('The original file is missing from the store.');
        found = await parsed(parser, file_name, bytes, signal);
      } catch (e) {
        if (signal?.aborted || (!(e instanceof NotStored) && ((e instanceof DocParserError && e.code === 'refused') || !await parser.ready()))) { await putBack([id]); throw e; }
        const last = await lastRead();
        if (await db.inBrain(brainId, (sql) => failed(sql, id, e as Error, last))) notRead = (e as Error).message;
        return;
      }
      await db.inBrain(brainId, async (sql) => {
        await setText(sql, id, found);
        if (found.finished) await sql.query('update sources set tried_at = now() where brain_id = $1 and id = $2', [sql.brainId, id]);
      });
      read++;
    }));
    // The parser is down or refuses everything: all that is left keeps waiting, and the reason is told.
    const stopped = all.flatMap((r) => (r.status === 'rejected' ? [r.reason as unknown] : []));
    const other = stopped.find((e) => !(e instanceof DocParserError));
    if (other) throw other;
    const refused = (stopped as DocParserError[]).find((e) => e.code === 'refused');
    if (refused) return { read, notRead: `${refused.message} Someone has to change its address, key or settings.` };
    if (stopped.length) return { read, notRead: (stopped[0] as DocParserError).message };
  }
}
/**
 * One file could not be read, though the parser is up. The others go on, and it comes back later and not with the same
 * ones, longer each time: it may be what brings them down. It is to blame only if the parser finished another file since
 * the last try, and after enough of those it is given up until someone feeds it again. False if that is now.
 */
async function failed(sql: BrainSql, id: SourceId, why: Error, lastRead: string | null): Promise<boolean> {
  const { rows: [r] } = await sql.query<{ read_tries: number; reads_failed: number }>(
    `update sources s set tried_at = now(), reads_failed = reads_failed + 1, read_tries = read_tries + coalesce($3::timestamptz > coalesce(s.tried_at, s.fed_at), false)::int
      where brain_id = $1 and id = $2 returning read_tries, reads_failed`, [sql.brainId, id, lastRead]);
  const tries = r?.read_tries ?? 0;
  if (tries < TRIES) await sql.query(`update sources set reading_until = now() + interval '10 minutes' * 6 ^ least($3::int - 1, 3) * (1 + random() / 2) where brain_id = $1 and id = $2`, [sql.brainId, id, r?.reads_failed ?? 1]);
  else await setText(sql, id, { unread: why instanceof NotStored ? why.message : `The document parser did not finish it in ${TRIES} tries: ${why.message}` });
  return tries < TRIES;
}

type Found = ({ text: string; warning: string | null } | { unread: string }) & { /** The parser took a text from it. */ finished?: boolean };
async function parsed(parser: DocParser, name: string, bytes: Uint8Array, signal?: AbortSignal): Promise<Found> {
  // A file without an ending, or with a wrong one, is sent under the one it should have.
  const own = await readFileAs(name, bytes);
  const right = name.toLowerCase().endsWith(own.ending) ? name : `${name}${own.ending}`;
  if (!parser.reads(right)) {
    if (own.text) return { text: own.text, warning: own.inside.length ? 'What is inside was not read. Feed the file again, and it is.' : null };
    return { unread: !own.unread || own.unread === NEEDS_PARSER ? `Nothing here can read "${own.ending}" files.` : own.unread };
  }
  try {
    const { text, pages, missing } = await parser.parse(right, bytes, signal);
    // The page is what a person looks for in the original.
    return { finished: true, warning: missing, text: pages && pages.length > 1 ? pages.map((p, i) => (p ? `# Page ${i + 1}\n\n${p.replace(/^# /gm, '## ')}` : '')).filter(Boolean).join('\n\n') : text };
  } catch (e) {
    if (e instanceof DocParserError && e.code === 'unreadable') return { unread: `The document parser could not read it: ${e.message}` };
    throw e;
  }
}

/** Files nobody needs any more: of what was erased, and of what was stored and then not fed. */
export async function sweep(db: Db, brainId: string, files: FileStore): Promise<void> {
  const ids = (await db.inBrain(brainId, (sql) => sql.query<{ id: string }>(`select id from loose_files where brain_id = $1 and at < now() - interval '1 day' limit 1000`, [sql.brainId]))).rows.map((r) => r.id);
  await drop(db, brainId, files, ids);
}
async function drop(db: Db, brainId: string, files: FileStore, ids: string[]): Promise<void> {
  for (const id of ids) {
    await files.remove(blob(brainId, id));
    await db.inBrain(brainId, (sql) => sql.query('delete from loose_files where brain_id = $1 and id = $2', [sql.brainId, id]));
  }
}
export async function original(files: FileStore | null, brainId: string, id: SourceId): Promise<Uint8Array> {
  const bytes = await files?.get(blob(brainId, id));
  if (!bytes) throw new BrainError('not_found', 'The original file is not kept here.');
  return bytes;
}
