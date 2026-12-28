import { expect, it } from 'vitest';
import { institution } from '../evals/institution/casebook.js';
import { deferred } from '../evals/institution/combine.js';
import { markets } from '../evals/institution/markets.js';
import { FeedInput } from '../src/index.js';

it('builds a portable, temporally bounded office casebook with checkable evidence and a separate rubric', () => {
  const { documents, cases } = institution('office');
  expect(markets).toHaveLength(8);
  expect(cases).toHaveLength(128);
  expect(cases.filter((c) => c.group === 'Council')).toHaveLength(32);
  expect(cases).toEqual(institution('office').cases);
  expect(documents).toHaveLength(348);
  const known = new Set<string>();
  for (const raw of documents) {
    const d = FeedInput.parse(raw);
    if (d.attachedTo) expect(known.has(d.attachedTo)).toBe(true);
    known.add(d.key);
    expect(new Date(d.at!).getUTCFullYear()).toBeLessThan(2026);
  }
  expect(known.size).toBe(documents.length);
  const ids = new Set<string>();
  for (const { question, checks, expected, required } of cases) {
    ids.add(question.id);
    expect(question.fields).toEqual(Object.keys(expected));
    expect(Object.values(expected).every((v) => typeof v !== 'number' || Number.isFinite(v))).toBe(true);
    expect(checks).toHaveLength(2);
    expect(required.every((k) => known.has(k))).toBe(true);
    expect(required.length).toBeLessThan(100);
    expect(Object.keys(question).sort()).toEqual(['ask', 'deadline', 'fields', 'id', 'role', 'scope']);
  }
  expect(ids.size).toBe(128);
  expect(cases.find((c) => c.question.ask.includes('pre-cleared January trip'))?.expected).toEqual({
    first: 'Osaka',
    second: 'Austin',
    costThousands: 22,
    conflicted: 1,
  });
  expect(cases.find((c) => c.question.ask.includes('left overdue'))?.expected).toEqual({
    accepted: 6,
    fulfilled: 2,
    cancelled: 1,
    overdue: 2,
    earliest: 'Munich',
  });
}, 30000);

it('recalculates net performance from the actual LP attachment, checks governance and avoids imputing a passed investment', () => {
  for (const seed of ['a', 'b', 'c']) {
    const { documents, cases } = institution(seed);
    for (const c of cases.filter((t) => t.question.fields.includes('dpi'))) {
      const docs = documents.filter((d) => c.required.includes(d.key));
      const schedule = docs.find((d) => d.attachedTo)!;
      const [commit, paid, dist, nav] = schedule.text.split('\n')[1]!.split(',').slice(1, 5).map(Number);
      const gov = docs.find((d) => d.kind === 'meeting')!.text;
      const net = (dist! + nav!) / paid!;
      expect(c.expected.tvpi).toBe(Math.round(net * 100) / 100);
      expect(c.expected.unfunded).toBe(commit! - paid!);
      expect(c.expected.eligible).toBe(net >= 1.3 && dist! / paid! >= 0.5 && !/active|unresolved/.test(gov));
    }
    expect(cases.find((c) => c.question.ask.includes('doubled returns'))?.expected.returns).toBeNull();
  }
});

it('defers inventory costs until ranked opens are exhausted and rejects unmatched paths', () => {
  const search = { tool: 'search' as const, key: 'search' };
  const ids = Array.from({ length: 100 }, (_, i) => ({ tool: 'open' as const, id: String(i) }));
  const ranked = [search, ...ids.slice(0, 40)];
  const extension = [search, ...ids.slice(0, 9), search, ...ids.slice(9)];
  const path = deferred(ranked, extension);
  expect(path).toHaveLength(100);
  expect(path.slice(0, 41)).toEqual(ranked);
  expect(path[41]).toEqual(search);
  expect(path[42]).toEqual(ids[40]);
  expect(() => deferred(ranked, [...ids])).toThrow();
});
