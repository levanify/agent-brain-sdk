/** Rules that hold the design together and that neither the compiler nor the linter can see. The message says what to do instead. */
import { readdir, readFile } from 'node:fs/promises';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { Db } from '../src/index.js';
import { MIGRATIONS } from '../src/schema.js';
import { sha } from '../src/rules/text.js';
import { tools } from '../src/actions/tools.js';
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
  const released = ['5879696cfac7e6f0', '3756f45ba43303d3', 'ec5d5c0a96fa1c56', '39b0882d8822e5b1', 'b8bf64b052fbfefc', 'acec267c80382479', 'f70abd01077cc5a9', 'fd54d0414174ee9d', '3c58e42cbc64a59d', 'f2a6d521343cc46c', 'bc3e1f64723694e0', '3161b1e04976f9ed', '6832575b9a58fe9c', 'dbeed8238da086e2'];
  expect(MIGRATIONS.map((m) => sha(m).slice(0, 16)), 'Never change one that a release had: add a new migration at the end, and its hash here.').toEqual(released);
});

it('keeps the rows of one brain from another in every table that has a brain', async () => {
  const { rows } = await db.admin.query<{ name: string }>(
    `select c.relname as name from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'brain_id' join pg_namespace n on n.oid = c.relnamespace
      where c.relkind = 'r' and n.nspname = 'public' and not (c.relrowsecurity and exists (select 1 from pg_policy p where p.polrelid = c.oid))`);
  // Shares and tickets are read before it is known which brain is asked, and are out of reach of work inside one.
  expect(rows.map((r) => r.name), 'Add the table to BRAIN_TABLES in schema.ts, in a new migration.').toEqual(['shares', 'tickets']);
  for (const table of ['shares', 'tickets']) expect((await db.admin.query<{ may: boolean }>(`select has_table_privilege('agent_brain_app', $1, 'select') as may`, [table])).rows).toEqual([{ may: false }]);
});

it('asks several at once in one place, where a failure of one does not end the others that are paid for', async () => {
  // A program that is started may take only so long, and so may one answer of a model.
  const single = new Set(['src/core/together.ts', 'src/core/models.ts']);
  const atOnce = (await having('src/core/', /concurrency: (?!1\b)|\bEffect\.(?:race\w*|fork\w*|timeout\w*|partition|validate)\(|\bFiberSet\b/)).filter((file) => !single.has(file));
  expect(atOnce, 'Use `each` or `untilOneFails` of core/together.ts, and `paidFor` for the wait itself.').toEqual([]);
});

it('uses the connection that sees every brain in few places', async () => {
  // Work inside a brain asks for `InBrain`. These ask for the whole database: who may open what, and what waits in every brain.
  expect(await having('src/', /yield\* Database\b|\(Database,/), 'Use InBrain: it sees one brain only.').toEqual(['src/core/access.ts', 'src/core/brain.ts', 'src/core/db.ts', 'src/core/organise.ts', 'src/core/overview.ts', 'src/core/upkeep.ts', 'src/promises.ts']);
});

it('makes the brains of a server in one place, which tells Agent Access what agents do with them', async () => {
  const made = (await code('src/')).flatMap(({ file, text }) => (text.match(/\bbrainFor\(/g) ?? []).map(() => file)).sort();
  expect(made, 'Use enterBrain in entering.ts. Upkeep makes its own, because nobody asks for it. In brain.ts it is made, and programs with promises make their own.').toEqual(['src/actions/entering.ts', 'src/core/brain.ts', 'src/core/upkeep.ts', 'src/promises.ts']);
});

it('reads settings in one place', async () => {
  expect(await having('src/', /process\.env/), 'Add the setting to config.ts and pass it in.').toEqual(['src/config.ts']);
});

it('never turns text into markup in the dashboard', async () => {
  expect(await having('web/', /\b(?:innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b/), 'Use h() from dom.ts: what was fed is always text.').toEqual([]);
});

it('writes each table in as few files as it does now, so that a rule about it stands in one place', async () => {
  const writers: Record<string, string[]> = {};
  for (const { file, text } of await code('src/core/')) {
    if (/\/(?:schema|db)\.ts$/.test(file)) continue;
    for (const [, table] of text.matchAll(/\b(?:insert into|update|delete from) ([a-z_]+)(?= (?:as [a-z]+ |[a-z] )?(?:\(|set\b|where\b|using\b))/g)) if (table && table !== 'set') (writers[table] ??= []).push(file.slice('src/core/'.length, -3));
  }
  expect(Object.fromEntries(Object.entries(writers).map(([t, files]) => [t, [...new Set(files)].sort()])), 'Call the module that owns the table. If another really has to write it, say so here.').toEqual(WRITERS);
  expect(await having('src/server/', /\b(?:insert into|delete from|update [a-z_]+ set)\b/), 'The server goes through Brain.').toEqual([]);
  expect(await having('src/actions/', /\b(?:insert into|delete from|update [a-z_]+ set)\b/), 'Actions go through Brain.').toEqual([]);
});
it('needs nothing of its tests or evals to run', async () => {
  expect(await having('src/', /['"`](?:\.\.\/)+(?:tests|evals)\//), 'Move what both need into src.').toEqual([]);
});

it('offers agents no way to approve, erase or share', () => {
  expect(tools.map(({ name }) => name), 'An agent reads mail written by strangers. Each tool also costs tokens in every conversation. See docs/design.md.').toEqual(['search', 'entities', 'open', 'related', 'feed', 'feeding_plan', 'correct']);
});

/** Which files of src/core write each table. */
const WRITERS: Record<string, string[]> = {
  attachments: ['feed'],
  audit: ['audit'],
  brains: ['access', 'brain', 'organise'],
  claim_entities: ['claims'],
  claims: ['claims', 'correct'],
  entities: ['claims', 'entities', 'labeller'],
  evidence: ['claims', 'feed'],
  gaps: ['feeding'],
  labels: ['labeller', 'labels'],
  left_out: ['policy'],
  loose_files: ['feed', 'intake'],
  merges: ['entities', 'feed', 'review'],
  model_usage: ['usage'],
  names: ['entities', 'labeller'],
  passages: ['feed'],
  people: ['audit'],
  policies: ['policy'],
  rules: ['feeding'],
  shares: ['access'],
  skills: ['feed', 'skills'],
  source_parts: ['feed'],
  source_words: ['feed'],
  sources: ['correct', 'feed', 'intake', 'labeller', 'labels', 'record'],
  terms: ['access', 'labeller', 'labels', 'record', 'review', 'terms'],
  tickets: ['access'],
  tombstones: ['feed'],
};
