/** Where the originals are kept, byte for byte: a folder, or any S3-compatible store. The database holds what they say. */
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { Effect, Schema } from 'effect';

/** The store does not answer, is full, or refuses. `reason` is what it said. */
export class StoreFailed extends Schema.TaggedError<StoreFailed, { readonly brand: unique symbol }>()('StoreFailed', { message: Schema.String, reason: Schema.optionalKey(Schema.Unknown) }) {}
/** A setting names a place where files cannot be kept. */
export class UnknownStore extends Schema.TaggedError<UnknownStore, { readonly brand: unique symbol }>()('UnknownStore', { message: Schema.String }) {}

export interface FileStore {
  readonly name: string;
  readonly put: (key: string, bytes: Uint8Array, type: string) => Effect.Effect<void, StoreFailed>;
  /** Null when there is no such file. */
  readonly get: (key: string) => Effect.Effect<Uint8Array | null, StoreFailed>;
  /** Deleting what is not there is no error. */
  readonly remove: (key: string) => Effect.Effect<void, StoreFailed>;
  /** Everything under a key, for when a brain is deleted. */
  readonly removeAll: (prefix: string) => Effect.Effect<void, StoreFailed>;
}

export interface S3Settings { endpoint?: string | undefined; region?: string | undefined; pathStyle?: boolean | undefined }

/** `s3://<bucket>/<folder>`, or a folder on this computer. */
export const filesFrom = Effect.fn('files.filesFrom')(function* (spec: string, s3: S3Settings = {}) {
  const [, bucket, folder = ''] = /^s3:\/\/([^/]+)\/?(.*?)\/?$/.exec(spec) ?? [];
  if (bucket) return yield* s3Store(bucket, folder, s3);
  if (/^[a-z][a-z0-9+.-]+:\/\//i.test(spec)) return yield* new UnknownStore({ message: `Cannot keep files in "${spec}". Use s3://<bucket>/<folder> or a folder.` });
  return folderStore(resolve(spec));
});

export const storeFailed = (reason: unknown): StoreFailed => new StoreFailed({ message: reason instanceof Error ? reason.message : String(reason), reason });
const attempt = <T>(work: (signal: AbortSignal) => Promise<T>): Effect.Effect<T, StoreFailed> => Effect.tryPromise({ try: work, catch: storeFailed });
/** Keys are made of ids by this code. Checked all the same: a key must never lead out of the store. */
const safe = (key: string): Effect.Effect<string> => (/^[\w-]+(?:\/[\w-]+)*$/.test(key) ? Effect.succeed(key) : Effect.die(new Error('Not a key of this store.')));
const isMissing = (e: StoreFailed): boolean => e.reason instanceof Error && 'code' in e.reason && e.reason.code === 'ENOENT';

function folderStore(root: string): FileStore {
  const at = (key: string) => Effect.map(safe(key), (name) => join(root, name));
  return {
    name: root,
    put: Effect.fn('files.put')(function* (key, bytes) {
      const path = yield* at(key);
      yield* attempt(() => mkdir(dirname(path), { recursive: true, mode: 0o700 }));
      // Whole or not at all, also when the computer stops half way.
      yield* attempt(() => writeFile(`${path}.part`, bytes, { mode: 0o600 }));
      yield* attempt(() => rename(`${path}.part`, path));
    }),
    get: Effect.fn('files.get')(function* (key) {
      const path = yield* at(key);
      return yield* attempt((signal) => readFile(path, { signal })).pipe(Effect.map((b) => new Uint8Array(b)), Effect.catchIf(isMissing, () => Effect.succeed(null)));
    }),
    remove: Effect.fn('files.remove')(function* (key) { const path = yield* at(key); yield* attempt(() => rm(path, { force: true })); }),
    removeAll: Effect.fn('files.removeAll')(function* (prefix) { const path = yield* at(prefix); yield* attempt(() => rm(path, { recursive: true, force: true })); }),
  };
}

/** Who may use the bucket is found the way every AWS tool finds it: from the environment, a profile or the role of the machine. */
const s3Store = Effect.fn('files.s3Store')(function* (Bucket: string, folder: string, { endpoint, region, pathStyle }: S3Settings) {
  // Loaded once, when it is first needed.
  const connected = yield* Effect.cached(attempt(() => import('@aws-sdk/client-s3')).pipe(Effect.map((s3) => ({ s3, client: new s3.S3Client({ region: region ?? 'us-east-1', ...(endpoint ? { endpoint, forcePathStyle: pathStyle ?? true } : {}) }) }))));
  const at = (key: string) => Effect.map(safe(key), (name) => (folder ? `${folder}/${name}` : name));
  const store: FileStore = {
    name: `s3://${Bucket}${folder && `/${folder}`}`,
    put: Effect.fn('files.put')(function* (key, bytes, type) {
      const { s3, client } = yield* connected;
      const Key = yield* at(key);
      yield* attempt((abortSignal) => client.send(new s3.PutObjectCommand({ Bucket, Key, Body: bytes, ContentType: type }), { abortSignal }));
    }),
    get: Effect.fn('files.get')(function* (key) {
      const { s3, client } = yield* connected;
      const Key = yield* at(key);
      return yield* attempt((abortSignal) => client.send(new s3.GetObjectCommand({ Bucket, Key }), { abortSignal })).pipe(
        Effect.flatMap(({ Body }) => (Body ? attempt(() => Body.transformToByteArray()) : Effect.succeed(new Uint8Array()))),
        Effect.catchIf((e) => e.reason instanceof s3.NoSuchKey, () => Effect.succeed(null)));
    }),
    remove: Effect.fn('files.remove')(function* (key) {
      const { s3, client } = yield* connected;
      const Key = yield* at(key);
      yield* attempt((abortSignal) => client.send(new s3.DeleteObjectCommand({ Bucket, Key }), { abortSignal }));
    }),
    removeAll: Effect.fn('files.removeAll')(function* (prefix) {
      const { s3, client } = yield* connected;
      const Prefix = `${yield* at(prefix)}/`;
      for (;;) {
        const { Contents = [] } = yield* attempt((abortSignal) => client.send(new s3.ListObjectsV2Command({ Bucket, Prefix }), { abortSignal }));
        if (!Contents.length) return;
        const { Errors = [] } = yield* attempt((abortSignal) => client.send(new s3.DeleteObjectsCommand({ Bucket, Delete: { Objects: Contents.map(({ Key }) => ({ Key })), Quiet: true } }), { abortSignal }));
        const [first] = Errors;
        if (first) return yield* new StoreFailed({ message: `${Errors.length} files could not be deleted: ${first.Message}` });
      }
    }),
  };
  return store;
});
