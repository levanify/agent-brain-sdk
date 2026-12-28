/** Lab: is the mail that holds the answer among the results, with the question itself as the query?  tsx lab-recall.ts <db> <label> */
import { readFile } from 'node:fs/promises';
import { openDb } from './src/core/db.js';
import { Brain, openBrain } from './src/index.js';
import { embedderFrom } from './src/core/models.js';
import { bench, idsOf } from './evals/bench.js';
const [folder = '', label = ''] = process.argv.slice(2);
const db = await openDb(folder); const id = [...(await idsOf(db)).values()][0]!;
const brain = new Brain(db, { organiser: null, embedder: embedderFrom(process.env.AGENT_BRAIN_EMBED) } as never, await openBrain(db, bench, id));
const norm = (s: string) => s.replace(/^mail:/, '').replace(/[<>]/g, '').trim().toLowerCase();
const keys = new Map((await db.admin.query<{ id: string; key: string }>('select id, key from sources where replaced_by is null')).rows.map((r) => [r.id, norm(r.key)]));
const qs = JSON.parse(await readFile('evals/data/enron/vince.kaminski-1000/questions.json', 'utf8')) as { question: string; message_ids: string[] }[];
const at = [1, 3, 5, 10, 25]; const got = at.map(() => 0); let n = 0; let mrr = 0; const t = Date.now();
for (const q of qs) {
  const gold = new Set(q.message_ids.map(norm)); if (![...gold].some((g) => [...keys.values()].includes(g))) continue; n++;
  const r = await brain.search({ query: q.question, limit: 10, budget: 20000 });
  const list = [...new Set([...r.passages, ...r.more].map((p) => keys.get(p.sourceId)!))];
  const place = list.findIndex((k) => gold.has(k)); if (place >= 0) mrr += 1 / (place + 1);
  at.forEach((k, i) => { if (place >= 0 && place < k) got[i]!++; });
}
console.log(JSON.stringify({ label, questions: n, ...Object.fromEntries(at.map((k, i) => [`top${k}`, `${Math.round((got[i]! / n) * 1000) / 10}%`])), mrr: Math.round((mrr / n) * 1000) / 1000, msEach: Math.round((Date.now() - t) / n) }));
await db.close();
