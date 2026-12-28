/** Interactive EverMemBench reader. No question references or answers are returned. */
import { createInterface } from 'node:readline';
import { openDb, createBrain } from '../../src/index.js';
import { ever } from '../scorecard/suites.js';
import { bulk } from '../portfolio/load.js';
import { withMcp } from '../portfolio/mcp.js';
import { bench } from '../bench.js';
import { z } from 'zod';

const [folder, split] = process.argv.slice(2);
if (!folder || (split !== 'dev' && split !== 'test') || process.env.AGENT_BRAIN_EMBED)
  throw new Error('Use explore.ts DATA/ever dev|test without an embedding service');
const { docs } = await ever(folder, split);
const db = await openDb('memory:');
try {
  const { brain } = await createBrain(db, bench, { name: 'Conversations' });
  await bulk(db, brain.id, docs);
  await withMcp(db, brain.id, async read => {
    console.error('Ready. Enter a search JSON object, a source ID or quit.');
    const input = createInterface({ input: process.stdin, terminal: false });
    for await (const line of input) {
      const arg = line.trim();
      if (arg === 'quit') break;
      try {
        console.log(arg.startsWith('{') ? await read('search', z.record(z.string(), z.unknown()).parse(JSON.parse(arg)))
          : await read('open', { id: arg }));
      } catch { console.error('Read failed. Check the request.'); }
    }
    process.stdin.pause();
  });
} finally { await db.close(); }
