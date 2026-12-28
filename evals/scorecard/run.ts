import { handoffs, lifecycle } from './handoffs.js';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { Brain, createBrain, openDb } from '../../src/index.js';
import { benchmarkDatabase } from '../database.js';
import { bench } from '../bench.js';
import { ever, harbour, hash, multi, scifact, smoke, type Suite } from './suites.js';
import { summary, type Row } from './metrics.js';

const [suite, mode, label, folder = ''] = process.argv.slice(2);
const split = mode === 'smoke' ? 'dev' : mode;
if ((mode === 'smoke' && (suite === 'harbour' || suite === 'handoffs')) || !label || !/^[\w-]+$/.test(label) || (split !== 'dev' && split !== 'test') ||
  !suite || !['ever','multi','scifact','harbour','handoffs'].includes(suite) || (suite === 'harbour' && split !== 'dev') ||
  (['ever','multi','scifact'].includes(suite) && !folder)) throw new Error('run.ts harbour dev LABEL | handoffs dev|test LABEL | ever|multi|scifact smoke|dev|test LABEL DATA_FOLDER');
const dir = new URL('runs/', import.meta.url);
const path = new URL(suite + '-' + mode + '-' + label + '.json', dir);
if (existsSync(path)) throw new Error('Choose a new label. Already scored ' + path.pathname);
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const revision = git('rev-parse', 'HEAD');
const dirty = git('status', '--porcelain');
const suites: Record<string, () => Suite | Promise<Suite>> = {
  harbour, handoffs: () => handoffs(split), multi: () => multi(folder, split),
  scifact: () => scifact(folder, split), ever: () => ever(folder, split),
};
const full = await suites[suite]!();
const data = mode === 'smoke' ? smoke(full) : full;
const { docs, questions } = data;
const keys = new Set(docs.map(d => d.key));
if (!questions.length || keys.size !== docs.length || new Set(questions.map(q => q.id)).size !== questions.length ||
  questions.some(q => !q.query || q.gold.some(k => !keys.has(k)) || new Set(q.gold).size !== q.gold.length))
  throw new Error('Empty or inconsistent fixture');
const db = await openDb(await benchmarkDatabase());
try {
  const brain = new Brain(db, { organiser: null, embedder: null }, await createBrain(db, bench, { name: suite }));
  const ids = new Map<string, string>();
  const t = performance.now();
  for (const d of docs) {
    const fed = await brain.feed({ ...d, at: d.at ?? '2024-01-01T00:00:00Z' });
    if (fed.status !== 'added') throw new Error('Unexpected duplicate ' + d.key);
    ids.set(fed.id, d.key);
    if (ids.size % 250 === 0) console.error('Fed', ids.size, 'of', docs.length);
  }
  const feedMs = Math.round(performance.now() - t);
  console.error('Ready after', feedMs, 'ms');
  const rows: Row[] = [];
  for (const q of questions) {
    const start = performance.now();
    const result = await brain.search({ query: q.query });
    const ms = +(performance.now() - start).toFixed(2);
    const ranked = [...new Set([...result.passages, ...result.more].map(p => ids.get(p.sourceId)!))];
    if (ranked.some(k => !k)) throw new Error('Unrecognised source');
    rows.push({ ...q, ranked, weak: result.weak, ms });
    if (rows.length % 25 === 0) console.error('Scored', rows.length, 'of', questions.length);
  }
  const scores = Object.fromEntries([...Map.groupBy(rows, r => r.kind)].map(([k, rs]) => [k, summary(rs)]));
  const run = { lifecycle: suite === 'handoffs' ? await lifecycle(db) : undefined, version: 1, suite, split: mode, revision, dirty, database: process.env.AGENT_BRAIN_TEST_DB ? 'postgres' : 'pglite', node: process.version, fingerprint: hash(data),
    documents: docs.length, feedMs, scores: { ...scores, total: summary(rows) }, rows };
  await mkdir(dir, { recursive: true });
  await writeFile(path, JSON.stringify(run, null, 2), { flag: 'wx' });
  console.table(run.scores);
  console.log(path.pathname, feedMs + ' ms feeding ' + docs.length + ' documents');
} finally { await db.close(); }
