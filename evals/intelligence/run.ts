/** Run as a trusted operator. Only relay the brief, schema and MCP responses to a blind reader. */
import { createInterface } from 'node:readline';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { z } from 'zod';
import { openDb } from '../../src/index.js';
import { withMcp, type Call } from '../portfolio/mcp.js';
import { brief, build } from './archive.js';
import { budget, response, score, type Key, type Answer } from './score.js';

const [label, cmd, ...args] = process.argv.slice(2);
if (!label || !/^[\w-]+$/.test(label) || !cmd || process.env.AGENT_BRAIN_EMBED)
  throw new Error('Use run.ts LABEL new|read|session|submit|grade|control without an embedding service');
const root = new URL('runs/' + label + '/', import.meta.url);
const get = async <T>(name: string): Promise<T> => JSON.parse(await readFile(new URL(name + '.json', root), 'utf8')) as T;
const put = async (name: string, data: unknown, replace = false) =>
  writeFile(new URL(name + '.json', root), JSON.stringify(data, null, 2), { flag: replace ? 'w' : 'wx', mode: 0o600 });
const closed = () => existsSync(new URL('submission.json', root));
const uri = 'skill://brain-research/SKILL.md';
type Manifest = { brain: string; split: 'dev' | 'test' };
const variant = label;
async function submit(input: unknown) {
  const answer = response.parse(input);
  const calls = await get<Call[]>('calls');
  if (!calls.length || calls.length > budget) throw new Error('Invalid transcript');
  await put('submission', { answer, calls });
}
if (cmd === 'submit') {
  await submit(JSON.parse(await readFile(args[0]!, 'utf8')));
} else if (cmd === 'grade') {
  const { answer, calls } = await get<{ answer: Answer; calls: Call[] }>('submission');
  const { split } = await get<Manifest>('manifest');
  const key = await get<Key>('sealed');
  const candidate = score(key, calls, split, variant, answer);
  const control = score(key, await get<Call[]>('control'), split, 'direct');
  await put('answers', candidate.run, true);
  await put('direct', control.run, true);
  await put('evidence', score(key, calls, split, variant).run, true);
  const report = { fingerprint: key.fingerprint, split, candidate: candidate.grade, direct: control.grade };
  await put('grades', report, true);
  console.log(JSON.stringify(report, null, 2));
} else {
  if (cmd === 'new') {
    await mkdir(new URL('../', root), { recursive: true });
    await mkdir(root, { mode: 0o700 });
  } else if (!existsSync(new URL('manifest.json', root))) throw new Error('Unknown run');
  if ((cmd === 'read' || cmd === 'session') && closed()) throw new Error('Submission frozen');
  const db = await openDb(decodeURIComponent(new URL('db', root).pathname));
  try {
    if (cmd === 'new') {
      const split = z.enum(['dev', 'test']).parse(args[0]);
      const seed = split + '/' + (process.env.REVIEW_SEED ?? randomBytes(16).toString('hex'));
      const key = await build(db, seed);
      await put('sealed', key);
      await put('calls', []);
      await put('manifest', { brain: key.brain, split });
      console.log(brief, 'Call budget', budget);
    } else {
      const { brain } = await get<Manifest>('manifest');
      await withMcp(db, brain, async (read, session) => {
        if (cmd === 'control') {
          if (!closed()) throw new Error('Submit before running the control');
          const target = (await get<{ calls: Call[] }>('submission')).calls.length;
          let raw: unknown;
          await read('search', { query: brief, limit: Math.max(1, target - 1) }, data => { raw = data; });
          const ranked = z.object({ kind: z.literal('ranked'), sources: z.array(z.object({ sourceId: z.string() })) }).parse(raw);
          for (const id of [...new Set(ranked.sources.map(s => s.sourceId))].slice(0, target - 1)) await read('open', { id });
          await put('control', session);
        } else if (cmd === 'session') {
          // Only pass this pipe to a reader. The operator owns the database, keys and grading commands.
          const calls = await get<Call[]>('calls');
          const emit = (item: unknown) => console.log(JSON.stringify(item));
          const action = z.discriminatedUnion('tool', [
            z.object({ tool: z.literal('open'), args: z.object({ id: z.string().min(1).max(300) }).strict() }).strict(),
            z.object({ tool: z.literal('search'), args: z.record(z.string(), z.unknown()) }).strict(),
            z.object({ tool: z.literal('submit'), answer: response }).strict(),
          ]);
          emit({ brief, remaining: budget - calls.length, guide: uri });
          const input = createInterface({ input: process.stdin, terminal: false });
          for await (const line of input) {
            let request: z.output<typeof action>;
            try {
              if (line.length > 100_000) throw new Error('Too large');
              request = action.parse(JSON.parse(line));
            } catch { emit({ error: 'Invalid request. Use search, open or submit with the specified schema.' }); continue; }
            if (request.tool === 'submit') {
              if (!calls.length) { emit({ error: 'Read the evidence first.' }); continue; }
              await submit(request.answer);
              emit({ submitted: true });
              break;
            }
            if (calls.length >= budget) { emit({ error: 'Call budget exhausted. Submit your answer.' }); continue; }
            let result: string;
            try { result = await read(request.tool, request.args); }
            catch { emit({ error: 'Read failed. Check the arguments and assigned source.' }); continue; }
            calls.push(session.at(-1)!);
            await put('calls', calls, true);
            emit({ result, remaining: budget - calls.length });
          }
          process.stdin.pause();
        } else if (cmd === 'read') {
          const calls = await get<Call[]>('calls');
          for (const arg of args) {
            if (calls.length >= budget) throw new Error('Call budget exhausted');
            const search = arg.trimStart().startsWith('{');
            const params = search ? z.record(z.string(), z.unknown()).parse(JSON.parse(arg)) : { id: arg === 'guide' ? uri : arg };
            const result = await read(search ? 'search' : 'open', params);
            calls.push(session.at(-1)!);
            await put('calls', calls, true);
            console.log('Call', calls.length, arg, result);
          }
        } else throw new Error('Unknown command');
      });
    }
  } finally { await db.close(); }
}
