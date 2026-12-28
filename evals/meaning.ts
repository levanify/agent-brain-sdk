/**
 * What does search by meaning add to search by words? Questions with known right documents, from a public test set in
 * the BEIR layout (corpus.jsonl, queries.jsonl, test.tsv), asked once with words only and once with both.
 *   tsx evals/meaning.ts <folder> [database]      with AGENT_BRAIN_EMBED set, like openai/text-embedding-3-small
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createBrain } from '../src/core/access.js';
import { Brain, type Models } from '../src/core/brain.js';
import { openDb } from '../src/core/db.js';
import { embedderFrom } from '../src/core/models.js';
import { bench } from './bench.js';

const [folder = '.', url = 'memory:'] = process.argv.slice(2);
const lines = async (name: string) => (await readFile(join(folder, name), 'utf8')).trim().split('\n');
const parse = <T>(l: string) => JSON.parse(l.replace('"_id"', '"id"')) as T;
const docs = (await lines('corpus.jsonl')).map((l) => parse<{ id: string; title: string; text: string }>(l));
const right = new Map<string, Set<string>>();
for (const [q, d, score] of (await lines('test.tsv')).slice(1).map((l) => l.split('\t') as [string, string, string])) if (Number(score) > 0) right.set(q, (right.get(q) ?? new Set()).add(d));
const questions = (await lines('queries.jsonl')).map((l) => parse<{ id: string; text: string }>(l)).filter((q) => right.has(q.id));

const db = await openDb(url);
const caller = await createBrain(db, bench, { name: 'Meaning', domains: [] });
const models: Models = { organiser: null, embedder: embedderFrom(process.env.AGENT_BRAIN_EMBED) };
const [both, onlyWords] = [new Brain(db, models, caller), new Brain(db, { ...models, embedder: null }, caller)];
const docOf = new Map<string, string>();
let t = Date.now();
const since = () => { const s = Math.round((Date.now() - t) / 1000); t = Date.now(); return `${s} s`; };
for (const d of docs) docOf.set((await both.feed({ key: `d:${d.id}`, title: d.title, text: d.text })).id!, d.id);
console.log(`${docs.length} documents fed in ${since()}`);
console.log(`${(await both.tend({ skills: false })).embedded} passages and claims embedded in ${since()}`);

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
for (const [name, brain] of [['words only', onlyWords], ['words and meaning', both]] as const) {
  const rows: { found: number[]; gain: number; ms: number }[] = [];
  for (const q of questions) {
    const from = performance.now();
    const r = await brain.search({ query: q.text, limit: 20 });
    const got = [...new Set([...r.passages, ...r.more].map((p) => docOf.get(p.sourceId)!))];
    const want = right.get(q.id)!;
    const gain = got.slice(0, 10).reduce((sum, d, i) => sum + (want.has(d) ? 1 / Math.log2(i + 2) : 0), 0) / Array.from({ length: Math.min(10, want.size) }, (_, i) => 1 / Math.log2(i + 2)).reduce((a, b) => a + b, 0);
    rows.push({ ms: performance.now() - from, gain, found: [1, 5, 10].map((k) => got.slice(0, k).filter((d) => want.has(d)).length / want.size) });
  }
  console.log(`${name.padEnd(20)} found in the first 1, 5, 10: ${[0, 1, 2].map((i) => `${(100 * mean(rows.map((r) => r.found[i]!))).toFixed(1)}%`).join(', ')}   nDCG@10 ${mean(rows.map((r) => r.gain)).toFixed(3)}   ${Math.round(mean(rows.map((r) => r.ms)))} ms`);
}
await db.close();
