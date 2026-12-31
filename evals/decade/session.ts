/** Reader channel over stdio. Keep this process, database and run directory on the operator side. */
import { createInterface } from 'node:readline';
import { mkdir } from 'node:fs/promises';
import { BatchInput } from '../../src/index.js';
import { received } from './receipts.js';
import { z } from 'zod';
import { withMcp, type ReadTool } from '../portfolio/mcp.js';
import { hash } from '../scorecard/suites.js';
import { brief, budgets, submission, type Question } from './contract.js';
import { check, connect, directory, get, write, type Study } from './store.js';
import type { Trace, Trial } from './grade.js';

export const request = z.discriminatedUnion('tool', [
  z
    .object({
      tool: z.literal('open'),
      args: z.union([
        z.custom<{ ids: string[] }>((sent) => BatchInput.safeParse(sent).success),
        z.object({ id: z.string().regex(/^(?:s_[a-f0-9]{16}|skill:\/\/brain-research\/SKILL\.md)$/) }).strict(),
      ]),
    })
    .strict(),
  z.object({ tool: z.literal('search'), args: z.record(z.string(), z.unknown()).refine((a) => !('brain' in a)) }).strict(),
  z.object({ tool: z.literal('submit'), answer: submission }).strict(),
]);
const currentSource = z.object({
  kind: z.literal('source'),
  sourceId: z.string(),
  partial: z.literal(false),
  unread: z.literal(false),
  waiting: z.null(),
  replacedBy: z.null(),
});
export function channel(q: Question, read: ReadTool) {
  const trace: Trace[] = [],
    trials: Trial[] = [];
  return {
    trials,
    trace,
    async send(message: unknown) {
      const req = request.parse(message);
      const cap = budgets[trials.length];
      if (!cap) throw new Error('Closed');
      if (req.tool === 'submit') {
        if (!trace.length || Object.keys(req.answer.values).some((k) => !q.fields.includes(k)))
          throw new Error('Read evidence and use declared fields');
        trials.push({ id: q.id, trace: [...trace], budget: cap, answer: req.answer });
        return { submitted: cap, remaining: (budgets[trials.length] ?? trace.length) - trace.length };
      }
      if (trace.length >= cap) throw new Error('Submit the current checkpoint');
      const start = performance.now();
      let text: string, structured: unknown;
      let delivered: Pick<Trace, 'ids' | 'id'> = {};
      try {
        text = await read(req.tool, req.args, (data) => {
          structured = data;
        });
        if (req.tool === 'open' && structured) {
          if ('ids' in req.args) delivered = { ids: [...received(req.args.ids, structured, text).keys()] };
          else {
            const source = currentSource.safeParse(structured);
            if (
              source.success &&
              source.data.sourceId === req.args.id &&
              text.startsWith('<agent-brain>\n') &&
              text.endsWith('\n</agent-brain>')
            )
              delivered = { id: req.args.id };
          }
        }
      } catch {
        text = 'Request failed. Check tool arguments.';
      }
      trace.push({
        tool: req.tool,
        ...delivered,
        ms: Math.round(performance.now() - start),
        chars: text.length,
        digest: hash([req, text]),
      });
      return { text, remaining: cap - trace.length };
    },
  };
}

export async function session(label: string, question: string, name: string) {
  const dir = directory(label);
  const study = await get<Study>(dir, 'operator');
  const q = study.keys.find((k) => k.question.id === question)?.question;
  if (!q) throw new Error('Use a question ID from questions.json');
  const folder = new URL(check(name) + '/', dir);
  await mkdir(folder, { mode: 0o700 });
  const db = await connect(dir);
  try {
    await withMcp(db, study.brain, async (read) => {
      const s = channel(q, read);
      const emit = (value: unknown) => console.log(JSON.stringify(value));
      emit({ brief: study.brief ?? brief, question: q, budgets, guide: 'skill://brain-research/SKILL.md' });
      const input = createInterface({ input: process.stdin, terminal: false });
      const transcript = [];
      for await (const line of input) {
        let m: unknown, reply: unknown;
        try {
          if (line.length > 100000) throw new Error('Too large');
          m = JSON.parse(line) as unknown;
          reply = await s.send(m);
        } catch {
          emit({ error: 'Invalid request, answer or budget. Use search, open or submit.' });
          continue;
        }
        transcript.push({ m, reply });
        if (typeof reply === 'object' && reply && 'submitted' in reply)
          await write(folder, 'checkpoint-' + String(reply.submitted), { transcript, trial: s.trials.at(-1) });
        emit(reply);
        if (s.trials.length === budgets.length) break;
      }
      input.close();
      process.stdin.pause();
    });
  } finally {
    await db.close();
  }
}
