/** Distributable normalized FeedInput records without answers or payroll. */
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';
import { root } from './paths.js';
import { questions } from './questions.js';
import { world, background } from './world.js';

const { seed } = JSON.parse(await readFile(new URL('key.json', root), 'utf8')) as { seed: string };
const { fingerprint, full } = JSON.parse(await readFile(new URL('manifest.json', root), 'utf8')) as {
  fingerprint: string;
  full: boolean;
};
const funds = world(seed).slice(0, full ? 10 : 2);
const digest = createHash('sha256');
function* records() {
  for (const f of funds) yield* f.records;
  yield* background(seed, funds, full);
}
function* lines() {
  for (const d of records()) {
    const line = JSON.stringify(d) + '\n';
    digest.update(line);
    yield line;
  }
  if (digest.digest('hex') !== fingerprint) throw new Error('Different corpus');
}
await pipeline(lines(), createGzip(), createWriteStream(new URL('corpus.jsonl.gz', root), { flags: 'wx' }));
await writeFile(
  new URL('questions.json', root),
  JSON.stringify(
    funds.map((f, i) => ({ fund: f.name, split: i < funds.length / 2 ? 'dev' : 'test', question: questions(f.name) })),
    null,
    2,
  ),
  { flag: 'wx' },
);
console.log(fingerprint);
