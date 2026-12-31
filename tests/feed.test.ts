import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/index.js';
import { erase, feed } from './inside.js';
import { trustOf } from '../src/rules/trust.js';
import { TRUST } from '../src/types.js';
import type { FeedInput } from '../src/index.js';
import { testDb } from './helpers.js';

const A = '00000000-0000-4000-8000-00000000000a';
let db: Db;
const ctx = { brainId: A, memberId: null, domains: ['acme.example'] };
const give = (input: FeedInput) => db.inBrain(A, (sql) => feed(sql, ctx, input));
const count = async (table: string) => (await db.inBrain(A, (sql) => sql.query(`select 1 from ${table}`))).count;
beforeAll(async () => {
  db = await testDb();
  await db.admin.query(`insert into brains (id, name) values ($1, 'A')`, [A]);
});
afterAll(() => db.close());

describe('feeding', () => {
  it('takes the same thing once, and a changed one as a new version', async () => {
    const first = await give({ key: 'doc:1', title: 'Plan', text: 'Version one.' });
    expect(first.status).toBe('added');
    expect(await give({ key: 'doc:1', title: 'Plan', text: 'Version one.' })).toEqual({ id: first.id, status: 'unchanged', key: 'doc:1' });
    expect(await give({ key: 'elsewhere:9', title: 'Plan', text: 'Version one.' })).toEqual({ id: first.id, status: 'unchanged', key: 'doc:1' });
    const second = await give({ key: 'doc:1', title: 'Plan', text: 'Version two.' });
    expect(second.status).toBe('updated');
    const found = await db.inBrain(A, (sql) => sql.query<{ source_id: string }>('select source_id from passages'));
    expect(found.rows.map((r) => r.source_id)).toEqual([second.id]);
  });
  it('erases every version and refuses to take it back', async () => {
    const { id } = await give({ key: 'doc:1', title: 'Plan', text: 'Version two.' });
    const gone = await db.inBrain(A, (sql) => erase(sql, id!));
    expect(gone.sources).toHaveLength(2);
    expect(await count('sources')).toBe(0);
    expect(await count('passages')).toBe(0);
    expect((await give({ key: 'doc:1', title: 'Plan', text: 'Version three.' })).status).toBe('erased');
  });
});

describe('trust', () => {
  const domains = ['acme.example'];
  it('comes from the address, not from who feeds it', () => {
    expect(trustOf({ kind: 'email', author: 'Mei <mei@acme.example>', external: false }, domains)).toBe(TRUST.internal);
    expect(trustOf({ kind: 'email', author: 'Mei <mei@uk.acme.example>', external: false }, domains)).toBe(TRUST.internal);
    expect(trustOf({ kind: 'email', author: 'Pat <pat@vendor.example>', external: false }, domains)).toBe(TRUST.external);
  });
  it('is not fooled by a lookalike address or name', () => {
    expect(trustOf({ kind: 'email', author: 'x <x@notacme.example>', external: false }, domains)).toBe(TRUST.external);
    expect(trustOf({ kind: 'email', author: 'x <x@acme.example.evil.example>', external: false }, domains)).toBe(TRUST.external);
    expect(trustOf({ kind: 'email', author: '"mei@acme.example" <x@evil.example>', external: false }, domains)).toBe(TRUST.external);
    expect(trustOf({ kind: 'email', author: 'no address', external: false }, domains)).toBe(TRUST.external);
  });
  it('can be lowered by the feeder', () => expect(trustOf({ kind: 'document', external: true }, [])).toBe(TRUST.external));
});

it('keeps two emails apart that say the same words', async () => {
  const one = await give({ key: 'mail:a@x', kind: 'email', title: 'Re: Budget', text: 'Approved.', author: 'Mei <mei@acme.example>' });
  const two = await give({ key: 'mail:b@x', kind: 'email', title: 'Re: Budget', text: 'Approved.', author: 'Arjun <arjun@acme.example>' });
  expect([one.status, two.status]).toEqual(['added', 'added']);
});
