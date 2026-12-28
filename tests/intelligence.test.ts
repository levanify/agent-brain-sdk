import { expect, it } from 'vitest';
import { portfolio } from '../evals/intelligence/archive.js';
import { asksForStart, speaker, stretches } from '../evals/intelligence/follow.js';
import { timeline } from '../evals/intelligence/context.js';
import { compare, type Run } from '../evals/intelligence/pair.js';
import { score, type Key, type Answer } from '../evals/intelligence/score.js';
import type { Call } from '../evals/portfolio/mcp.js';

it('keeps chronological context in the right group, deduplicates and respects the visible budget', () => {
  const days = ['2024-01-01/A', '2024-01-03/A', '2024-01-04/A', '2024-01-05/B', '2024-01-06/C', '2024-01-08/D'];
  const ranked = [days[1]!, ...days.slice(3), days[2]!];
  const result = timeline(days)(ranked);
  expect(result.slice(0, 4)).toEqual(ranked.slice(0, 4));
  expect(result.at(-1)).toBe(days[0]);
  expect(result).toHaveLength(ranked.length);
  expect(() => timeline([...days, days[0]!])).toThrow(/unique/);
});

const sample: Run = { suite: 'test', variant: 'first', protocol: 'one', fingerprint: 'a'.repeat(64), version: 1,
  split: 'dev', rows: Array.from({ length: 10 }, (_, i) => ({ id: 'q' + i, group: 'g' + i,
    kind: i ? 'regular' : 'rare', size: 1, values: { recall: 0, any: 1 } })) };

it('compares by question ID and blocks an overall win that regresses a protected slice', () => {
  const improved = structuredClone(sample);
  improved.rows.reverse();
  for (const row of improved.rows) row.values.recall = 1;
  expect(compare(sample, improved, 'recall', ['any']).verdict).toBe('development-gain');
  improved.rows.at(-1)!.values.any = 0;
  const result = compare(sample, improved, 'recall', ['any']);
  expect(result.verdict).toBe('regression');
  expect(result.drops).toContain('rare/any');
  expect(result.losses.any).toEqual(['q0']);
  expect(compare(sample, sample, 'recall', []).verdict).toBe('inconclusive');
  expect(() => compare(sample, { ...improved, split: 'test' }, 'recall', [])).toThrow(/split/);
  expect(() => compare(sample, { ...improved, fingerprint: 'b'.repeat(64) }, 'recall', [])).toThrow(/fingerprint/);
  expect(() => compare(sample, improved, 'recall', ['bogus'])).toThrow(/measure/);
  improved.rows[0]!.id = 'q0';
  expect(() => compare(sample, improved, 'recall', [])).toThrow(/duplicate/);
});

it('scores the full roster and separates opened evidence from invented or missing citations', () => {
  const seed = 'dev/unit';
  const { rows } = portfolio(seed);
  const key: Key = { seed, brain: 'fixture', fingerprint: 'a'.repeat(64), originals: Object.fromEntries([
    'registry', 'cash-0', 'cash-1', 'risk-0', 'risk-1', 'adjust', ...rows.map(r => 'vote-' + r.year),
  ].map(k => [k, k])) };
  const calls: Call[] = Object.keys(key.originals).map(id => ({ tool: 'open', args: { id }, result: 'evidence', ms: 1 }));
  const pass = rows.find(r => r.state === 'passed')!;
  const answer: Answer = { cases: [{ code: pass.code, state: 'passed', capital: null, plan: null, cash: null,
    waiver: null, prior: null, cite: ['registry', 'vote-' + pass.year] }], shortfall: 0, settled: 0, leaders: [],
    priorShortfall: 0, capitalLoss: 0, excludingLargest: [], bestForecast: 'tie', memo: 'Not evaluated. '.repeat(8) };
  const grade = () => score(key, calls, 'dev', 'test', answer).grade;
  expect(grade()).toMatchObject({ cases: 30, available: 30, exact: 6, supported: 1, fields: 180 });
  calls.splice(calls.findIndex(c => c.args.id === 'adjust'), 1);
  expect(grade().available).toBe(27);
  answer.cases[0]!.cite.push('cash-0');
  expect(grade().supported).toBe(0);
  answer.cases.push(answer.cases[0]!);
  expect(grade).toThrow(/Duplicate/);
  expect(() => score(key, Array<Call>(33).fill(calls[0]!), 'dev', 'over')).toThrow(/call count/);
});

it('uses attributed turns for leads, leaves ties unresolved, and separates parallel activity', () => {
  expect(asksForStart('How long before they took on another assignment?')).toBe(true);
  expect(asksForStart('How many days did both new assignments consume?')).toBe(false);
  const notes = new Map([['2024-01-01/A', '[2024-01-01 10:01] Lee: I finished the sensor grid.\n[10:02] Jo: Thanks, Lee!']]);
  expect(speaker('sensor grid', notes)).toEqual({ by: 'Lee', anchor: '2024-01-01/A' });
  expect(speaker('invoice', notes)).toBeUndefined();
  notes.set('2024-01-01/B', '[10:10] Jo: I finished the sensor grid.');
  expect(speaker('sensor grid', notes)).toBeUndefined();
  const days = ['2024-01-01/A', '2024-01-01/B', '2024-01-04/A', '2024-01-05/A', '2024-01-09/A'];
  const active = new Set(days);
  active.delete(days[3]!);
  expect(stretches(days, active)).toEqual([[days[0], days[2]], [days[1]], [days[4]]]);
});
