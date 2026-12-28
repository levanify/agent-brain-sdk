/**
 * Is what people really send read and found? Feeds the files that make.py makes and looks for the word that only each one has.
 * No model. Pictures, scans and the oldest formats need the document parser: AGENT_DOC_PARSER_URL and AGENT_DOC_PARSER_KEY.
 *   tsx evals/messy/run.ts [folder]      evals/data/messy unless another one is given
 */
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { localOcr } from '../../src/core/ocr.js';
import { docParser } from '@agent-doc-parser/client';
import { settings } from '../../src/config.js';
import { createBrain } from '../../src/core/access.js';
import { Brain } from '../../src/core/brain.js';
import { openDb } from '../../src/core/db.js';
import { filesFrom } from '../../src/core/files.js';
import type { FileResult } from '../../src/types.js';
import { benchmarkDatabase } from '../database.js';
import { bench } from '../bench.js';

const [folder = fileURLToPath(new URL('../data/messy', import.meta.url))] = process.argv.slice(2);
const { parser, localOcr: language } = settings();
const kept = await mkdtemp(join(tmpdir(), 'messy-'));
const db = await openDb(await benchmarkDatabase());
const caller = await createBrain(db, bench, { name: 'Messy', domains: ['acme.example'] });
const brain = new Brain(db, { organiser: null, embedder: null, files: filesFrom(kept), parser: language ? localOcr(language) : parser && docParser(parser) }, caller);
const show = (r: FileResult, depth = 1): string => `${'  '.repeat(depth)}${r.status} "${r.title}"${r.unread ? `, not read: ${r.unread}` : ''}${(r.inside ?? []).map((x) => `\n${show(x, depth + 1)}`).join('')}`;
for (const name of (await readdir(folder)).sort()) {
  const t = Date.now();
  // Nothing may throw: a file that cannot be read is kept and says why.
  const said = await brain.feedFile(name, await readFile(join(folder, name))).then((r) => show(r), (e: Error) => `  THREW ${e.message}`);
  console.log(`${name}, ${Date.now() - t} ms\n${said}`);
}
await brain.tend({ skills: false });
const missing: string[] = [];
for (let i = 1; i <= 35; i++) {
  const word = `ZEBRA${String(i).padStart(2, '0')}`;
  if (!(await brain.search({ query: word })).passages.some((p) => p.text.includes(word))) missing.push(word);
}
console.log(`\n${35 - missing.length} of 35 found${missing.length ? `, not ${missing.join(', ')}` : ''}`);
await db.close();
await rm(kept, { recursive: true });
