/** Feed the corpus to a fresh brain and organise it with a real model. `tsx evals/build.ts claude/haiku <folder>` */
import { readdir, readFile, rm } from 'node:fs/promises';
import { createBrain } from '../src/core/accounts.js';
import { openDb } from '../src/core/db.js';
import { feed } from '../src/core/feed.js';
import { organiserFrom } from '../src/core/models.js';
import { OrganiseWorker } from '../src/core/organise.js';
import { readFileAs } from '../src/core/read.js';

const [spec = 'claude/haiku', folder = '.agent-brain/eval'] = process.argv.slice(2);
await rm(folder, { recursive: true, force: true });
const db = await openDb(folder);
const { brain, member } = await createBrain(db, { slug: 'emerging-tech', name: 'Emerging Technology', purpose: 'Vendors, pilots and people around Harbourline\'s emerging technology work.', domains: ['harbourline.example'] }, 'Mei Lin Tan');
const dir = new URL('./corpus/', import.meta.url);
for (const f of (await readdir(dir)).sort()) {
  const input = await readFileAs(f, await readFile(new URL(f, dir)));
  await db.inBrain(brain.id, (sql) => feed(sql, { brainId: brain.id, memberId: member.id, domains: brain.domains }, input));
}
const t = Date.now();
const done = await new OrganiseWorker(db, organiserFrom(spec)!).run(brain.id);
const usage = (await db.admin.query('select calls, input_tokens, output_tokens from model_usage')).rows[0];
console.log(JSON.stringify({ spec, seconds: Math.round((Date.now() - t) / 1000), ...done, ...usage }));
await db.close();
