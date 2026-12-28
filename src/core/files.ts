/** Where the originals are kept, byte for byte: a folder, or any S3-compatible store. The database holds what they say. */
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

export interface FileStore {
  name: string;
  put(key: string, bytes: Uint8Array, type: string): Promise<void>;
  /** Null when there is no such file. */
  get(key: string): Promise<Uint8Array | null>;
  /** Deleting what is not there is no error. */
  remove(key: string): Promise<void>;
  /** Everything under a key, for when a brain is deleted. */
  removeAll(prefix: string): Promise<void>;
}

export interface S3Settings { endpoint?: string | undefined; region?: string | undefined; pathStyle?: boolean | undefined }

/** `s3://<bucket>/<folder>`, or a folder on this computer. */
export function filesFrom(spec: string, s3: S3Settings = {}): FileStore {
  const [, bucket, folder = ''] = /^s3:\/\/([^/]+)\/?(.*?)\/?$/.exec(spec) ?? [];
  if (bucket) return s3Store(bucket, folder, s3);
  if (/^[a-z][a-z0-9+.-]+:\/\//i.test(spec)) throw new Error(`Cannot keep files in "${spec}". Use s3://<bucket>/<folder> or a folder.`);
  return folderStore(resolve(spec));
}

/** Keys are made of ids by this code. Checked all the same: a key must never lead out of the store. */
const safe = (key: string): string => { if (!/^[\w-]+(?:\/[\w-]+)*$/.test(key)) throw new Error('Not a key of this store.'); return key; };

function folderStore(root: string): FileStore {
  const at = (key: string) => join(root, safe(key));
  return {
    name: root,
    async put(key, bytes) {
      await mkdir(dirname(at(key)), { recursive: true, mode: 0o700 });
      // Whole or not at all, also when the computer stops half way.
      await writeFile(`${at(key)}.part`, bytes, { mode: 0o600 });
      await rename(`${at(key)}.part`, at(key));
    },
    get: async (key) => readFile(at(key)).then((b) => new Uint8Array(b), (e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; }),
    remove: (key) => rm(at(key), { force: true }),
    removeAll: (prefix) => rm(at(prefix), { recursive: true, force: true }),
  };
}

/** Who may use the bucket is found the way every AWS tool finds it: from the environment, a profile or the role of the machine. */
function s3Store(Bucket: string, folder: string, { endpoint, region, pathStyle }: S3Settings): FileStore {
  const load = import('@aws-sdk/client-s3');
  const client = load.then(({ S3Client }) => new S3Client({ region: region ?? 'us-east-1', ...(endpoint ? { endpoint, forcePathStyle: pathStyle ?? true } : {}) }));
  load.catch(() => {});
  const at = (key: string) => (folder ? `${folder}/${safe(key)}` : safe(key));
  return {
    name: `s3://${Bucket}${folder && `/${folder}`}`,
    async put(key, bytes, type) { const { PutObjectCommand } = await load; await (await client).send(new PutObjectCommand({ Bucket, Key: at(key), Body: bytes, ContentType: type })); },
    async get(key) {
      const { GetObjectCommand, NoSuchKey } = await load;
      try { return await (await (await client).send(new GetObjectCommand({ Bucket, Key: at(key) }))).Body!.transformToByteArray(); } catch (e) { if (e instanceof NoSuchKey) return null; throw e; }
    },
    async remove(key) { const { DeleteObjectCommand } = await load; await (await client).send(new DeleteObjectCommand({ Bucket, Key: at(key) })); },
    async removeAll(prefix) {
      const { DeleteObjectsCommand, ListObjectsV2Command } = await load;
      for (;;) {
        const { Contents = [] } = await (await client).send(new ListObjectsV2Command({ Bucket, Prefix: `${at(prefix)}/` }));
        if (!Contents.length) return;
        const { Errors = [] } = await (await client).send(new DeleteObjectsCommand({ Bucket, Delete: { Objects: Contents.map(({ Key }) => ({ Key })), Quiet: true } }));
        if (Errors.length) throw new Error(`${Errors.length} files could not be deleted: ${Errors[0]!.Message}`);
      }
    },
  };
}
