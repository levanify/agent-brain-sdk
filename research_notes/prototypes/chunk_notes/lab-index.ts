/** Lab: index again, with what LAB_NOTES says, and embed.  LAB_NOTES=chl tsx lab-index.ts <db folder> */
import { openDb } from './src/core/db.js';
import { index } from './src/core/feed.js';
import { embedPending } from './src/core/embed.js';
import { embedderFrom } from './src/core/models.js';
const db = await openDb(process.argv[2]!); const t = Date.now();
if (process.env.LAB_NOTES) await db.admin.query('grant select on chunk_notes to agent_brain_app');
for (const s of (await db.admin.query<{ brain_id: string; id: string }>('select brain_id, id from sources where replaced_by is null')).rows) await db.inBrain(s.brain_id, (sql) => index(sql, s.id as never));
const e = embedderFrom(process.env.AGENT_BRAIN_EMBED); let n = 0;
if (e) for (const b of (await db.admin.query<{ id: string }>('select id from brains')).rows) n += await embedPending(db, b.id, e);
console.log(JSON.stringify({ embedded: n, seconds: Math.round((Date.now() - t) / 1000), sample: (await db.admin.query('select heading from passages where heading <> \'\' limit 1')).rows[0] }));
await db.close();
