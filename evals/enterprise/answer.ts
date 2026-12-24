/**
 * Answer the benchmark's questions with a real agent that has only the brain's tools.
 *   tsx evals/enterprise/answer.ts <questions.jsonl> <dev|test> <label> <model> [parallel]
 * AGENT_BRAIN_URL and AGENT_BRAIN_KEY name the brain. Uses the Claude Code sign-in. Continues where it stopped.
 */
import { execFile } from 'node:child_process';
import { appendFile, mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const [file = '', part = 'dev', label = 'run', model = 'sonnet', parallel = '6'] = process.argv.slice(2);
const ids = new Set((JSON.parse(await readFile(new URL('split.json', import.meta.url), 'utf8')) as Record<string, string[]>)[part]);
const out = new URL(`runs/${label}.${part}.jsonl`, import.meta.url);
await mkdir(new URL('runs/', import.meta.url), { recursive: true });
const done = new Set((await readFile(out, 'utf8').catch(() => '')).split('\n').filter(Boolean).map((l) => (JSON.parse(l) as { question_id: string }).question_id));
const queue = (await readFile(file, 'utf8')).trim().split('\n').map((l) => JSON.parse(l) as { question_id: string; question: string }).filter((q) => ids.has(q.question_id) && !done.has(q.question_id));

const cwd = await mkdtemp(join(tmpdir(), 'brain-bench-'));
const config = join(cwd, 'mcp.json');
await writeFile(config, JSON.stringify({ mcpServers: { brain: { type: 'http', url: `${process.env.AGENT_BRAIN_URL}/mcp`, headers: { Authorization: 'Bearer ${AGENT_BRAIN_KEY}' } } } }));
const system = `You answer questions for people at Redwood Inference, a company that runs AI models for its customers. The brain holds the company's chats, emails, meetings, tickets, documents and pull requests. Use only the brain. The date shown beside a source is the day it was loaded, so ignore it and go by dates inside the text.
Give the answer first, then the details that matter: exact names, numbers, conditions, steps. Be complete but brief. If the brain does not hold the answer, say so plainly.`;

const run = promisify(execFile);
type Event = { type: 'assistant'; message: { content: { type: string; name: string; input: Record<string, string> }[] } } | Out;
interface Out { type: 'result'; result: string; num_turns: number; duration_ms: number; total_cost_usd: number; is_error?: boolean; usage: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number } }
let failed = 0;
await Promise.all(Array.from({ length: Number(parallel) }, async () => {
  for (let q = queue.shift(); q; q = queue.shift()) {
    try {
      const p = run('claude', ['-p', '--output-format', 'stream-json', '--verbose', '--no-session-persistence', '--strict-mcp-config', '--mcp-config', config, '--setting-sources', '', '--model', model, '--system-prompt', system, '--tools', '', '--allowedTools', 'mcp__brain__search,mcp__brain__open,mcp__brain__related', '--max-turns', '30'], { cwd, maxBuffer: 1e8, timeout: 400_000 });
      p.child.stdin!.end(q.question);
      const events = (await p).stdout.trim().split('\n').map((l) => JSON.parse(l) as Event);
      const r = events.find((e) => e.type === 'result') as Out;
      const calls = events.flatMap((e) => (e.type === 'assistant' ? e.message.content : [])).flatMap((c) => (c.type === 'tool_use' ? [`${c.name.replace('mcp__brain__', '')} ${c.input.query ?? c.input.id ?? c.input.from ?? ''}`] : []));
      if (r.is_error || !r.result) throw new Error(r.result);
      const u = r.usage;
      await appendFile(out, `${JSON.stringify({ question_id: q.question_id, answer: r.result, turns: r.num_turns, seconds: r.duration_ms / 1000, tokens: u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + u.output_tokens, cost: r.total_cost_usd, calls })}\n`);
    } catch (e) { failed++; console.error(q.question_id, (e as Error).message.slice(0, 200)); }
  }
}));
console.log(`${label}.${part}: finished, ${failed} failed`);
