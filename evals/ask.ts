/**
 * Ask a real agent the questions, with a brain or with the plain files, and mark the answers.
 *   tsx evals/ask.ts brain <label> <agent model>     AGENT_BRAIN_URL and AGENT_BRAIN_KEY name the brain
 *   tsx evals/ask.ts files <label> <agent model> [folder]     the same agent with Read, Grep and Glob over evals/corpus
 * Uses the Claude Code sign-in. Results go to evals/results/<label>.json.
 */
import { execFile } from 'node:child_process';
import { cp, mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

interface Question { id: string; kind: string; ask: string; expect: string[]; stale?: string[] }
interface Out { result: string; num_turns: number; duration_ms: number; total_cost_usd: number; usage: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number }; structured_output?: unknown }
const [arm = 'brain', label = 'brain', model = 'sonnet'] = process.argv.slice(2);
const questions = JSON.parse(await readFile(new URL('questions.json', import.meta.url), 'utf8')) as Question[];
const cwd = await mkdtemp(join(tmpdir(), 'brain-ask-'));
if (arm === 'files') await cp(process.argv[5] ?? fileURLToPath(new URL('corpus', import.meta.url)), join(cwd, 'files'), { recursive: true });
const config = join(cwd, 'mcp.json');
await writeFile(config, JSON.stringify({ mcpServers: arm === 'brain' ? { brain: { type: 'http', url: `${process.env.AGENT_BRAIN_URL}/mcp`, headers: { Authorization: 'Bearer ${AGENT_BRAIN_KEY}' } } } : {} }));

const run = promisify(execFile);
async function claude(prompt: string, extra: string[]): Promise<Out> {
  const p = run('claude', ['-p', '--output-format', 'json', '--no-session-persistence', '--strict-mcp-config', '--mcp-config', config, '--setting-sources', '', ...extra], { cwd, maxBuffer: 1e8, timeout: 240_000 });
  p.child.stdin!.end(prompt);
  return JSON.parse((await p).stdout) as Out;
}
const tools = arm === 'brain' ? ['--tools', '', '--allowedTools', 'mcp__brain__search,mcp__brain__open,mcp__brain__related'] : ['--tools', 'Read,Grep,Glob', '--allowedTools', 'Read,Grep,Glob'];
const system = `You answer questions for the emerging technology team at Harbourline (the asker is on that team, so "we" is them). Today is 24 December 2026. Use ${arm === 'brain' ? 'the brain tools' : 'the files in ./files, which hold the team\'s emails, meetings and documents'}. Answer in at most three sentences, with the source. If it is not there, say so.`;

const answers: { q: Question; answer: string; turns: number; seconds: number; tokens: number; cost: number }[] = [];
const queue = [...questions];
await Promise.all(Array.from({ length: 5 }, async () => {
  for (let q = queue.shift(); q; q = queue.shift()) {
    const r = await claude(q.ask, ['--model', model, '--system-prompt', system, ...tools]).catch((e: Error) => ({ result: `FAILED ${e.message.slice(0, 200)}`, num_turns: 0, duration_ms: 0, total_cost_usd: 0, usage: { input_tokens: 0, output_tokens: 0 } }) as Out);
    const u = r.usage;
    answers.push({ q, answer: r.result, turns: r.num_turns, seconds: r.duration_ms / 1000, tokens: u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + u.output_tokens, cost: r.total_cost_usd });
  }
}));
answers.sort((a, b) => questions.indexOf(a.q) - questions.indexOf(b.q));

const verdicts = await claude(answers.map(({ q, answer }) => `<item id="${q.id}">\nQuestion: ${q.ask}\nMust say: ${q.expect.join('; ')}\n${q.stale ? `Wrong if given as the present answer: ${q.stale.join('; ')}\n` : ''}Answer: ${answer}\n</item>`).join('\n\n'), [
  '--model', 'opus', '--tools', '', '--system-prompt', 'You mark answers. "right": says everything required, in any wording, and nothing that contradicts it. "partly": some of it. "wrong": missing, contradicts it, or gives an outdated value as present. For "not known", right means the answer says it is not recorded and does not make something up.',
  '--json-schema', JSON.stringify({ type: 'object', additionalProperties: false, required: ['marks'], properties: { marks: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'mark', 'why'], properties: { id: { type: 'string' }, mark: { enum: ['right', 'partly', 'wrong'] }, why: { type: 'string' } } } } } })]);
const marks = new Map((verdicts.structured_output as { marks: { id: string; mark: string; why: string }[] }).marks.map((m) => [m.id, m]));

const n = answers.length;
const mean = (f: (a: (typeof answers)[number]) => number) => Math.round((answers.reduce((s, a) => s + f(a), 0) / n) * 100) / 100;
const summary = { label, arm, model, right: answers.filter((a) => marks.get(a.q.id)?.mark === 'right').length, partly: answers.filter((a) => marks.get(a.q.id)?.mark === 'partly').length, of: n, turns: mean((a) => a.turns), seconds: mean((a) => a.seconds), tokens: Math.round(mean((a) => a.tokens)), cost: Math.round(answers.reduce((s, a) => s + a.cost, 0) * 1000) / 1000 };
await mkdir(new URL('results/', import.meta.url), { recursive: true });
await writeFile(new URL(`results/${label}.json`, import.meta.url), JSON.stringify({ summary, answers: answers.map((a) => ({ id: a.q.id, ask: a.q.ask, answer: a.answer, mark: marks.get(a.q.id)?.mark, why: marks.get(a.q.id)?.why, turns: a.turns })) }, null, 2));
console.log(JSON.stringify(summary));
for (const a of answers) if (marks.get(a.q.id)?.mark !== 'right') console.log(`${a.q.id} ${marks.get(a.q.id)?.mark}: ${marks.get(a.q.id)?.why}\n   ${a.answer.replace(/\s+/g, ' ').slice(0, 400)}`);
