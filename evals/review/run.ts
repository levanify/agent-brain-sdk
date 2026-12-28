/** A fresh directory separates the grader's inputs from a read-only MCP transcript. */
import { existsSync } from 'node:fs';
import { evaluate, response, type Submission } from './grade.js';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { z } from 'zod';
import { openDb } from '../../src/index.js';
import { dbUrl, root } from '../portfolio/paths.js';
import { withMcp, type Call } from '../portfolio/mcp.js';
import { build, question } from './book.js';

const [cmd, ...args] = process.argv.slice(2);
const get = async <T>(name: string) => JSON.parse(await readFile(new URL(name + '.json', root), 'utf8')) as T;
const put = async (name: string, data: unknown, replace = false) =>
  writeFile(new URL(name + '.json', root), JSON.stringify(data, null, 2), { flag: replace ? 'w' : 'wx', mode: 0o600 });
async function grade(compare = false) {
  const { answer, calls } = await get<Submission>('submission');
  const key = await get<Awaited<ReturnType<typeof build>>>('sealed');
  return evaluate({ answer: response.parse(answer), calls: compare ? await get<Call[]>('control') : calls }, key, compare);
}

if (cmd === 'grade') console.log(JSON.stringify(await grade(), null, 2));
else if (cmd === 'coverage') console.log(JSON.stringify(await grade(true), null, 2));
else if (cmd === 'submit') {
  const answer = response.parse(JSON.parse(await readFile(args[0]!, 'utf8')));
  await put('submission', { answer, calls: await get<Call[]>('calls') });
} else {
  if (cmd !== 'control' && existsSync(new URL('submission.json', root)))
    throw new Error('Review already submitted. Use grade or create a fresh run.');
  const db = await openDb(dbUrl);
  try {
    if (cmd === 'new') {
      await mkdir(new URL('../', root), { recursive: true });
      await mkdir(root, { mode: 0o700 });
      const key = await build(db);
      await put('sealed', key);
      await put('calls', []);
      await put('reader', { brain: key.brain, question });
      console.log(question);
    } else if (cmd === 'control') {
      const { brain } = await get<{ brain: string }>('reader');
      await withMcp(db, brain, async (read, calls) => {
        let ranked: unknown;
        await read('search', { query: question, limit: 8 }, data => { ranked = data; });
        const list = z.object({ kind: z.literal('ranked'), sources: z.array(z.object({ sourceId: z.string() })) }).parse(ranked);
        for (const id of [...new Set(list.sources.map(s => s.sourceId))].slice(0, 8)) await read('open', { id });
        await put('control', calls);
      });
    } else if (cmd === 'search' || cmd === 'open') {
      const { brain } = await get<{ brain: string }>('reader');
      const trace = await get<Call[]>('calls');
      await withMcp(db, brain, async read => {
        for (const arg of args) {
          if (trace.length >= 16) throw new Error('Budget exhausted');
          const params = cmd === 'open' ? { id: arg } : z.record(z.string(), z.unknown()).parse(JSON.parse(arg));
          const start = performance.now();
          const result = await read(cmd, params);
          trace.push({ tool: cmd, args: params, result, ms: Math.round(performance.now() - start) });
          await put('calls', trace, true);
          console.log(arg, result);
        }
      });
    } else throw new Error('Use new, search JSON, open ID..., submit FILE or grade');
  } finally { await db.close(); }
}
