/**
 * OrgMemBench: who decided what, when and why, and what replaced it, over one company's papers.
 *   tsx evals/orgmem/run.ts feed <folder> <documents.jsonl> [organiser]    without an organiser the brain is search only
 *   tsx evals/orgmem/run.ts ask <folder> <questions.jsonl> <out.jsonl> [model]
 *   tsx evals/orgmem/run.ts judge <questions.jsonl> <out.jsonl>...
 * The documents come from the benchmark's own loader, so every system gets the same text, date and author.
 */
import { appendFile, readFile, rm, writeFile } from 'node:fs/promises';
import { serve } from '@hono/node-server';
import { authenticate, Brain, createApp, createBrain, openDb, organiserFrom } from '../../src/index.js';
import { ask, each, mark } from '../agent.js';

const [step, ...args] = process.argv.slice(2);
const jsonl = async <T>(path: string) => (await readFile(path, 'utf8').catch(() => '')).split('\n').filter(Boolean).map((l) => JSON.parse(l) as T);
interface Q { id: string; category: string; text: string; ground_truth_answer: unknown; rubric_subpoints: { id: string; max_score?: number; weight?: number; criterion: string; fail_criterion?: string; fail_if?: string }[] }

if (step === 'feed') {
  const [folder = '', documents = '', spec] = args;
  await rm(folder, { recursive: true, force: true });
  const db = await openDb(folder);
  const { key } = await createBrain(db, { slug: 'helix', name: 'Helix Logistics', purpose: 'What Helix Logistics, a freight software company, decided, who decided it and why.' }, 'Bench');
  await writeFile(`${folder}.key`, key, { mode: 0o600 });
  const brain = new Brain(db, { organiser: organiserFrom(spec), embedder: null }, (await authenticate(db, key)));
  const KIND: Record<string, string> = { slack_thread: 'chat', email_thread: 'email', meeting_notes: 'meeting', meeting_transcript: 'meeting' };
  for (const d of await jsonl<{ slot_id: string; source_type: string; text: string; timestamp: string | null; author: string | null }>(documents)) {
    await brain.feed({ key: `bench:${d.slot_id}`, kind: (KIND[d.source_type] ?? 'document') as 'document', title: /^#+\s*(.+)/m.exec(d.text)?.[1] ?? d.source_type.replace('_', ' '), text: d.text, author: d.author ?? undefined, at: d.timestamp ? new Date(d.timestamp) : undefined });
  }
  const t = Date.now();
  for (let left = spec ? Infinity : 0; left;) {
    await brain.tend({ skills: false });
    const o = await brain.overview();
    if (o.pending >= left) throw new Error(`Stuck with ${o.pending} not organised.`);
    left = o.pending;
    console.log(`${Math.round((Date.now() - t) / 1000)} s: ${o.claims} claims, ${o.entities} people and things, ${o.pending} left`);
  }
  await db.close();
} else if (step === 'ask') {
  const [folder = '', file = '', out = '', model = 'sonnet'] = args;
  const db = await openDb(folder);
  const port = 4900 + (process.pid % 90);
  const url = `http://127.0.0.1:${port}`;
  const server = serve({ fetch: (await createApp({ db, models: { organiser: null, embedder: null }, origin: url, webDir: 'web', log: () => {} })).fetch, hostname: '127.0.0.1', port });
  const key = await readFile(`${folder}.key`, 'utf8');
  const done = new Set((await jsonl<{ id: string }>(out)).map((a) => a.id));
  const system = 'You answer questions about Helix Logistics, a freight software company. Use only the brain, which holds its chats, emails, meetings and documents. Answer every part of the question directly, with exact names, dates, decisions and reasons. If the brain does not hold something, say so.';
  const failed = await each((await jsonl<Q>(file)).filter((q) => !done.has(q.id)), 6, async (q) => { await appendFile(out, `${JSON.stringify({ id: q.id, ...await ask({ url, key }, q.text, { model, system }) })}\n`); });
  console.log(`${out}: ${failed} failed`);
  server.close(); await db.close();
} else {
  // The benchmark's own instructions and marks (orgmembench/judge.py), with today's Sonnet as the judge.
  const judge = 'You are a rigorous, impartial benchmark judge for an organizational-memory QA task. You score a candidate answer against a known ground truth and a rubric. Be strict: award a subpoint only to the extent its criterion is genuinely satisfied. Reward correct, supported answers; penalize confident claims that are unsupported or contradict the ground truth.';
  const questions = new Map((await jsonl<Q>(args[0]!)).map((q) => [q.id, q]));
  for (const path of args.slice(1)) {
    const have = new Map((await jsonl<{ id: string; score: number }>(`${path}.marks`)).map((m) => [m.id, m.score]));
    await each((await jsonl<{ id: string; answer: string }>(path)).filter((a) => !have.has(a.id)), 10, async (a) => {
      const q = questions.get(a.id)!;
      const parts = q.rubric_subpoints;
      const { scores, reason } = await mark<{ scores: number[]; reason: string }>(process.env.JUDGE ?? 'sonnet', judge, `Question (${q.category}):\n${q.text}\n\nGROUND TRUTH (authoritative):\n${JSON.stringify(q.ground_truth_answer, null, 2)}\n\nRUBRIC SUBPOINTS (score each from 0.0 to 1.0 = fraction of the criterion met, in this order):\n${JSON.stringify(parts.map((p) => ({ id: p.id, criterion: p.criterion, fail_criterion: p.fail_criterion ?? p.fail_if ?? '' })), null, 2)}\n\nCANDIDATE ANSWER (from the system under test):\n"""\n${a.answer.slice(0, 6000)}\n"""`,
        { scores: { type: 'array', minItems: parts.length, maxItems: parts.length, items: { type: 'number', minimum: 0, maximum: 1 } }, reason: { type: 'string' } });
      const weight = (p: Q['rubric_subpoints'][number]) => p.max_score ?? p.weight ?? 1;
      const score = parts.reduce((s, p, i) => s + weight(p) * scores[i]!, 0) / parts.reduce((s, p) => s + weight(p), 0);
      have.set(a.id, score);
      await appendFile(`${path}.marks`, `${JSON.stringify({ id: a.id, score, scores, reason })}\n`);
    });
    const mean = (ids: string[]) => (ids.reduce((s, id) => s + have.get(id)!, 0) / ids.length).toFixed(3);
    const ids = [...have.keys()];
    console.log(path.split('/').at(-1), `n=${ids.length}`, mean(ids), ...[...new Set(ids.map((i) => questions.get(i)!.category))].sort().map((c) => `${c} ${mean(ids.filter((i) => questions.get(i)!.category === c))}`));
  }
}
