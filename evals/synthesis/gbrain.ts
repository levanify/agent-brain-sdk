// Run with Bun in a clean environment, using a local GBrain checkout. No live database or model configuration.
import { z } from 'zod';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { available, Book, digest } from './case.js';
import { portfolio } from './portfolio.js';

const [root, output] = process.argv.slice(2);
if (!root || !output || process.env.DATABASE_URL || process.env.GBRAIN_DATABASE_URL)
  throw new Error('Use an empty HOME and run bun gbrain.ts GBRAIN_CHECKOUT NEW_OUTPUT.json');
// Small adapter for the pinned upstream checkout. Validate result shapes at the boundary.
interface Engine {
  connect(options: object): Promise<void>;
  initSchema(): Promise<void>;
  setConfig(key: string, value: string): Promise<void>;
  listPages(options: { sourceId: string; limit: number }): Promise<unknown>;
  disconnect(): Promise<void>;
}
interface Fixture {
  newSource(this: void, engine: Engine): Promise<string>;
  putPage(this: void, engine: Engine, source: string, slug: string, body: string): Promise<void>;
  page(this: void, type: string, title: string, body: string, extra: string): string;
}
type Handler = (engine: Engine, tool: string, params: object) => Promise<unknown>;
const load = (file: string): Promise<unknown> => import(resolve(root, file));
const { PGLiteEngine } = await load('src/core/pglite-engine.ts') as { PGLiteEngine: new () => Engine };
const { handleToolCall } = await load('src/mcp/server.ts') as { handleToolCall: Handler };
const { newSource, putPage, page } = await load('test/helpers/pinned-questions-fixture.ts') as Fixture;
const results = z.array(z.object({ slug: z.string() }));
const revision = execFileSync('git', ['rev-parse','HEAD'], { cwd: root, encoding: 'utf8' }).trim();
const engine = new PGLiteEngine();
const book = Book.parse(portfolio('dev'));
await engine.connect({});
try {
  await engine.initSchema();
  await engine.setConfig('embedding_disabled', 'true');
  const sourceId = await newSource(engine);
  const pages = new Map<string, string>();
  for (const doc of book.sources) {
    const slug = 'notes/' + doc.id.toLowerCase();
    await putPage(engine, sourceId, slug, page('note', '[' + doc.id + '] ' + doc.title, doc.text, 'date: ' + doc.at + '\n'));
    pages.set(slug, doc.id);
  }
  const inventory = results.parse(await engine.listPages({ sourceId, limit: 100 }));
  if (inventory.length !== pages.size || inventory.some(p => !pages.has(p.slug))) throw new Error('Incomplete inventory');
  const cache = new Map<string, string[]>();
  async function ranked(query: string) {
    const cached = cache.get(query);
    if (cached) return cached;
    const hits = results.parse(await handleToolCall(engine, 'query', { query, limit: 25, source_id: sourceId, expand: false, use_cache: false }));
    const ids = [...new Set(hits.map(h => {
      const id = pages.get(h.slug);
      if (!id) throw new Error('Unknown result');
      return id;
    }))];
    cache.set(query, ids);
    return ids;
  }
  const rows = [];
  for (const task of book.tasks) {
    const one = await ranked(task.question);
    const lists = [];
    for (const q of task.searches) lists.push(await ranked(q));
    const union = new Set<string>();
    for (let rank = 0; rank < 25; rank++) for (const list of lists) if (list[rank]) union.add(list[rank]!);
    for (const [mode, selected] of [['one', one.slice(0, 25)], ['plan', [...union].slice(0, 25)]] as const) {
      rows.push({ id: task.id, mode, selected, ...available(task, selected) });
      console.log(task.id, mode, selected.length, rows.at(-1)!.availableWeight);
    }
  }
  await writeFile(output, JSON.stringify({ revision, fingerprint: digest(book), inventory: inventory.length, rows }, null, 2), { flag: 'wx' });
} finally { await engine.disconnect(); }
