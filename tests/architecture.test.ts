/** Rules that hold the design together and that neither the compiler nor the linter can see. The message says what to do instead. */
import { readdir, readFile } from 'node:fs/promises';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { Db } from '../src/core/db.js';
import { MIGRATIONS } from '../src/core/schema.js';
import { sha } from '../src/core/text.js';
import { testDb } from './helpers.js';

let db: Db;
beforeAll(async () => { db = await testDb(); });
afterAll(() => db.close());

const root = new URL('../', import.meta.url);
async function code(folder: string): Promise<{ file: string; text: string }[]> {
  const names = (await readdir(new URL(folder, root), { recursive: true })).filter((f) => /\.(ts|js)$/.test(f));
  return Promise.all(names.map(async (f) => ({ file: `${folder}${f}`, text: await readFile(new URL(`${folder}${f}`, root), 'utf8') })));
}
const having = async (folder: string, pattern: RegExp) => (await code(folder)).filter((f) => pattern.test(f.text)).map((f) => f.file).sort();

it('never changes a migration that has been released: databases that ran it would not get the change', () => {
  const released = ['5879696cfac7e6f0', '3756f45ba43303d3', 'ec5d5c0a96fa1c56', '39b0882d8822e5b1'];
  expect(MIGRATIONS.slice(0, released.length).map((m) => sha(m).slice(0, 16)), 'Add a new migration at the end instead. Once it is released, add its hash here.').toEqual(released);
});

it('keeps the rows of one brain from another in every table that has a brain', async () => {
  const { rows } = await db.admin.query<{ name: string }>(
    `select c.relname as name from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'brain_id' join pg_namespace n on n.oid = c.relnamespace
      where c.relkind = 'r' and n.nspname = 'public' and not (c.relrowsecurity and exists (select 1 from pg_policy p where p.polrelid = c.oid))`);
  // Shares and tickets are read before it is known which brain is asked, and are out of reach of work inside one.
  expect(rows.map((r) => r.name), 'Add the table to BRAIN_TABLES in schema.ts, in a new migration.').toEqual(['shares', 'tickets']);
  for (const table of ['shares', 'tickets']) expect((await db.admin.query<{ may: boolean }>(`select has_table_privilege('agent_brain_app', $1, 'select') as may`, [table])).rows).toEqual([{ may: false }]);
});

it('uses the connection that sees every brain in few places', async () => {
  expect(await having('src/', /\.admin\b|adminTx/), 'Use db.inBrain: it sees one brain only.').toEqual(['src/core/access.ts', 'src/core/brain.ts', 'src/core/db.ts', 'src/core/organise.ts', 'src/server/http.ts', 'src/server/worker.ts']);
});

it('reads settings in one place', async () => {
  expect(await having('src/', /process\.env/), 'Add the setting to config.ts and pass it in.').toEqual(['src/config.ts', 'src/core/models.ts']);
});

it('never turns text into markup in the dashboard', async () => {
  expect(await having('web/', /\b(?:innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b/), 'Use h() from dom.js: what was fed is always text.').toEqual([]);
});

it('offers agents no way to approve, erase or share', async () => {
  const tools = [...(await readFile(new URL('src/server/mcp.ts', root), 'utf8')).matchAll(/registerTool\('([^']+)'/g)].map((m) => m[1]);
  expect(tools, 'An agent reads mail written by strangers. Each tool also costs tokens in every conversation. See docs/design.md.').toEqual(['search', 'entities', 'open', 'related', 'feed', 'feeding_plan', 'correct']);
});
