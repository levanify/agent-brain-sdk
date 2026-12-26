/** A real agent (Claude Code, with its own sign-in) that has nothing but a brain, for the benchmarks. */
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const cwd = await mkdtemp(join(tmpdir(), 'brain-bench-'));
interface Usage { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number }
interface Out { type: 'result'; result: string; num_turns: number; duration_ms: number; total_cost_usd: number; is_error?: boolean; usage: Usage; structured_output?: unknown }
type Event = { type: 'system'; subtype: string; tools?: string[] } | { type: 'assistant'; message: { content: { type: string; name: string; input: Record<string, string> }[] } } | Out;
export interface Answer { answer: string; turns: number; seconds: number; tokens: number; cost: number; calls: string[] }

async function claude(args: string[], prompt: string, timeout: number): Promise<string> {
  const p = run('claude', ['-p', '--no-session-persistence', '--strict-mcp-config', '--setting-sources', '', ...args], { cwd, maxBuffer: 1e8, timeout, env: { ...process.env, MCP_TIMEOUT: '120000' } });
  p.child.stdin!.end(prompt);
  return (await p).stdout;
}

/** Ask with only the brain's reading tools. */
export async function ask(brain: { address: string; key: string }, question: string, options: { model: string; system: string; effort?: string | undefined; without?: string[] | undefined }): Promise<Answer> {
  const config = join(cwd, `mcp.${randomUUID()}.json`);
  await writeFile(config, JSON.stringify({ mcpServers: { brain: { type: 'http', url: brain.address, headers: { Authorization: `Bearer ${brain.key}` } } } }), { mode: 0o600 });
  const events = (await claude(['--output-format', 'stream-json', '--verbose', '--mcp-config', config, '--model', options.model, ...(options.effort ? ['--effort', options.effort] : []), '--system-prompt', options.system,
    '--tools', '', '--allowedTools', ['search', 'entities', 'open', 'related'].filter((t) => !options.without?.includes(t)).map((t) => `mcp__brain__${t}`).join(','), ...(options.without?.length ? ['--disallowedTools', options.without.map((t) => `mcp__brain__${t}`).join(',')] : []), '--max-turns', '60'], question, 900_000)).trim().split('\n').map((l) => JSON.parse(l) as Event);
  // Claude starts without a server that is too slow to greet it, and then answers with nothing to go on. That is no answer of the brain's.
  if (!events.some((e) => e.type === 'system' && e.subtype === 'init' && e.tools?.includes('mcp__brain__search'))) throw new Error('The brain was not connected. Run this again to ask what is missing.');
  const r = events.find((e) => e.type === 'result') as Out;
  if (r.is_error || !r.result) throw new Error(r.result);
  const calls = events.flatMap((e) => (e.type === 'assistant' ? e.message.content : [])).flatMap((c) => (c.type === 'tool_use' ? [`${c.name.replace('mcp__brain__', '')} ${c.input.query ?? c.input.id ?? c.input.from ?? c.input.words ?? c.input.type ?? ''}${['about', 'within', 'all', 'around', 'page', 'kind', 'after', 'before', 'person'].filter((k) => c.input[k] !== undefined).map((k) => ` ${k}=${JSON.stringify(c.input[k])}`).join('')}`] : []));
  const u = r.usage;
  return { answer: r.result, turns: r.num_turns, seconds: r.duration_ms / 1000, tokens: u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + u.output_tokens, cost: r.total_cost_usd, calls };
}

/** One answer in a fixed shape, with no tools: for marking. */
export async function mark<T>(model: string, system: string, prompt: string, properties: Record<string, unknown>): Promise<T> {
  const schema = { type: 'object', additionalProperties: false, required: Object.keys(properties), properties };
  return (JSON.parse(await claude(['--output-format', 'json', '--tools', '', '--model', model, '--system-prompt', system, '--json-schema', JSON.stringify(schema)], prompt, 240_000)) as { structured_output: T }).structured_output;
}

/** Run a job for each item, so many at a time. A failure is reported and does not stop the rest. */
export async function each<T>(items: T[], parallel: number, job: (item: T) => Promise<void>): Promise<number> {
  const queue = [...items];
  let failed = 0;
  await Promise.all(Array.from({ length: parallel }, async () => {
    for (let q = queue.shift(); q; q = queue.shift()) await job(q).catch((e: Error) => { failed++; console.error(JSON.stringify(q).slice(0, 60), e.message.slice(0, 200)); });
  }));
  return failed;
}
