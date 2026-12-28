import { z } from 'zod';
import { type Call, opened } from '../portfolio/mcp.js';
import { hash } from '../scorecard/suites.js';
import { portfolio, type build } from './archive.js';
import type { Run } from './pair.js';

export const budget = 32;
export type Key = Awaited<ReturnType<typeof build>>;
const value = z.number().nullable();
const row = z.object({ code: z.string(), state: z.enum(['closed', 'disputed', 'open', 'passed']),
  capital: value, plan: value, cash: value, waiver: z.string().nullable(), prior: z.boolean().nullable(),
  cite: z.array(z.string()).max(7) }).strict();
export const response = z.object({
  cases: z.array(row).max(100), settled: z.number(), shortfall: z.number(), capitalLoss: z.number(),
  leaders: z.array(z.string()), excludingLargest: z.array(z.string()), priorShortfall: z.number(),
  bestForecast: z.enum(['Lin', 'Kai', 'tie']), memo: z.string().trim().min(80).max(5000),
}).strict();
export type Answer = z.output<typeof response>;

function evidenceKeys(r: ReturnType<typeof portfolio>['rows'][number]) {
  const batch = r.year < 2020 ? 0 : 1;
  return ['registry', 'vote-' + r.year, ...(r.state === 'passed' ? [] : ['risk-' + batch]),
    ...(['closed', 'disputed'].includes(r.state) ? ['cash-' + batch] : []), ...(r.corrected ? ['adjust'] : [])];
}

/** Separate evidence availability, exact answers and citations. Neither the answer nor the calls supply the roster. */
export function score(key: Key, calls: Call[], split: Run['split'], variant: string, submission?: Answer) {
  if (!calls.length || calls.length > budget) throw new Error('Invalid call count');
  const seen = new Set(opened(calls));
  const { rows } = portfolio(key.seed);
  const answer = submission && response.parse(submission);
  const supplied = new Map(answer?.cases.map(r => [r.code, r]));
  if (answer && (supplied.size !== answer.cases.length || [...supplied.keys()].some(c => !rows.some(r => r.code === c))))
    throw new Error('Duplicate or unknown case');
  const fields = ['capital', 'cash', 'plan', 'state', 'waiver', 'prior'] as const;
  let exact = 0, supported = 0, available = 0, cited = 0;
  const errors = [];
  const results: Run['rows'] = [];
  for (const r of rows) {
    const sources = evidenceKeys(r).map(k => {
      if (!key.originals[k]) throw new Error('Unresolved evidence');
      return key.originals[k];
    });
    const complete = sources.every(id => seen.has(id));
    if (complete) available++;
    const got = supplied.get(r.code);
    const wrong = fields.filter(field => !got || got[field] !== r[field]);
    const valid = !!got && complete && sources.every(id => got.cite.includes(id)) &&
      got.cite.every(id => sources.includes(id)) && sources.length === got.cite.length;
    exact += fields.length - wrong.length;
    if (valid) cited++;
    if (valid && !wrong.length) supported++;
    if (answer && (!valid || wrong.length)) errors.push({ code: r.code, wrong, citations: valid });
    results.push({ id: hash(r.code), kind: r.state, group: hash(r.year), size: sources.length,
      values: { available: Number(complete), ...(answer ? { exact: (fields.length - wrong.length) / fields.length,
        cited: Number(valid), supported: Number(valid && !wrong.length) } : {}) } });
  }
  const closed = rows.filter(r => r.state === 'closed');
  type Deal = typeof closed[number];
  const sum = (fn: (r: Deal) => number) => closed.reduce((s, r) => s + fn(r), 0);
  const miss = (r: Deal) => Math.max(0, r.plan! - r.cash!);
  const leaders = (omit?: Deal) => {
    const groups = new Map<string, number>();
    for (const r of closed) if (r !== omit && r.waiver && r.waiver !== 'none')
      groups.set(r.waiver, (groups.get(r.waiver) ?? 0) + miss(r));
    return [...groups].filter(([, total]) => total === Math.max(...groups.values())).map(([k]) => k).sort();
  };
  const top = closed.toSorted((a, b) => miss(b) - miss(a) || a.code.localeCompare(b.code))[0]!;
  const relativeError = sum(r => Math.abs(r.lin - r.cash!) - Math.abs(r.kai - r.cash!));
  const calculations = answer && {
    settled: answer.settled === closed.length, shortfall: answer.shortfall === sum(miss),
    capitalLoss: answer.capitalLoss === sum(r => Math.max(0, r.capital! - r.cash!)),
    priorShortfall: answer.priorShortfall === sum(r => r.prior ? miss(r) : 0),
    leaders: JSON.stringify(answer.leaders.toSorted()) === JSON.stringify(leaders()),
    excludingLargest: JSON.stringify(answer.excludingLargest.toSorted()) === JSON.stringify(leaders(top)),
    bestForecast: answer.bestForecast === (relativeError === 0 ? 'tie' : relativeError < 0 ? 'Lin' : 'Kai'),
  };
  const run: Run = { version: 1, suite: 'north-sound', split, protocol: 'review-mcp-v2', variant,
    fingerprint: key.fingerprint, rows: results };
  return { run, grade: { cases: rows.length, available, calls: calls.length, opens: seen.size,
    ms: calls.reduce((a, c) => a + c.ms, 0), chars: calls.reduce((a, c) => a + c.result.length, 0),
    ...(answer ? { exact, fields: fields.length * rows.length, cited, supported, calculations, errors, memo: 'ungraded' } : {}) } };
}
