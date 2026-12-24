/**
 * How often one ordinary search shows the documents a question needs, without a model. The first ten or so
 * are shown as passages and the rest, up to 25, in one line each.
 *   tsx evals/enterprise/recall.ts <db> <questions.jsonl> <dev|test> [show]
 */
import { readFile } from 'node:fs/promises';
import { Brain, openDb, type Caller } from '../../src/index.js';

const [url = '', file = '', part = 'dev', show] = process.argv.slice(2);
interface Q { question_id: string; question_type: string; question: string; expected_doc_ids: string[] }
const ids = new Set((JSON.parse(await readFile(new URL('split.json', import.meta.url), 'utf8')) as Record<string, string[]>)[part]);
const questions = (await readFile(file, 'utf8')).trim().split('\n').map((l) => JSON.parse(l) as Q).filter((q) => ids.has(q.question_id) && q.expected_doc_ids.length);
const db = await openDb(url);
const brain = new Brain(db, { organiser: null, embedder: null }, JSON.parse(await readFile(new URL('brain.local.json', import.meta.url), 'utf8')) as Caller);
const cuts = [5, 10, 25];
const rows: { q: Q; found: number[]; ms: number; shown: number }[] = [];
const queue = [...questions];
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let q = queue.shift(); q; q = queue.shift()) {
    const t = performance.now();
    const r = await brain.search({ query: q.question });
    const docs = [...new Set([...r.passages, ...r.more].map((p) => `dsid_${p.sourceId.slice(2)}`))];
    rows.push({ q, ms: performance.now() - t, shown: r.passages.length, found: cuts.map((k) => q.expected_doc_ids.filter((d) => docs.slice(0, k).includes(d)).length / q.expected_doc_ids.length) });
  }
}));
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const line = (name: string, rs: typeof rows) => console.log(name.padEnd(28), String(rs.length).padStart(4), ...cuts.map((k, i) => `@${k} ${(100 * mean(rs.map((r) => r.found[i]!))).toFixed(1)}`));
for (const t of [...new Set(rows.map((r) => r.q.question_type))].sort()) line(t, rows.filter((r) => r.q.question_type === t));
line('ALL', rows);
const ms = rows.map((r) => r.ms).sort((a, b) => a - b);
console.log(`median ${Math.round(ms[ms.length >> 1]!)} ms, slowest ${Math.round(ms.at(-1)!)} ms; ${mean(rows.map((r) => r.shown)).toFixed(1)} shown as passages`);
if (show) for (const r of rows.filter((r) => r.found.at(-1)! < 1)) console.log(r.q.question_id, r.q.question_type, r.found.map((f) => f.toFixed(1)).join('/'), r.q.question);
await db.close();
