/** Inspect new evidence in a local diagnostic brain. */
import { openDb } from '../../src/index.js';
import { idsOf } from '../bench.js';
import { dbUrl } from './paths.js';
import { withMcp } from './mcp.js';
const [name, ...queries] = process.argv.slice(2);
if (!name || !queries.length) throw new Error('followup.ts BRAIN_NAME QUERY [QUERY ...]');
const db = await openDb(dbUrl);
try {
  const id = (await idsOf(db)).get(name);
  if (!id) throw new Error('Missing brain');
  await withMcp(db, id, async (read) => {
    for (const query of queries)
      console.log(
        /^s_[0-9a-f]{16}(#\d+)?$/.test(query)
          ? await read('open', { id: query })
          : await read('search', query.startsWith('within=') ? { within: query.slice(7) } : { query }),
      );
  });
} finally {
  await db.close();
}
