/** Optional second pass over frozen leads. Reopen at most two originals per boundary.
 * This tests lexical cues as date estimates, not semantic verification or QA accuracy. */
import { readFile, writeFile } from 'node:fs/promises';
import { createBrain, openDb } from '../../src/index.js';
import { bench } from '../bench.js';
import { benchmarkDatabase } from '../database.js';
import { bulk } from '../portfolio/load.js';
import { headers, withMcp, type ReadTool } from '../portfolio/mcp.js';
import { ever, hash } from '../scorecard/suites.js';
import { runSchema } from './pair.js';

type Lead = { by: string; end: string; next?: string };
const finish = /\b(completed|finished|delivered|closed|done|completion|wrapped up)\b/i;
const begin = /\b(start(ing|ed)?|begin(ning)?|began|kick(s|ing|ed)? off|launch(ing|ed)?|tak(e|ing) over)\b/i;

async function estimate(read: ReadTool, ids: Map<string, string>, { by, end, next }: Lead, selected: string[]) {
  if (!next) return;
  const check = async (title: string, step: number, cue: RegExp) => {
    const thread = [...ids.keys()].filter(t => t.slice(10) === title.slice(10)).sort();
    const neighbor = thread[thread.indexOf(title) + step];
    for (const t of [title, neighbor]) {
      if (!t || !selected.includes(t)) continue;
      const original = await read('open', { id: ids.get(t)! });
      for (const [, name, message] of original.matchAll(/^\[[\d:T. Z+-]+\] ([^:\n]{1,200}): (.+)$/gm))
        if (name === by && cue.test(message!)) return t;
    }
    return title;
  };
  return { end: await check(end, -1, finish), next: await check(next, 1, begin) };
}

const [folder, label] = process.argv.slice(2);
if (!folder || !label || !/^[\w-]+$/.test(label)) throw new Error('Use bounds.ts DATA/ever LABEL');
const root = new URL('runs/' + label + '/', import.meta.url);
const get = async (name: string): Promise<unknown> => JSON.parse(await readFile(new URL(name + '.json', root), 'utf8'));
const { topic } = await get('cost') as { topic: string };
const trace = runSchema.parse(await get('trace'));
const input = await ever(folder, trace.split, topic);
if (trace.fingerprint !== hash(input)) throw new Error('Different fixture');
const rows = await get('private') as { id: string; lead?: Lead; trace: string[] }[];
const db = await openDb(await benchmarkDatabase());
try {
  const { brain } = await createBrain(db, bench, { name: 'Check date estimates' });
  await bulk(db, brain.id, input.docs);
  await withMcp(db, brain.id, async (read, calls) => {
    const ids = new Map<string, string>();
    let snapshot: string | undefined;
    for (let page = 1; ; page++) {
      const batch = await headers(read, { page, limit: 50, snapshot });
      snapshot ??= batch.snapshot;
      for (const d of batch.sources) ids.set(d.title, d.sourceId);
      if (page === batch.pages) break;
    }
    if (ids.size !== input.docs.length) throw new Error('Incomplete chat inventory');
    const estimates = [];
    for (const { id, lead, trace: selected } of rows) {
      const dates = lead ? await estimate(read, ids, lead, selected) : undefined;
      estimates.push({ id: hash(id), dates });
    }
    const opens = calls.filter(c => c.tool === 'open');
    const cost = { setup: calls.length - opens.length, opens: opens.length,
      chars: opens.reduce((n, c) => n + c.result.length, 0), ms: opens.reduce((n, c) => n + c.ms, 0) };
    await writeFile(new URL('bounds.json', root), JSON.stringify({ cost, estimates }), { flag: 'wx', mode: 0o600 });
    console.log(cost);
  });
} finally { await db.close(); }
