/** Save per-question relevance ranks without redistributing any article, question or answer text. */
import { readFile, writeFile } from 'node:fs/promises';
import type { Run } from './metrics.js';

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error('archive.ts RUN.json NEW_REFERENCE.json');
const { version, suite, split, fingerprint, revision, node, rows } =
  JSON.parse(await readFile(input, 'utf8')) as Run & { revision: string; node: string };
if (split !== 'dev') throw new Error('Only archive development results');
const ranks = Object.fromEntries(rows.map(({ id, weak, ranked, gold }) =>
  [id, { weak, positions: gold.map(key => ranked.indexOf(key) + 1) }]));
await writeFile(output, JSON.stringify({ version, suite, split, fingerprint, revision, node, ranks }) + '\n', { flag: 'wx' });
