/** Stronger keyword-only controls at the same one-search, five-open budget. */
import { readFile, writeFile } from 'node:fs/promises';
import { openDb } from '../../src/index.js';
import { root, dbUrl } from './paths.js';
import { withMcp, target } from './mcp.js';
import { hits } from './policy.js';
import { grade } from './grade.js';
const { brain, funds, fingerprint } = JSON.parse(await readFile(new URL('manifest.json', root), 'utf8')) as {
  brain: string;
  funds: string[];
  fingerprint: string;
};
const db = await openDb(dbUrl);
try {
  await withMcp(db, brain, async (read, calls) => {
    const results = [];
    for (const fund of funds) {
      for (const mode of ['names', 'records']) {
        const query =
          mode === 'names' ? fund : fund + ' signed closing register investment committee minutes final settlements risk review';
        const matches = hits(await read('search', { query, limit: 5 }));
        for (const id of [...matches.keys()].slice(0, 5)) await read('open', { id });
        const trial = { fund, mode, fingerprint, question: target(fund), calls: calls.splice(0) };
        const g = await grade(trial);
        const row = {
          fund,
          mode,
          calls: trial.calls.length,
          available: g.available,
          ms: trial.calls.reduce((n, c) => n + c.ms, 0),
        };
        console.log(fund, mode, row.calls, row.available);
        results.push({ row, trial });
      }
    }
    await writeFile(new URL('controls.json', root), JSON.stringify(results), { flag: 'wx' });
  });
} finally {
  await db.close();
}
