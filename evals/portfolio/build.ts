import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { pretendPeople } from '@agent-access/client/testing';
import { Brain, createBrain, openDb, projectOf, type FeedInput } from '../../src/index.js';
import { bench } from '../bench.js';
import { background, domain, world } from './world.js';
import { bulk } from './load.js';
import { sha } from '../../src/rules/text.js';
import { root, dbUrl } from './paths.js';

const full = process.argv[2] === 'full';
if (!full && process.argv[2] !== 'smoke') throw new Error('Specify smoke or full');
const seed = process.env.FIRM_SEED ?? randomBytes(16).toString('hex');
const funds = world(seed).slice(0, full ? 10 : 2);
await mkdir(new URL('../', root), { recursive: true });
await mkdir(root, { mode: 0o700 });
const db = await openDb(dbUrl);
const start = performance.now();
try {
  const caller = await createBrain(db, bench, { name: 'Heathmere Capital', domains: [domain] });
  const models = { organiser: null, embedder: null };
  const brain = new Brain(db, models, caller);
  const people = pretendPeople(projectOf('http://127.0.0.1'));
  const other = (await people.identity(people.person('Compensation', people.organization('Trustees')).id))!;
  const restricted = new Brain(db, models, await createBrain(db, other, { name: 'Private pay' }));
  const ids: Record<string, string> = {};
  for (const f of funds) {
    for (const d of f.records) {
      const r = await brain.feed(d);
      if (r.status !== 'added') throw new Error('Duplicate ' + d.key);
      ids[d.key] = r.id;
    }
    const pay = await restricted.feed({
      key: f.name,
      title: f.name + ' bonus confirmation',
      text: 'Partner bonus reference ' + f.secret,
    });
    if (!pay.id) throw new Error('Missing private control');
    ids[f.name + '-private'] = pay.id;
  }
  const hash = (await import('node:crypto')).createHash('sha256');
  const counts: Record<string, number> = {};
  function note(d: FeedInput) {
    const k = d.kind ?? 'document';
    counts[k] = (counts[k] ?? 0) + 1;
    hash.update(JSON.stringify(d) + '\n');
  }
  for (const f of funds) for (const d of f.records) note(d);
  function* rest() {
    for (const d of background(seed, funds, full)) {
      note(d);
      yield d;
    }
  }
  await bulk(db, caller.brain.id, rest(), [domain]);
  for (const table of ['sources', 'passages', 'source_words', 'attachments']) await db.admin.query('analyze ' + table);
  const {
    rows: [stats],
  } = await db.admin.query<{ n: number; attachments: number }>(
    'select count(*)::int n, (select count(*)::int from attachments where brain_id=$1) attachments from sources where brain_id=$1',
    [caller.brain.id],
  );
  if (stats?.n !== (full ? 55000 : 1100) || counts.email !== (full ? 50000 : 1000)) throw new Error('Wrong population');
  const metrics = {
    full,
    counts,
    ...stats,
    fingerprint: hash.digest('hex'),
    seedHash: sha(seed),
    loadMs: Math.round(performance.now() - start),
  };
  await writeFile(new URL('key.json', root), JSON.stringify({ seed, ids, funds }), { mode: 0o600 });
  await writeFile(
    new URL('manifest.json', root),
    JSON.stringify({ ...metrics, brain: caller.brain.id, funds: funds.map((f) => f.name) }, null, 2),
  );
  console.log(metrics);
} finally {
  await db.close();
}
