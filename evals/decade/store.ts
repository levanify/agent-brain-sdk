import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { Brain, createBrain, openDb } from '../../src/index.js';
import { bench } from '../bench.js';
import { hash } from '../scorecard/suites.js';
import { bulk } from '../portfolio/load.js';
import { batches, documents, events, fileKey } from './archive.js';
import { questions, type Key } from './questions.js';
import { brief } from './contract.js';

export type Study = { brief?: string; brain: string; fingerprint: string; keys: Key[]; split: 'dev' | 'test'; seed: string };
export const check = (s?: string) => {
  if (!s || !/^[a-zA-Z0-9_-]{1,60}$/.test(s)) throw new Error('Use a simple run name');
  return s;
};
export const directory = (name: string) => new URL('runs/' + check(name) + '/', import.meta.url);
export const write = async (dir: URL, name: string, item: unknown) =>
  writeFile(new URL(name + '.json', dir), JSON.stringify(item, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
export const get = async <T>(dir: URL, name: string): Promise<T> =>
  JSON.parse(await readFile(new URL(name + '.json', dir), 'utf8')) as T;
export function connect(dir: URL) {
  if (process.env.AGENT_BRAIN_EMBED) throw new Error('Unset AGENT_BRAIN_EMBED');
  return openDb(process.env.DECADE_DB || decodeURIComponent(new URL('db', dir).pathname));
}

export async function initialize(name: string, split: Study['split']) {
  const dir = directory(name);
  const seed = process.env.DECADE_SEED || randomBytes(24).toString('hex');
  const source = events(seed),
    all = documents(source, seed),
    keys = questions(source, seed);
  const primary = new Set(source.flatMap((c) => batches.map((b) => fileKey(c, b))));
  const opaque = (key: string) => hash([seed, key]).slice(0, 24);
  const material = all.map((d) => ({
    ...d,
    key: opaque(d.key),
    ...(d.attachedTo ? { attachedTo: opaque(d.attachedTo) } : {}),
  }));
  const prompts = keys.map((k) => k.question);
  const fingerprint = hash({ material, prompts, brief });
  await mkdir(new URL('runs/', import.meta.url), { recursive: true, mode: 0o700 });
  await mkdir(dir, { mode: 0o700 });
  const db = await connect(dir);
  try {
    const domains = ['aster.example'];
    const caller = await createBrain(db, bench, { name: 'Aster Bridge ' + name, domains });
    const b = new Brain(db, { organiser: null, embedder: null }, caller);
    const ids = new Map<string, string>();
    const background = [];
    for (const [i, d] of material.entries()) {
      const key = all[i]!.key;
      if (primary.has(key) || key.endsWith('/mail')) {
        const result = await b.feed(d);
        if (!result.id || result.status !== 'added') throw new Error('Unexpected duplicate ' + key);
        ids.set(key, result.id);
      } else background.push(d);
    }
    await bulk(db, caller.brain.id, background, domains);
    await db.admin.query('analyze sources');
    const inventory = await b.every({ metadataOnly: true, limit: 1 });
    if (inventory.total !== 10000 || inventory.missing.length) throw new Error('Incomplete fixture');
    for (const k of keys)
      k.required = k.required.map((label) => {
        const id = ids.get(label);
        if (!id) throw new Error('Unknown reference');
        return id;
      });
    await write(dir, 'operator', { brain: caller.brain.id, fingerprint, keys, split, seed } satisfies Study);
    await write(dir, 'questions', { brief, fingerprint, prompts });
    await writeFile(new URL('archive.jsonl', dir), material.map((d) => JSON.stringify(d)).join('\n') + '\n', {
      mode: 0o600,
      flag: 'wx',
    });
    console.log({ name, split, fingerprint, originals: inventory.total, standard: ids.size, questions: prompts.length });
  } finally {
    await db.close();
  }
}
