import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { openDb, type Db } from '../src/core/db.js';
import { testDb } from './helpers.js';

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
let db: Db;
beforeAll(async () => {
  db = await testDb();
  await db.admin.query(`insert into brains (id, slug, name) values ($1, 'a', 'A'), ($2, 'b', 'B')`, [A, B]);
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
it('keeps members and keys out of reach of work inside a brain', async () => {
  await expect(db.inBrain(A, (sql) => sql.query('select * from keys'))).rejects.toThrow(/permission denied/);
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
