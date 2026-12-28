/** Freeze development and confirmation policies separately. Never passes the answer key to the reader. */
import { readFile, writeFile } from 'node:fs/promises';
import { openDb } from '../../src/index.js';
import { root, dbUrl } from './paths.js';
import { collect, withMcp } from './mcp.js';
import { questions } from './questions.js';

const [split] = process.argv.slice(2);
if (split !== 'dev' && split !== 'test') throw new Error('Specify dev or test');
const manifest = JSON.parse(await readFile(new URL('manifest.json', root), 'utf8')) as {
  brain: string;
  fingerprint: string;
  funds: string[];
};
const db = await openDb(dbUrl);
try {
  await withMcp(db, manifest.brain, async (read, calls) => {
    for (const [i, fund] of manifest.funds.entries()) {
      if (i < manifest.funds.length / 2 !== (split === 'dev')) continue;
      for (const mode of ['one', 'scoped']) {
        const start = calls.length;
        await collect(read, fund, mode === 'scoped');
        const trial = { fund, mode, fingerprint: manifest.fingerprint, question: questions(fund), calls: calls.slice(start) };
        if (trial.calls.length > 6) throw new Error('Budget exceeded');
        await writeFile(new URL(mode + i + '.trial.json', root), JSON.stringify(trial, null, 2), { flag: 'wx' });
        console.log(mode + i, trial.calls.length);
      }
    }
  });
} finally {
  await db.close();
}
