/** What the benchmarks share: one owner of every brain, and a server on this computer for real agents. */
import { readPeople } from '@agent-access/client';
import { serve } from '@hono/node-server';
import { Brain, createApp, listBrains, openBrain, projectOf } from '../src/index.js';
import type { Db } from '../src/core/db.js';
import { embedderFrom } from '../src/core/models.js';

const peopleAt = (origin: string) => readPeople({ OWNER_KEY: 'only for this computer' }, projectOf(origin));
export const bench = (await peopleAt('http://127.0.0.1').identity('me'))!;

// Search by words, and by meaning too if AGENT_BRAIN_EMBED is set as in the settings of the server.
const search = { organiser: null, embedder: embedderFrom(process.env.AGENT_BRAIN_EMBED) };
export const openAs = async (db: Db, id: string): Promise<Brain> => new Brain(db, search, await openBrain(db, bench, id));
/** The brains in a database, by name. */
export async function idsOf(db: Db): Promise<Map<string, string>> {
  const all = await listBrains(db, bench);
  if (!all.length) throw new Error('This database is empty. Run "feed" first.');
  return new Map(all.map(({ brain }) => [brain.name, brain.id]));
}

/** Until it is closed, `at` gives what an agent needs to ask one brain. */
export async function serveTo(db: Db): Promise<{ at: (id: string) => { address: string; key: string }; close: () => void }> {
  const port = 20_000 + (process.pid % 10_000);
  const origin = `http://127.0.0.1:${port}`;
  const people = peopleAt(origin);
  const { address, key } = await people.connecting(bench);
  const server = serve({ fetch: (await createApp({ db, models: search, people, origin, webDir: 'web' })).fetch, hostname: '127.0.0.1', port });
  return { at: (id) => ({ address: `${address}/${id}`, key: key! }), close: () => server.close() };
}
