/** Two processes writing one built-in database would destroy it, so one has the folder and the others are refused. */
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Effect, Option, Schema } from 'effect';

export class FolderInUse extends Schema.TaggedError<FolderInUse, { readonly brand: unique symbol }>()('FolderInUse', { message: Schema.String }) {}
const Coded = Schema.Struct({ code: Schema.String });
class FileTrouble extends Schema.TaggedError<FileTrouble, { readonly brand: unique symbol }>()('FileTrouble', { code: Schema.String, cause: Schema.Unknown }) {}
const trouble = (cause: unknown) => new FileTrouble({ code: Option.match(Schema.decodeUnknownOption(Coded)(cause), { onNone: () => '', onSome: ({ code }) => code }), cause });
const files = <A>(work: () => Promise<A>) => Effect.tryPromise({ try: work, catch: trouble });

/** Folders this process has open. */
const held = new Set<string>();
const SQLITE_BUSY = 5;
const numbered = Schema.decodeUnknownOption(Schema.Struct({ errcode: Schema.Number }));
class LockTrouble extends Schema.TaggedError<LockTrouble, { readonly brand: unique symbol }>()('LockTrouble', { isBusy: Schema.Boolean, cause: Schema.Unknown }) {}

/**
 * SQLite locks the file with the operating system. So it ends with its process, however that ends, and holds between containers
 * that share a volume. Process numbers do not: the server of each container has the same one. The file stays, because without it
 * two processes could lock two files of one name.
 */
const exclusive = Effect.fnUntraced(function* (folder: string) {
  const file = new DatabaseSync(join(folder, 'agent-brain.lock.db'));
  yield* Effect.try({ try: () => { file.exec('begin exclusive'); }, catch: (cause) => new LockTrouble({ isBusy: Option.exists(numbered(cause), ({ errcode }) => errcode === SQLITE_BUSY), cause }) }).pipe(
    Effect.tapError(() => Effect.sync(() => { file.close(); })),
    Effect.catchTag('LockTrouble', ({ isBusy, cause }) => (isBusy
      ? Effect.fail(new FolderInUse({ message: `The database in ${folder} is in use by another process. Stop that server first, or use a Postgres server to share it.` }))
      : Effect.die(cause))));
  return () => { file.close(); };
});

/** The lock of 0.5.0 and earlier, which can still be running. */
const mark = Effect.fnUntraced(function* (folder: string) {
  const file = join(folder, 'agent-brain.lock');
  for (;;) {
    const taken = yield* files(() => writeFile(file, String(process.pid), { flag: 'wx' })).pipe(Effect.as(true), Effect.catchIf(({ code }) => code === 'EEXIST', () => Effect.succeed(false)));
    if (taken) { held.add(folder); return file; }
    const pid = Number(yield* files(() => readFile(file, 'utf8')).pipe(Effect.catchIf(({ code }) => code === 'ENOENT', () => Effect.succeed(''))));
    // A restarted container gets the same process number as the one that was killed.
    const inUse = pid === process.pid ? held.has(folder) : pid > 0 && (yield* alive(pid));
    if (inUse) return yield* new FolderInUse({ message: `The database in ${folder} is in use by process ${pid}. Stop that server first, or use a Postgres server to share it.` });
    yield* files(() => rm(file, { force: true }));
  }
});
const alive = (pid: number) => Effect.try({ try: () => process.kill(pid, 0), catch: trouble }).pipe(Effect.catchTag('FileTrouble', ({ code }) => Effect.succeed(code === 'EPERM')));

/** Takes the folder. What it gives back ends that. */
export const holdFolder = Effect.fn('hold.folder')(function* (path: string) {
  const folder = resolve(path);
  yield* files(() => mkdir(folder, { recursive: true }));
  const free = yield* exclusive(folder);
  const file = yield* mark(folder).pipe(Effect.onError(() => Effect.sync(free)));
  return Effect.fnUntraced(function* () { held.delete(folder); yield* files(() => rm(file, { force: true })); free(); });
});
