/** Negative controls run after the reader, under the portfolio principal. */
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { openDb } from '../../src/index.js';
import { withMcp } from './mcp.js';
import { root, dbUrl } from './paths.js';

const { brain, fingerprint } = JSON.parse(await readFile(new URL('manifest.json', root), 'utf8')) as {
  brain: string;
  fingerprint: string;
};
const { ids, funds } = JSON.parse(await readFile(new URL('key.json', root), 'utf8')) as {
  ids: Record<string, string>;
  funds: { name: string; secret: string }[];
};
const db = await openDb(dbUrl);
try {
  await withMcp(db, brain, async (read) => {
    const result = await read('search', { query: 'bonus confirmation' });
    for (const f of funds) {
      const id = ids[f.name + '-private']!;
      assert.ok(id && !result.includes(id) && !result.includes(f.secret));
      assert.ok((await read('open', { id: ids[f.name + '-register'] })).includes('project,company,status'));
      await assert.rejects(read('open', { id }), (e: Error) => e.message.includes('There is no source ' + id + '.'));
    }
    const record = { fingerprint, allowed: funds.length, denied: funds.length, searchDisclosures: 0 };
    await writeFile(new URL('privacy.json', root), JSON.stringify(record), { flag: 'wx' });
    console.log(record);
  });
} finally {
  await db.close();
}
