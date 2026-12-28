/** A numeric or citation grade uses only the evidence opened at submission time. */
import { z } from 'zod';
import { opened, type Call } from '../portfolio/mcp.js';
import { book, type build } from './book.js';

export const response = z.object({
  cases: z.array(z.object({ code: z.string(), capital: z.number(), plan: z.number(), cash: z.number().nullable(),
    state: z.string(), exception: z.string(), cite: z.array(z.string()) }).strict()),
  shortfall: z.number(), capitalLoss: z.number(), netMiss: z.number(), leader: z.array(z.string()),
  excludingLargest: z.array(z.string()), memo: z.string().min(50),
}).strict();

export interface Submission { answer: z.output<typeof response>; calls: Call[] }

export function evaluate({ answer, calls }: Submission, { seed, ids }: Awaited<ReturnType<typeof build>>, compare = false) {
  if (!compare && calls.length > 16) throw new Error('Reader exceeded the call budget');
  const { rows } = book(seed);
  const read = new Set(opened(calls).map(id => id.split('#')[0]));
  const submitted = new Map(answer.cases.map(r => [r.code, r]));
  if (submitted.size !== answer.cases.length || [...submitted.keys()].some(code => !rows.some(r => r.code === code)))
    throw new Error('Extraneous or duplicate case');
  let exact = 0, supported = 0, completeEvidence = 0;
  const errors = [];
  for (const [i, expected] of rows.entries()) {
    const keys = ['roster', 'vote' + Math.floor(i / 6), ...(i < 10 ? ['statement'] : []), ...([0, 9].includes(i) ? ['revision'] : [])];
    const row = submitted.get(expected.code);
    const fields = ['capital', 'plan', 'cash', 'exception', 'state'] as const;
    const wrong = fields.filter(field => !row || row[field] !== expected[field]);
    exact += fields.length - wrong.length;
    if (keys.every(key => read.has(ids[key]))) completeEvidence++;
    const grounded = row && keys.every(key => row.cite.includes(ids[key]!)) && row.cite.every(id => read.has(id));
    if (!wrong.length && grounded) supported++;
    else errors.push({ code: expected.code, wrong, grounded });
  }
  const closed = rows.filter(r => r.cash !== null);
  const miss = (r: typeof rows[number]) => Math.max(0, r.plan - r.cash!);
  const sum = (fn: (r: typeof rows[number]) => number) => closed.reduce((n, r) => n + fn(r), 0);
  const top = (exclude?: typeof rows[number]) => {
    const groups = new Map<string, number>();
    for (const r of closed) if (r !== exclude && r.exception !== 'none')
      groups.set(r.exception, (groups.get(r.exception) ?? 0) + miss(r));
    return [...groups].filter(([, n]) => n === Math.max(...groups.values())).map(([key]) => key).sort();
  };
  const largest = closed.toSorted((a, b) => miss(b) - miss(a) || a.code.localeCompare(b.code))[0]!;
  const outcomes = [answer.shortfall === sum(miss), answer.capitalLoss === sum(r => Math.max(0, r.capital - r.cash!)),
    answer.netMiss === sum(r => r.plan - r.cash!), JSON.stringify(answer.leader.sort()) === JSON.stringify(top()),
    JSON.stringify(answer.excludingLargest.sort()) === JSON.stringify(top(largest))];
  if (compare) return { calls: calls.length, ms: calls.reduce((n, c) => n + c.ms, 0), completeEvidence, cases: rows.length };
  return { exact, fields: rows.length * 5, supported, completeEvidence, cases: rows.length, outcomes, errors,
    calls: calls.length, ms: calls.reduce((n, c) => n + c.ms, 0), memo: 'ungraded' };
}
