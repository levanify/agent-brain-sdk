import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { Brain, createBrain } from '../../src/index.js';
import { bench } from '../bench.js';
import { hash } from '../scorecard/suites.js';
import { check, connect, directory, write, type Study } from '../decade/store.js';
import { institution, mandate } from './casebook.js';
const name = check(process.argv[2]),
  dir = directory(name);
const seed = process.env.MERIDIAN_SEED || randomBytes(24).toString('hex');
const { documents, cases } = institution(seed);
const prompts = cases.map((c) => c.question),
  fingerprint = hash({ documents, prompts, mandate });
await mkdir(new URL('..', dir), { recursive: true, mode: 0o700 });
await mkdir(dir, { mode: 0o700 });
const db = await connect(dir);
try {
  const caller = await createBrain(db, bench, { name: 'Straits Meridian ' + name, domains: ['straits.example'] });
  const b = new Brain(db, { organiser: null, embedder: null }, caller);
  const lookup = new Map<string, string>();
  for (const d of documents) {
    const result = await b.feed(d);
    if (!result.id || result.status !== 'added') throw new Error('Document rejected ' + d.title);
    lookup.set(d.key, result.id);
  }
  const inventory = await b.every({ metadataOnly: true, limit: 1 });
  if (inventory.total !== documents.length || inventory.missing.length) throw new Error('Missing records');
  const keys = cases.map((c) => ({
    ...c,
    required: c.required.map((k) => {
      const id = lookup.get(k);
      if (!id) throw new Error('Invalid source');
      return id;
    }),
  }));
  const split = 'dev';
  await write(dir, 'operator', { brief: mandate, seed, fingerprint, brain: caller.brain.id, keys, split } satisfies Study);
  await write(dir, 'answer-key', {
    seed,
    fingerprint,
    keys: cases,
    archiveKeysBySource: Object.fromEntries([...lookup].map(([k, v]) => [v, k])),
  });
  await write(dir, 'questions', { brief: mandate, fingerprint, prompts });
  await writeFile(new URL('archive.jsonl', dir), documents.map((d) => JSON.stringify(d)).join('\n') + '\n', {
    mode: 0o600,
    flag: 'wx',
  });
  console.log({ name, questions: keys.length, originals: documents.length, fingerprint });
} finally {
  await db.close();
}
