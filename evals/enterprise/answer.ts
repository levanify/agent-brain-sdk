/**
 * Answer the benchmark's questions with a real agent that has only the brain's tools.
 *   tsx evals/enterprise/answer.ts <questions.jsonl> <dev|test> <label> <model> [parallel] [effort]
 * AGENT_BRAIN_URL and AGENT_BRAIN_KEY name the brain. Uses the Claude Code sign-in. Continues where it stopped.
 */
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { ask, each } from '../agent.js';

const [file = '', part = 'dev', label = 'run', model = 'sonnet', parallel = '6', effort] = process.argv.slice(2);
const ids = new Set((JSON.parse(await readFile(new URL('split.json', import.meta.url), 'utf8')) as Record<string, string[]>)[part]);
const out = new URL(`runs/${label}.${part}.jsonl`, import.meta.url);
await mkdir(new URL('runs/', import.meta.url), { recursive: true });
const done = new Set((await readFile(out, 'utf8').catch(() => '')).split('\n').filter(Boolean).map((l) => (JSON.parse(l) as { question_id: string }).question_id));
const questions = (await readFile(file, 'utf8')).trim().split('\n').map((l) => JSON.parse(l) as { question_id: string; question: string }).filter((q) => ids.has(q.question_id) && !done.has(q.question_id));

const system = `You answer questions for people at Redwood Inference, a company that runs AI models for its customers. The brain holds the company's chats, emails, meetings, tickets, documents and pull requests. Use only the brain. Emails and meetings show the day they happened; everything else shows the day it was loaded, 24 December 2026, so for those go by dates inside the text.
Give the answer first, then the details that matter: exact names, numbers, conditions, steps. If the brain does not hold the answer, say so plainly.
Write for someone who has not seen the question: open with full sentences that name the subject and answer every part of what was asked, in the words of the source.`;
const brain = { address: `${process.env.AGENT_BRAIN_URL}/mcp`, key: process.env.AGENT_BRAIN_KEY! };
const failed = await each(questions, Number(parallel), async (q) => {
  await appendFile(out, `${JSON.stringify({ question_id: q.question_id, ...await ask(brain, q.question, { model, system, effort }) })}\n`);
});
console.log(`${label}.${part}: finished, ${failed} failed`);
