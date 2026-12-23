/** Creating an embedded database takes many seconds; loading a copy takes under one. So: once. */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite-pgvector';
import type { TestProject } from 'vitest/node';
import { MIGRATIONS } from '../src/core/schema.js';

declare module 'vitest' { interface ProvidedContext { snapshot: string } }

export default async function setup(project: TestProject) {
  const dir = await mkdtemp(join(tmpdir(), 'agent-brain-test-'));
  const db = await PGlite.create({ extensions: { vector } });
  await db.exec('create table brain_schema_version (version int primary key, at timestamptz not null default now())');
  for (const [i, sql] of MIGRATIONS.entries()) {
    await db.exec(sql);
    await db.query('insert into brain_schema_version (version) values ($1)', [i + 1]);
  }
  const file = join(dir, 'snapshot.tar');
  await writeFile(file, Buffer.from(await (await db.dumpDataDir('none')).arrayBuffer()));
  await db.close();
  project.provide('snapshot', file);
  return () => rm(dir, { recursive: true, force: true });
}
