/** Generic identifier and proper-name heuristic for the optional SDK callback.
 * Evaluate against the held-out Handoffs questions. No answer keys enter selection. */
import { Brain, createBrain, openDb, searchLinked } from '../../src/index.js';
import { bench } from '../bench.js';
import { benchmarkDatabase } from '../database.js';
import { handoffs } from '../scorecard/handoffs.js';

const db = await openDb(await benchmarkDatabase());
try {
  const { docs, questions } = handoffs('test');
  const b = new Brain(db, { organiser: null, embedder: null }, await createBrain(db, bench, { name: 'Related originals' }));
  const ids = new Map<string, string>();
  for (const doc of docs) {
    const { id } = await b.feed(doc);
    if (!id) throw new Error('Missing fixture');
    ids.set(id, doc.key);
  }
  let direct = 0, expanded = 0, lost = 0, calls = 0, graded = 0;
  for (const { query, gold } of questions) {
    const result = await searchLinked(b, { query }, async (rows, hop) => {
      const subjects = query.match(/\b[A-Z][a-z]+ [A-Z][a-z]+\b/g) ?? [];
      for (const r of rows.slice(0, 5)) {
        const evidence = r.evidence.split('\n').slice(2, -1).join('\n');
        if (hop === 1 && !subjects.some(n => evidence.includes(n))) continue;
        const tokens = hop === 1 ? evidence.match(/\b[A-Z]{2,6}-?\d{2,6}\b/g)
          : evidence.split('\n').slice(1).join(' ').match(/\b[A-Z][a-z]+ [A-Z][a-z]+\b/g);
        const reference = tokens?.find(name => !query.includes(name));
        if (reference) return { from: r.id, reference };
      }
      return null;
    });
    calls += 1 + result.steps.length;
    if (!gold.length) continue;
    graded++;
    const extra = result.steps.flatMap(s => s.sources);
    const rank = [...new Set([...result.direct.slice(0, 3), ...extra.slice(0, 5), ...result.direct])];
    const all = (rows: string[]) => gold.every(k => rows.slice(0, 10).some(id => ids.get(id) === k));
    const before = all(result.direct), after = all(rank);
    direct += Number(before);
    expanded += Number(after);
    lost += Number(before && !after);
  }
  console.log(JSON.stringify({ questions: questions.length, graded, direct, expanded, lost, calls }));
} finally { await db.close(); }
