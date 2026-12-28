import { expect, it } from 'vitest';
import { againstReference, delta, metrics, pair, summary, type Row } from '../evals/scorecard/metrics.js';
import { handoffs, lifecycle } from '../evals/scorecard/handoffs.js';
import { testDb } from './helpers.js';

const row: Row = { id: 'one', kind: 'bridge', query: 'Which contractor?', gold: ['a', 'b'], ranked: ['x', 'x', 'a'], ms: 8, weak: false };
const run = { suite: 'sample', version: 1, split: 'dev', fingerprint: 'same', rows: [row] };

it('counts distinct sources, and requires all evidence for a complete hit', () => {
  const score = metrics(row);
  expect(score).toMatchObject({ rr10: .5, recall10: .5, all10: 0 });
  expect(score.ndcg10).toBeCloseTo(1 / Math.log2(3) / (1 + 1 / Math.log2(3)));
  expect(metrics({ ...row, ranked: ['a', 'b'] })).toMatchObject({ ndcg10: 1, all10: 1 });
  expect(metrics({ ...row, ranked: [...Array.from({ length: 10 }, (_, i) => String(i)), 'a', 'b'] }))
    .toMatchObject({ all10: 0, rr10: 0, recall10: 0, all25: 1 });
});

it('keeps absence out of recall and reports weak signals separately', () => {
  expect(summary([row, { ...row, gold: [], weak: true, ms: 20 }]))
    .toMatchObject({ withGold: 1, weakAbsent: 1, weakPresent: 0, recall10: .5, p95ms: 20 });
});

it('pairs by ID, resamples groups together and refuses mismatched data', () => {
  const a = { ...row, ranked: ['b', 'a'], group: 'shared' };
  const b = { ...row, id: 'two', group: 'shared' };
  const before = { ...run, rows: [a, b] };
  const after = { ...run, rows: [{ ...b, ranked: a.ranked }, { ...a, ranked: [] }] };
  expect(delta(pair(before, after), 'all10')).toMatchObject({ up: 1, down: 1, groups: 1, low: 0, high: 0 });
  expect(() => pair(before, run)).toThrow();
  expect(() => pair(before, { ...run, rows: [a, a] })).toThrow();
  expect(() => pair(run, { ...run, fingerprint: 'changed' })).toThrow();
  expect(() => pair(run, { ...run, rows: [{ ...row, gold: [] }] })).toThrow();
});

it('uses disjoint projects with resolvable evidence on each split', () => {
  const dev = handoffs('dev'), test = handoffs('test');
  const keys = new Set(dev.docs.map(d => d.key));
  expect(test.docs.every(d => !keys.has(d.key))).toBe(true);
  for (const suite of [dev, test]) {
    expect(suite.questions).toHaveLength(96);
    const ids = new Set(suite.docs.map(d => d.key));
    for (const q of suite.questions) expect(q.gold.every(id => ids.has(id))).toBe(true);
  }
});

it('checks replacement, isolation, erasure and refeeding on the SDK', async () => {
  const db = await testDb();
  try { expect(await lifecycle(db)).toBe('passed'); } finally { await db.close(); }
});

it('replays compact ranks without changing metrics or accepting another split', () => {
  const ref = { ...run, ranks: { one: { positions: [2, 0], weak: false } } };
  expect(againstReference(ref, run)).toEqual(pair(run, run));
  expect(() => againstReference(ref, { ...run, split: 'test' })).toThrow();
});
