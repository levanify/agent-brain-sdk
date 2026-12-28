/** Remap per-brain IDs to portable archive keys after evaluation. For operators only. */
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { hash } from '../scorecard/suites.js';
import { events } from './archive.js';
import { questions } from './questions.js';
import { check, directory, get, write, type Study } from './store.js';

const dir = directory(check(process.argv[2]));
const { keys, seed, fingerprint, split } = await get<Study>(dir, 'operator');
const portable = questions(events(seed), seed);
const archive = (await readFile(new URL('archive.jsonl', dir), 'utf8'))
  .trimEnd()
  .split('\n')
  .map((row) => (JSON.parse(row) as { key: string }).key);
const actual = new Set(archive);
equal(actual.size, 10000);
const lookup = new Map<string, string>();
for (const [i, row] of portable.entries()) {
  const original = keys[i]!;
  deepStrictEqual(original.question, row.question);
  deepStrictEqual(original.expected, row.expected);
  equal(row.required.length, original.required.length);
  row.required = row.required.map((label, j) => {
    const key = hash([seed, label]).slice(0, 24);
    ok(actual.has(key));
    const id = original.required[j]!;
    if (lookup.has(id)) equal(key, lookup.get(id));
    lookup.set(id, key);
    return key;
  });
}
equal(new Set(lookup.values()).size, lookup.size);
await write(dir, 'answer-key', {
  fingerprint,
  split,
  seed,
  keys: portable,
  archiveKeysBySource: Object.fromEntries(lookup),
});
