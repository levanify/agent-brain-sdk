/**
 * One small interface over two ways to run Postgres: a server (`postgres://...`) or embedded in
 * this process with files in a folder. The SQL is the same for both.
 */
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { MIGRATIONS } from './schema.js';

export interface Rows<T> { rows: T[]; count: number }
export interface Sql {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<Rows<T>>;
}
/**
 * Work inside one brain. Only `inBrain` makes one, so a function that takes it cannot be handed the
 * owner's connection, which sees every brain.
 */
export interface BrainSql extends Sql { readonly brainId: string }
export interface Db {
  /** As the database owner: brains, members, tokens, and work that spans brains. */
  admin: Sql;
  adminTx<T>(run: (sql: Sql) => Promise<T>): Promise<T>;
  /**
   * Inside one brain, in a transaction, seeing only that brain's rows. Do not use `admin` inside
   * `run`: the embedded database has a single connection and would wait for itself.
   */
  inBrain<T>(brainId: string, run: (sql: BrainSql) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

interface Script extends Sql { exec(sql: string): Promise<void> }
interface Driver extends Script { tx<T>(run: (sql: Script) => Promise<T>): Promise<T>; close(): Promise<void> }

export interface DbOptions {
  /** Start an embedded in-memory database from a saved copy, which is far quicker than a new one. */
  snapshot?: Blob;
  /** Most connections to a server at once. 5 if not set. */
  pool?: number | undefined;
}
export async function openDb(url: string, { snapshot, pool = 5 }: DbOptions = {}): Promise<Db> {
  const driver = /^postgres(ql)?:\/\//.test(url) ? await server(url, pool) : await embedded(url, snapshot);
  await migrate(driver);
  return {
    admin: driver,
    adminTx: (run) => driver.tx(run),
    inBrain: (brainId, run) => driver.tx(async (sql) => {
      await sql.query(`select set_config('app.brain_id', $1, true)`, [brainId]);
      await sql.exec('set local role agent_brain_app');
      return run({ brainId, query: (text, params) => sql.query(text, params) });
    }),
    close: () => driver.close(),
  };
}

async function migrate(driver: Driver): Promise<void> {
  await driver.tx(async (sql) => {
    // Several containers may start at once; the first one migrates and the rest wait here.
    await sql.query('select pg_advisory_xact_lock(727275)');
    await sql.exec('create table if not exists brain_schema_version (version int primary key, at timestamptz not null default now())');
    const { rows } = await sql.query<{ v: number | null }>('select max(version)::int as v from brain_schema_version');
    const done = rows[0]?.v ?? 0;
    if (done > MIGRATIONS.length) throw new Error(`The database is at version ${done}, newer than this program (${MIGRATIONS.length}). Upgrade agent-brain.`);
    for (let v = done; v < MIGRATIONS.length; v++) {
      await sql.exec(MIGRATIONS[v]!);
      await sql.query('insert into brain_schema_version (version) values ($1)', [v + 1]);
    }
  });
}

async function server(url: string, max: number): Promise<Driver> {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: url, max });
  // An idle connection dropped by the server must not take the process down; the pool replaces it.
  pool.on('error', () => {});
  // The same for one in use: its query fails, and that is where the error is handled.
  pool.on('connect', (c) => { c.on('error', () => {}); });
  const over = (c: { query(t: string, p?: unknown[]): Promise<{ rows: unknown[]; rowCount: number | null }> }): Script => ({
    query: async <T>(text: string, params?: unknown[]) => {
      const r = await c.query(text, params);
      return { rows: r.rows as T[], count: r.rowCount ?? 0 };
    },
    exec: async (sql) => { await c.query(sql); },
  });
  return {
    ...over(pool),
    tx: async (run) => {
      const c = await pool.connect();
      let broken: Error | undefined;
      try {
        await c.query('begin');
        const out = await run(over(c));
        await c.query('commit');
        return out;
      } catch (e) {
        await c.query('rollback').catch((err: Error) => { broken = err; });
        throw e;
      } finally {
        c.release(broken);
      }
    },
    close: () => pool.end(),
  };
}

/** `memory:` keeps nothing on disk; anything else is a folder. */
async function embedded(path: string, snapshot?: Blob): Promise<Driver> {
  const [{ PGlite }, { vector }] = await Promise.all([import('@electric-sql/pglite'), import('@electric-sql/pglite-pgvector')]);
  const inMemory = path === 'memory:';
  const unlock = inMemory ? async () => {} : await lock(resolve(path));
  const db = await PGlite.create({ ...(inMemory ? {} : { dataDir: path }), extensions: { vector }, ...(snapshot ? { loadDataDir: snapshot } : {}) })
    .catch(async (e: unknown) => { await unlock(); throw e; });
  type Client = { query(t: string, p?: unknown[]): Promise<{ rows: unknown[]; affectedRows?: number }>; exec(t: string): Promise<unknown> };
  const over = (c: Client): Script => ({
    query: async <T>(text: string, params?: unknown[]) => {
      const r = await c.query(text, params);
      return { rows: r.rows as T[], count: r.rows.length || (r.affectedRows ?? 0) };
    },
    exec: async (sql) => { await c.exec(sql); },
  });
  return {
    ...over(db),
    tx: (run) => db.transaction((c) => run(over(c))),
    close: async () => { await db.close(); await unlock(); },
  };
}

/** Folders this process has open. */
const held = new Set<string>();

/**
 * SQLite locks the file with the operating system. So it ends with its process, however that ends, and holds between containers
 * that share a volume. Process numbers do not: the server of each container has the same one. The file stays, because without it
 * two processes could lock two files of one name.
 */
function exclusive(file: string): () => void {
  const lock = new DatabaseSync(file);
  try { lock.exec('begin exclusive'); } catch (e) {
    lock.close();
    if ((e as { errcode?: number }).errcode !== 5) throw e; // 5 is SQLITE_BUSY
    throw new Error(`The database in ${dirname(file)} is in use by another process. Stop that server first, or use a Postgres server to share it.`, { cause: e });
  }
  return () => lock.close();
}

/** Two processes writing one embedded database would destroy it. */
async function lock(path: string): Promise<() => Promise<void>> {
  await mkdir(path, { recursive: true });
  const free = exclusive(join(path, 'agent-brain.lock.db'));
  try {
    const unmark = await mark(path);
    return async () => { await unmark(); free(); };
  } catch (e) { free(); throw e; }
}
/** The lock of 0.5.0 and earlier, which can still be running. */
async function mark(path: string): Promise<() => Promise<void>> {
  const file = join(path, 'agent-brain.lock');
  for (;;) {
    try {
      await writeFile(file, String(process.pid), { flag: 'wx' });
      held.add(path);
      return async () => { held.delete(path); await rm(file, { force: true }); };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      const pid = Number(await readFile(file, 'utf8').catch(() => ''));
      // A restarted container gets the same process number as the one that was killed.
      const inUse = pid === process.pid ? held.has(path) : pid > 0 && alive(pid);
      if (inUse) throw new Error(`The database in ${path} is in use by process ${pid}. Stop that server first, or use a Postgres server to share it.`, { cause: e });
      await rm(file, { force: true });
    }
  }
}
function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; }
}
