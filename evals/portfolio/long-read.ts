/** Open retrieved LongMemEval sessions. Sample every fifth question first, then audit the remainder. */
import { readFile, writeFile } from 'node:fs/promises';
import { openDb } from '../../src/index.js';
import { idsOf } from '../bench.js';
import { withMcp } from './mcp.js';
import { hits } from './policy.js';
import { root, dbUrl } from './paths.js';

const { results } = JSON.parse(await readFile(new URL('diagnostics/longmem.json', root), 'utf8')) as {
  results: { result: string; question: string; system: string }[];
};
const db = await openDb(dbUrl);
const output = [];
const rest = process.argv[2] === 'rest';
try {
  const brains = await idsOf(db);
  for (let i = 0; i < results.length; i++) {
    if ((i % 5 !== 0) !== rest) continue;
    const row = results[i]!;
    const name = /"(longmem-\d+)" brain/.exec(row.result)?.[1];
    const brain = name && brains.get(name);
    if (!brain) throw new Error('Missing LongMemEval brain for ' + i);
    const originals = await withMcp(db, brain, async (read) => {
      const out = [];
      for (const id of hits(row.result).keys()) out.push(await read('open', { id }));
      return out;
    });
    output.push({ i, originals });
  }
  await writeFile(new URL(rest ? 'diagnostics/remaining.json' : 'diagnostics/sessions.json', root), JSON.stringify(output), { flag: 'wx', mode: 0o600 });
} finally {
  await db.close();
}
