/** Transfer the identity lead to the existing People benchmark. Measure related
 * originals returned in ten slots, plus the unrelated originals a reader must reject. */
import { readFile } from 'node:fs/promises';
import { Brain, createBrain, openDb, type FeedInput } from '../../src/index.js';
import { bench } from '../bench.js';
import { benchmarkDatabase } from '../database.js';
import { headers, withMcp } from '../portfolio/mcp.js';
import { hits } from '../portfolio/policy.js';

const file = process.argv[2];
if (!file) throw new Error('Provide the output of evals/people.ts fixtures');
const { docs, mentions } = JSON.parse(await readFile(file, 'utf8')) as {
  docs: FeedInput[]; mentions: { n: number; who: string; words: string }[];
};
const db = await openDb(await benchmarkDatabase());
try {
  const brain = new Brain(db, { organiser: null, embedder: null }, await createBrain(db, bench, { name: 'People review' }));
  const byCrane = new Map<number, string>();
  for (const d of docs) {
    const { id } = await brain.feed(d);
    if (!id) throw new Error('Missing fixture');
    for (const m of d.text.matchAll(/crane (\d+)/g)) byCrane.set(Number(m[1]), id);
  }
  const rows = await withMcp(db, brain.caller.brain.id, async (read, calls) => {
    const index = new Map<string, { author: string | null; to: string[] }>();
    for (let page = 1, snapshot; ; page++) {
      const batch = await headers(read, { limit: 50, page, snapshot });
      for (const item of batch.sources) index.set(item.sourceId, item);
      if (page === batch.pages) break;
      snapshot = batch.snapshot;
    }
    const queries = new Map<string, string[]>();
    const search = async (query: string) => {
      if (!queries.has(query)) queries.set(query, [...hits(await read('search', { query })).keys()].slice(0, 10));
      return queries.get(query)!;
    };
    const names = (s: string) => s.split('<')[0]!.trim();
    const limit = (ids: string[]) => [...new Set(ids)].slice(0, 10);
    // No person labels or related-source IDs enter this reader.
    const leads = async (home: string, word: string) => {
      const header = index.get(home)!;
      const seed = word === 'You' ? header.to[0]! : /^(I|我)$/.test(word) ? header.author! : word;
      const name = names(seed);
      const base = await search(name);
      const address = /[^\s<>]+@[^\s<>]+/.exec(seed)?.[0];
      const linked = address ? (await headers(read, { by: address, order: 'oldest', limit: 50 })).sources : [];
      const mailbox = limit([...linked.map(d => d.sourceId), ...base]);
      const variants = new Set(linked.map(d => names(d.author!)));
      // A signature or explicit rename can point to another search. The surrounding
      // record still has to be read, especially when a mailbox changes hands.
      const original = await read('open', { id: home });
      const signatures = /^([\p{Lu}][\p{L}'’-]+ [\p{Lu}][\p{L}'’-]+)(?=,|$)/gmu;
      const changes = /\b(?:my name is now|it was) ([\p{Lu}][\p{L}'’-]+ [\p{Lu}][\p{L}'’-]+)/gu;
      for (const re of [signatures, changes]) for (const m of original.matchAll(re)) variants.add(m[1]!);
      const extra = [];
      for (const alias of [...variants].filter(a => a && a !== name).slice(0, 3)) extra.push(...await search(alias));
      return { base, mailbox, expanded: limit([...mailbox.slice(0, 5), ...extra, ...mailbox]) };
    };
    type Score = { found: number; unrelated: number };
    const results: { n: number; base: Score; mailbox: Score; expanded: Score }[] = [];
    for (const m of mentions) {
      const home = byCrane.get(m.n)!;
      const ranked = await leads(home, m.words);
      const expected = new Set(mentions.filter(x => x.who === m.who).map(x => byCrane.get(x.n)!));
      expected.delete(home);
      const measure = (ids: string[]) => ({
        found: ids.filter(id => expected.has(id)).length,
        unrelated: ids.filter(id => id !== home && !expected.has(id)).length,
      });
      results.push({ n: expected.size, base: measure(ranked.base), mailbox: measure(ranked.mailbox), expanded: measure(ranked.expanded) });
    }
    console.log(JSON.stringify({ calls: calls.length, mentions: results.length, possible: results.reduce((s, r) => s + r.n, 0),
      modes: Object.fromEntries((['base', 'mailbox', 'expanded'] as const).map(mode => [mode, {
        found: results.reduce((s, r) => s + r[mode].found, 0), unrelated: results.reduce((s, r) => s + r[mode].unrelated, 0),
        losses: results.filter(r => r[mode].found < r.base.found).length,
      }])) }, null, 2));
    return results;
  });
  if (!rows.length) throw new Error('Empty People fixture');
} finally { await db.close(); }
