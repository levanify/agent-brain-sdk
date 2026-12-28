/** An integration check for a completed development review. No reader or API keys required.
 * Replay the observed reads, verify the originals and remap only the local source IDs. */
import { readFile } from 'node:fs/promises';
import { openDb } from '../../src/index.js';
import { withMcp, headers, type Call } from '../portfolio/mcp.js';
import { build } from './archive.js';
import { compare } from './pair.js';
import { score, response } from './score.js';

if (process.env.AGENT_BRAIN_EMBED) throw new Error('Disable hosted embeddings for the offline regression check');
const get = async <T>(name: string): Promise<T> =>
  JSON.parse(await readFile(new URL('results/' + name + '.json', import.meta.url), 'utf8')) as T;
const fixture = await get<{ seed: string; fingerprint: string; calls: Call[]; answer: unknown }>('development');
const baseline = await get<unknown>('answers');
const db = await openDb('memory:');
try {
  const key = await build(db, fixture.seed);
  if (key.fingerprint !== fixture.fingerprint) throw new Error('Development fixture changed');
  const current = await withMcp(db, key.brain, async (read, calls) => {
    const guide = await read('open', { id: 'skill://brain-research/SKILL.md' });
    if (!guide.startsWith('---\nname: brain-research\n')) throw new Error('Missing research guide');
    const index = await headers(read, fixture.calls[1]!.args);
    if (index.pages !== 1) throw new Error('Unexpected fixture pagination');
    const ids = new Map<string, string>();
    const norm = (s: string) => s.replace(/\bs_[0-9a-f]{16}\b/g, '<local-id>');
    for (const call of fixture.calls.slice(2)) {
      if (call.tool === 'search') {
        await read('search', call.args);
        continue;
      }
      const matches = index.sources.filter(s => call.result.split('\n')[2]?.startsWith(s.title + ' ('));
      if (matches.length !== 1) throw new Error('Missing or ambiguous original');
      const id = matches[0]!.sourceId;
      if (norm(await read('open', { id })) !== norm(call.result)) throw new Error('Changed evidence for ' + matches[0]!.title);
      ids.set(String(call.args.id), id);
    }
    const answer = response.parse(fixture.answer);
    for (const row of answer.cases) row.cite = row.cite.map(id => {
      const current = ids.get(id);
      if (!current) throw new Error('Unresolved citation');
      return current;
    });
    if (calls.length !== fixture.calls.length) throw new Error('Replay call count changed');
    return score(key, calls, 'dev', 'replay', answer);
  });
  const check = compare(baseline, current.run, 'supported', ['available', 'exact', 'cited']);
  if (check.drops.length || !Object.values(current.grade.calculations ?? {}).every(Boolean) ||
    current.grade.supported !== current.grade.cases) throw new Error('Research regression ' + check.drops.join(', '));
  console.log(JSON.stringify(current.grade, null, 2));
} finally { await db.close(); }
