import { readFile, writeFile } from 'node:fs/promises';
import { openDb } from '../../src/index.js';
import { root, dbUrl } from './paths.js';
import { withMcp, opened, target } from './mcp.js';
import { discover } from './discover.js';
import { grade, type Trial } from './grade.js';

const { brain, funds, fingerprint } = JSON.parse(await readFile(new URL('manifest.json', root), 'utf8')) as {
  brain: string;
  funds: string[];
  fingerprint: string;
};
const db = await openDb(dbUrl);
try {
  await withMcp(db, brain, async (read, calls) => {
    const results = [];
    for (const [i, fund] of funds.entries()) {
      await discover(read, fund);
      const trial = { fund, mode: 'discover', fingerprint, question: target(fund), calls: calls.splice(0) };
      const original = JSON.parse(await readFile(new URL('scoped' + i + '.trial.json', root), 'utf8')) as Trial;
      const g = await grade(trial);
      const same = (t: Trial) => JSON.stringify(t.calls.filter((c) => c.tool === 'open').map((c) => [c.args.id, c.result]));
      const row = {
        fund,
        calls: trial.calls.length,
        files: opened(trial.calls).length,
        available: g.available,
        identicalOpens: same(trial) === same(original),
      };
      console.log(fund, row.available, row.identicalOpens);
      results.push({ row, trial });
    }
    await writeFile(new URL('discovery.json', root), JSON.stringify(results), { flag: 'wx' });
  });
} finally {
  await db.close();
}
