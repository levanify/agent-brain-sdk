/** Input visibility checks, not claim-graph or organiser grades. */
import { readFile, writeFile } from 'node:fs/promises';
import { openDb, Brain, createBrain, type FeedInput } from '../../src/index.js';
import { bench } from '../bench.js';
import { S as facts } from '../stress/facts.js';
import { S as headers } from '../stress/headers.js';
import { S as long } from '../stress/long.js';
import { dbUrl, root } from './paths.js';
import { withMcp, ids } from './mcp.js';
import { hits } from './policy.js';

const db = await openDb(dbUrl);
const make = async (name: string) =>
  new Brain(db, { organiser: null, embedder: null }, await createBrain(db, bench, { name, domains: ['acme.example'] }));
async function people() {
  type Mention = { n: number; who: string; words: string };
  const { docs, mentions } = JSON.parse(await readFile(new URL('people.json', root), 'utf8')) as {
    docs: FeedInput[];
    mentions: Mention[];
  };
  const brain = await make('People search');
  const byCrane = new Map<number, string>();
  for (const d of docs) {
    const { id } = await brain.feed(d);
    if (!id) throw new Error('Missing crane assignment');
    for (const match of d.text.matchAll(/crane (\d+)/g)) byCrane.set(Number(match[1]), id);
  }
  return withMcp(db, brain.caller.brain.id, async (read, calls) => {
    let found = 0,
      related = 0,
      byNumber = 0,
      byName = 0;
    const cache = new Map<string, string[]>();
    const search = async (query: string) => {
      if (!cache.has(query)) cache.set(query, [...hits(await read('search', { query })).keys()].slice(0, 10));
      return cache.get(query)!;
    };
    for (const m of mentions) {
      const id = byCrane.get(m.n);
      if (!id) throw new Error('Missing source label');
      const direct = await search('crane ' + m.n);
      if (direct.includes(id)) found++;
      const home = docs.find((d) => d.text.includes('crane ' + m.n))!;
      const person = m.words === 'You' ? home.to![0]! : /^(I|我)$/.test(m.words) ? home.author! : m.words;
      const named = await search(person.split('<')[0]!.trim());
      const others = new Set(mentions.filter((other) => other.who === m.who).map((other) => byCrane.get(other.n)!));
      others.delete(id);
      for (const source of others) {
        related++;
        if (direct.includes(source)) byNumber++;
        if (named.includes(source)) byName++;
      }
    }
    return { inputs: docs.length, mentions: mentions.length, found, related, byNumber, byName, calls: calls.length };
  });
}
async function stress() {
  const stories = [...facts, ...headers, ...long];
  let matches = 0,
    submitted = 0,
    visible = 0,
    rounds = 0;
  const failed: string[] = [];
  for (const story of stories) {
    const brain = await make(story.id);
    const keys = new Map<string, string>();
    const save = async (doc: FeedInput) => {
      const { id } = await brain.feed(doc);
      if (!id) throw new Error('No source for ' + story.id);
      keys.set(doc.key, id);
      submitted++;
    };
    if (story.seed)
      await save({
        key: 'doc:seed',
        kind: 'document',
        title: 'Register',
        at: '2025-06-01',
        text: story.seed.claims.map((c) => c.text).join('\n'),
      });
    let n = 0;
    await withMcp(db, brain.caller.brain.id, async (read) => {
      for (const round of story.rounds) {
        for (const m of round)
          await save({
            key: m.key ?? 'mail:' + ++n,
            author: m.from,
            kind: m.kind ?? 'email',
            title: m.title ?? 'Note',
            to: m.to ?? [],
            cc: m.cc ?? [],
            text: m.text,
            at: m.at,
            external: m.external ?? false,
          });
        const listing = await read('search', { all: true, metadataOnly: true, limit: 50 });
        const listed = new Set(ids(listing));
        if (listed.size !== keys.size || [...keys.values()].some((id) => !listed.has(id))) failed.push(story.id);
        else matches++;
        rounds++;
      }
    });
    visible += keys.size;
  }
  return { stories: stories.length, submitted, visible, rounds, matches, failed };
}
try {
  const a = await people();
  console.log(a);
  const b = await stress();
  console.log(b);
  await writeFile(new URL('inputs.json', root), JSON.stringify({ people: a, stress: b }, null, 2), { flag: 'wx' });
} finally {
  await db.close();
}
