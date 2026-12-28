/** Run against the disposable full portfolio DB, optionally alternating a trusted local baseline build. */
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Brain, openBrain, openDb } from '../../src/index.js';
import { bench } from '../bench.js';
import { dbUrl, root } from './paths.js';

const { brain: id, funds } = JSON.parse(await readFile(new URL('manifest.json', root), 'utf8')) as { brain: string; funds: string[] };
const db = await openDb(dbUrl);
const caller = await openBrain(db, bench, id);
const baseline = process.argv[2];
const models = { organiser: null, embedder: null };
const readers = new Map([['current', new Brain(db, models, caller)]]);
if (baseline) {
  const sdk = await import(pathToFileURL(resolve(baseline)).href) as { Brain: typeof Brain };
  readers.set('prior', new sdk.Brain(db, models, caller));
}
const samples = Number(process.argv[3] ?? 12);
if (!Number.isInteger(samples) || samples < 2) throw new Error('Need at least two rounds');
const times = new Map<string, number[]>();
const workloads = {
  sender: (b: Brain) => b.every({ metadataOnly: true, from: 'records@heathmere.example', limit: 20 }),
  scoped: (b: Brain, subject: string) => b.every({ metadataOnly: true, kind: ['email'], subject, from: 'records@heathmere.example',
    to: 'board@heathmere.example', cc: 'audit@heathmere.example', attachment: ['csv'], limit: 3 }),
  keyword: (b: Brain, name: string) => b.search({ query: name + ' settlement' }),
};
try {
  const only = process.argv[4];
  if (only && !Object.hasOwn(workloads, only)) throw new Error('Choose sender, scoped or keyword');
  for (const [task, run] of Object.entries(workloads)) {
    if (only && task !== only) continue;
    for (const parallel of [1, 4]) {
      for (let i = -1; i < samples; i += i < 0 ? 1 : parallel) {
        const order = [...readers];
        if (Math.floor(i / parallel) % 2) order.reverse();
        const selected = Array.from({ length: i < 0 ? 1 : Math.min(parallel, samples - i) }, (_, j) => funds[(i + 1 + j) % funds.length]!);
        let last: string | undefined;
        for (const [label, b] of order) {
          const key = [task, parallel, label].join('/');
          const data = times.get(key) ?? [];
          const results = await Promise.all(selected.map(async fund => {
            const start = performance.now();
            const result = await run(b, fund);
            if (i >= 0) data.push(performance.now() - start);
            return 'sources' in result ? [result.total, ...result.sources.map(p => p.sourceId)] : result.passages.map(p => p.sourceId);
          }));
          if (last && JSON.stringify(results) !== last) throw new Error('Results changed for ' + key);
          last = JSON.stringify(results);
          times.set(key, data);
        }
      }
      for (const [key, data] of times) if (key.startsWith(task + '/' + parallel + '/')) {
        data.sort((a, b) => a - b);
        const at = (p: number) => Math.round(data[Math.ceil(p * data.length) - 1]!);
        console.log(JSON.stringify({ key, n: data.length, medianMs: at(.5), p95Ms: at(.95) }));
      }
    }
  }
} finally { await db.close(); }
