/** Make a brain of the benchmarks findable by meaning as well: AGENT_BRAIN_EMBED=openai/<model> tsx evals/embed.ts <folder> */
import { openDb } from '../src/core/db.js';
import { embedPending } from '../src/core/embed.js';
import { embedderFrom } from '../src/core/models.js';
import { idsOf } from './bench.js';

const db = await openDb(process.argv[2]!);
let n = 0;
for (const id of (await idsOf(db)).values()) n += await embedPending(db, id, embedderFrom(process.env.AGENT_BRAIN_EMBED)!);
console.log(`${n} embedded`);
await db.close();
