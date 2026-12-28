/** A bounded alternative for small, shared collections of short messages. */
import { writeFile } from 'node:fs/promises';
import { openDb } from '../../src/index.js';
import { idsOf } from '../bench.js';
import { dbUrl, root } from './paths.js';
import { withMcp } from './mcp.js';
const [name, label, kind = 'email'] = process.argv.slice(2);
if (!name || !label || !/^[a-z0-9_-]+$/.test(label)) throw new Error('inventory.ts BRAIN_NAME LABEL KIND');
const db = await openDb(dbUrl);
try {
  const id = (await idsOf(db)).get(name);
  if (!id) throw new Error('Missing brain');
  await withMcp(db, id, async (read, calls) => {
    let snapshot: string | undefined;
    for (let page = 1; ; page++) {
      const result = await read('search', { kind: [kind], all: true, limit: 50, page, snapshot });
      if (!/\d+ documents fit/.test(result)) throw new Error('Missing inventory');
      if (page >= Number(/page \d+ of (\d+)/.exec(result)?.[1] ?? 1)) break;
      snapshot ??= /snapshot=([a-f0-9]{64})/.exec(result)?.[1];
      if (!snapshot || page >= 10) throw new Error('Narrow the scope');
    }
    await writeFile(new URL(label + '.inventory.json', root), JSON.stringify(calls), { flag: 'wx', mode: 0o600 });
    console.log(calls.length, 'calls');
  });
} finally {
  await db.close();
}
