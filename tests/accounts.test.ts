import { afterAll, beforeAll, expect, it } from 'vitest';
import { addKey, addMember, authenticate, createBrain, listMembers, removeMember } from '../src/core/accounts.js';
import type { Db } from '../src/core/db.js';
import { testDb } from './helpers.js';

let db: Db;
beforeAll(async () => { db = await testDb(); });
afterAll(() => db.close());

it('gives each person their own key to one brain', async () => {
  const { brain, key } = await createBrain(db, { slug: 'emerging-tech', name: 'Emerging Tech' }, 'Mei');
  const bo = await addMember(db, brain.id, 'Bo', 'reader');
  expect(await authenticate(db, key)).toMatchObject({ brain: { slug: 'emerging-tech' }, member: { name: 'Mei', role: 'owner' } });
  expect((await authenticate(db, bo.key)).member).toMatchObject({ name: 'Bo', role: 'reader' });
  const second = await addKey(db, bo.member.id, 'laptop');
  await removeMember(db, brain.id, bo.member.id);
  for (const k of [bo.key, second, 'ab_wrong', undefined]) await expect(authenticate(db, k)).rejects.toThrow(/not valid/);
  expect((await listMembers(db, brain.id)).map((m) => m.name)).toEqual(['Mei']);
});
it('never leaves a brain without an owner, and keeps names unique', async () => {
  const { brain, member } = await createBrain(db, { slug: 'solo', name: 'Solo' }, 'Ann');
  await expect(removeMember(db, brain.id, member.id)).rejects.toThrow(/at least one owner/);
  await expect(createBrain(db, { slug: 'solo', name: 'Again' }, 'Bo')).rejects.toThrow(/already a brain/);
});
it('does not store keys', async () => {
  const { key } = await createBrain(db, { slug: 'secret', name: 'S' }, 'Ann');
  expect(JSON.stringify((await db.admin.query('select * from keys')).rows)).not.toContain(key);
});
it('makes a brain whole or not at all', async () => {
  await expect(createBrain(db, { slug: 'half', name: 'Half' }, '  ')).rejects.toThrow(/needs a name/);
  expect((await createBrain(db, { slug: 'half', name: 'Half' }, 'Ann')).member.name).toBe('Ann');
});
