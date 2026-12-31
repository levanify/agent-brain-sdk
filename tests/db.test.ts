import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite-pgvector';
import { openDb, type Db } from '../src/core/db.js';
import { MIGRATIONS } from '../src/core/schema.js';
import { search } from '../src/core/search.js';
import { toVector, wordNumber, wordPrefix, words } from '../src/core/text.js';
import { SearchInput } from '../src/types.js';
import { testDb } from './helpers.js';
import { run } from './pooler.js';

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
let db: Db;
beforeAll(async () => {
  db = await testDb();
  await db.admin.query(`insert into brains (id, name) values ($1, 'A'), ($2, 'B')`, [A, B]);
  await db.inBrain(A, (sql) => sql.query(`insert into entities (brain_id, id, type, name) values ($1, 'e_1', 'person', 'Ann')`, [A]));
});
afterAll(() => db.close());

it('hides one brain from another even when a query forgets to filter', async () => {
  expect((await db.inBrain(A, (sql) => sql.query('select * from entities'))).count).toBe(1);
  expect((await db.inBrain(B, (sql) => sql.query('select * from entities'))).count).toBe(0);
});
it('refuses to write into another brain', async () => {
  await expect(db.inBrain(B, (sql) => sql.query(`insert into entities (brain_id, id, type, name) values ($1, 'e_2', 'person', 'Bo')`, [A]))).rejects.toThrow(/row-level security/);
});
it('keeps whom a brain is shared with out of reach of work inside a brain', async () => {
  await expect(db.inBrain(A, (sql) => sql.query('select * from shares'))).rejects.toThrow(/permission denied/);
});
it('lets one process open a folder, and recovers a lock left by one that was killed', async () => {
  const dir = join(await mkdtemp(join(tmpdir(), 'brain-db-')), 'data');
  const first = await openDb(dir);
  await expect(openDb(dir)).rejects.toThrow(/in use by process/);
  await first.close();
  // The process number a restarted container gets again, and one that no longer exists.
  for (const pid of [process.pid, 99_999_999]) {
    await writeFile(join(dir, 'agent-brain.lock'), String(pid));
    await (await openDb(dir)).close();
  }
}, 90_000);
it('keeps what an older database holds searchable after an upgrade, but not replaced versions', async () => {
  const dir = join(await mkdtemp(join(tmpdir(), 'brain-up-')), 'data');
  const old = await PGlite.create(dir, { extensions: { vector } });
  await old.exec(`create table brain_schema_version (version int primary key, at timestamptz not null default now()); ${MIGRATIONS[0]!}; insert into brain_schema_version (version) values (1)`);
  await old.query(`insert into brains (id, slug, name) values ($1, 'a', 'A')`, [A]);
  for (const [id, text, replacedBy] of [['s_2', 'The crane permit is due in May. No permit, no crane, no permit.', null], ['s_1', 'The crane permit is due in March.', 's_2']] as const) {
    await old.query(`insert into sources (brain_id, id, key, kind, title, at, text, text_hash, trust, replaced_by, version) values ($1, $2, 'k', 'document', 'Permit', now(), $3, $2, 2, $4, $5)`, [A, id, text, replacedBy, replacedBy ? 1 : 2]);
    const { vector: terms, length } = toVector(wordPrefix(A), text);
    if (!replacedBy) await old.query(`insert into passages (brain_id, source_id, n, id, heading, text, terms, length) values ($1, $2, 0, $3, '', $4, $5::tsvector, $6)`, [A, id, `${id}#0`, text, terms, length]);
  }
  await old.close();
  const now = await openDb(dir);
  const found = await now.inBrain(A, (sql) => search(sql, SearchInput.parse({ query: 'crane permit' }), null, null));
  expect(found.passages.map((p) => p.sourceId)).toEqual(['s_2']);
  // The migration counts words in SQL and feeding counts them in code. Both must write the same.
  const { rows } = await now.admin.query<{ n: number; c: number }>('select unnest(words) as n, get_byte(counts, generate_subscripts(words, 1) - 1) as c from source_words');
  expect(new Map(rows.map((r) => [r.n, r.c]))).toEqual(new Map(['crane', 'permit', 'due', 'may'].map((w) => [wordNumber(words(w)[0]!), { crane: 2, permit: 3 }[w] ?? 1])));
  await now.close();
}, 90_000);

const server = process.env.AGENT_BRAIN_TEST_DB;
it.runIf(server)('a connection that is lost in the middle of the work fails that work only', async () => {
  const work = db.inBrain(A, async (sql) => {
    const { pid } = (await sql.query<{ pid: number }>('select pg_backend_pid() as pid')).rows[0]!;
    await run(server!, `select pg_terminate_backend(${pid})`);
    // An 'error' event that nobody listens to would end the process here, and the tests with it.
    await new Promise((later) => { setTimeout(later, 100); });
    return sql.query('select 1');
  });
  await expect(work).rejects.toThrow();
  expect((await db.inBrain(A, (sql) => sql.query('select * from entities'))).count).toBe(1);
});
