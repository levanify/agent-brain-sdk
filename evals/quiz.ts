/** Questions with known answers: a real agent answers each through the brain's own MCP server, and a model marks it. */
import { mkdir, writeFile } from 'node:fs/promises';
import type { Db } from '../src/core/db.js';
import { ask, each, mark, type Answer } from './agent.js';
import { serveTo } from './bench.js';

/** `not`: wrong if it is given as the answer. `brain`: the id of the one to ask. */
export interface Asked { id: string; brain: string; ask: string; expect: string; not?: string | undefined; system: string }
export type Marked = Answer & { q: Asked; mark: 'right' | 'partly' | 'wrong'; why: string };
const MARKER = `You mark an answer against the known answer to the same question. "right": it gives all that the known answer gives, in any wording. More detail is fine. "partly": only some of it. "wrong": it is missing, or says otherwise, or gives as true what is said to be wrong. What stands in brackets in the known answer may be left out.`;

export async function quiz(db: Db, questions: Asked[], options: { model: string; label: string; parallel?: number; without?: string[] }): Promise<Marked[]> {
  const server = await serveTo(db);
  const done: Marked[] = [];
  const failed = await each(questions, options.parallel ?? 8, async (q) => {
    const a = await ask(server.at(q.brain), q.ask, { model: options.model, system: q.system, without: options.without });
    const m = await mark<Pick<Marked, 'mark' | 'why'>>('opus', MARKER, `Question: ${q.ask}\nKnown answer: ${q.expect}\n${q.not ? `Wrong: ${q.not}\n` : ''}Answer to mark: ${a.answer}`, { mark: { enum: ['right', 'partly', 'wrong'] }, why: { type: 'string' } });
    done.push({ ...a, q, ...m });
  });
  server.close();
  const count = (m: string) => done.filter((a) => a.mark === m).length;
  const mean = (f: (a: Answer) => number) => Math.round((done.reduce((s, a) => s + f(a), 0) / done.length) * 10) / 10;
  await mkdir(new URL('results/', import.meta.url), { recursive: true });
  await writeFile(new URL(`results/${options.label}.json`, import.meta.url), JSON.stringify(done.map(({ q, ...a }) => ({ id: q.id, ask: q.ask, expect: q.expect, ...a })), null, 1));
  console.log(JSON.stringify({ label: options.label, model: options.model, right: count('right'), partly: count('partly'), wrong: count('wrong'), of: questions.length, failed, steps: mean((a) => a.turns), seconds: mean((a) => a.seconds), tokens: mean((a) => a.tokens) }));
  for (const a of done.filter((d) => d.mark !== 'right')) console.log(`\n${a.q.id} ${a.mark}: ${a.q.ask}\n   known: ${a.q.expect}\n   said:  ${a.answer.replace(/\s+/g, ' ').slice(0, 400)}\n   ${a.why.slice(0, 250)}`);
  return done;
}
