/** Controlled mechanism test. The only cross-name mapping comes from the signed register. */
import { Brain, createBrain, openDb, searchVariants } from '../../src/index.js';
import { benchmarkDatabase } from '../database.js';
import { bench } from '../bench.js';
import { portfolio } from './portfolio.js';
const { sources } = portfolio('dev');
const db = await openDb(await benchmarkDatabase());
try {
  const brain = new Brain(db, { organiser: null, embedder: null }, await createBrain(db, bench, { name: 'Filing test' }));
  const ids = new Map<string, string>();
  for (const { id, ...doc } of sources) {
    const row = await brain.feed({ ...doc, key: id });
    if (!row.id) throw new Error('Missing source');
    ids.set(row.id, id);
  }
  const index = await brain.search({ query: 'fund register signed finance' });
  const hit = index.passages.find(p => p.title === 'Fund register, signed by finance');
  if (!hit) throw new Error('No signed roster in search');
  const register = await brain.open(hit.sourceId);
  if (register.kind !== 'source') throw new Error('Expected register');
  const names = [...register.text.matchAll(/(\w+) = ([^,.]+)/g)];
  if (names.length !== 12) throw new Error('Incomplete register');
  const rows = [];
  for (const match of names) {
    const [, project, company] = match;
    const gold = sources.filter(d => [project + ' diligence', project + ' signed vote', company + ' settlement'].includes(d.title));
    if (gold.length !== 3) throw new Error('Invalid scoring key');
    const trials = {
      project: [project!],
      register: [project + ' ' + company],
      separate: [project!, company!],
      records: [project + ' diligence', project + ' signed vote', company + ' settlement'],
    };
    for (const [mode, queries] of Object.entries(trials)) {
      const candidates = await searchVariants(brain, { query: queries[0]! }, queries.slice(1));
      const found = candidates.map(c => ids.get(c.id));
      const hits = (k: number) => gold.filter(d => found.slice(0, k).includes(d.id)).length;
      rows.push({ project, mode, searches: queries.length, hits3: hits(3), hits10: hits(10), complete: hits(10) === 3 });
    }
  }
  console.log(JSON.stringify(rows, null, 2));
} finally { await db.close(); }
