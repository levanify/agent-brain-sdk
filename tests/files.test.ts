/** The same promises from every store. An S3 one is asked too with AGENT_BRAIN_TEST_S3=s3://<bucket> AGENT_BRAIN_TEST_S3_ENDPOINT=http://... and the usual AWS keys. */
import { randomBytes } from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { filesFrom } from '../src/core/files.js';

const folder = await mkdtemp(join(tmpdir(), 'brain-files-'));
afterAll(() => rm(folder, { recursive: true, force: true }));
const s3 = process.env.AGENT_BRAIN_TEST_S3;
const stores = [['a folder', filesFrom(folder)] as const, ...(s3 ? [['S3', filesFrom(`${s3}/test-${randomBytes(4).toString('hex')}`, { endpoint: process.env.AGENT_BRAIN_TEST_S3_ENDPOINT })] as const] : [])];

describe.each(stores)('%s', (_, store) => {
  it('gives back what it was given, and says when there is nothing', async () => {
    const bytes = new Uint8Array(randomBytes(6_000_000));
    await store.put('b1/s_1', bytes, 'application/pdf');
    expect(Buffer.compare((await store.get('b1/s_1'))!, bytes)).toBe(0);
    expect(await store.get('b1/s_2')).toBeNull();
    await store.put('b1/s_1', new Uint8Array(), 'text/plain');
    expect(await store.get('b1/s_1')).toHaveLength(0);
  });
  it('forgets one file, or all of a brain and no other', async () => {
    for (const key of ['b2/s_1', 'b2/s_2', 'b22/s_1']) await store.put(key, new Uint8Array([1]), 'text/plain');
    await store.remove('b2/s_1');
    await store.remove('b2/s_1');
    expect([await store.get('b2/s_1'), await store.get('b2/s_2')]).toEqual([null, new Uint8Array([1])]);
    await store.removeAll('b2');
    await store.removeAll('b2');
    expect([await store.get('b2/s_2'), await store.get('b22/s_1')]).toEqual([null, new Uint8Array([1])]);
  });
  it('is never led out of itself', async () => {
    await expect((async () => store.get('../secret'))()).rejects.toThrow(/Not a key/);
  });
});
it('leaves no half files in the folder, and knows which places it cannot use', async () => {
  expect((await readdir(folder, { recursive: true })).filter((f) => f.endsWith('.part'))).toEqual([]);
  expect(() => filesFrom('ftp://x/y')).toThrow(/Cannot keep files/);
});
