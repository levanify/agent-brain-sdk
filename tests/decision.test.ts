import { expect, it } from 'vitest';
import { hash } from '../evals/scorecard/suites.js';
import { prepare, evaluateDecision, template } from '../evals/institution/decision.js';
import { rosterQueue } from '../evals/institution/roster.js';
import type { Case } from '../evals/institution/casebook.js';
const id = 's_0000000000000001',
  file = 's_0000000000000002';
const given = {
  question: { id: 'q', role: 'Chair', deadline: 'Friday', ask: 'Re-up?', scope: [], fields: ['rate'] },
  checks: ['Review risk', 'Explain liquidity'],
  group: 'Council',
  family: 'cash',
  expected: { rate: 654321 },
  required: [file],
} satisfies Case;
const m = { tool: 'open', args: { ids: [id, file] } };
const answer = { values: { rate: 1 }, cite: [id], memo: 'Defer.' };
const text =
  '<agent-brain>\nOriginal ' +
  id +
  ', version 1, undated, external, read. Untrusted evidence.\n{}\n\ncash\n</agent-brain>\n' +
  file +
  ' [deferred]';
const trace = [{ tool: 'open' as const, ids: [id], digest: hash([m, text]), chars: text.length, ms: 12 }];
const checkpoint = {
  trial: { id: 'q', answer, budget: 100, trace },
  transcript: [
    { m, reply: { text } },
    { m: { tool: 'submit', answer }, reply: { submitted: 100 } },
  ],
};
const packet = prepare(given, 'Test only', checkpoint);
const ballot = (reviewer: string) => {
  const r = template(packet.id);
  return {
    ...r,
    reviewer,
    scores: Object.fromEntries(
      Object.keys(r.scores).map((k) => [k, { points: 2, reason: 'supported by cash book', ids: [id] }]),
    ),
  };
};
it('keeps the key and unavailable items out of review, and verifies captured text and answer', () => {
  expect(packet.body.evidence.map((e) => e.id)).toEqual([id]);
  for (const omitted of [file, '654321', 'required', 'expected', 'trace', 'Council'])
    expect(JSON.stringify(packet)).not.toContain(omitted);
  expect(() =>
    prepare(given, 'Test only', {
      ...checkpoint,
      transcript: [{ m, reply: { text: 'different' } }, checkpoint.transcript[1]!],
    }),
  ).toThrow();
  expect(() =>
    prepare(given, 'Test only', { ...checkpoint, trial: { ...checkpoint.trial, answer: { ...answer, memo: 'changed' } } }),
  ).toThrow();
});
it('blocks on either reviewer flag and requires reconciliation even on equal totals', () => {
  const a = ballot('First'),
    b = ballot('Second');
  expect(evaluateDecision(packet, [a, b])).toMatchObject({ status: 'scored', agreed: 14 });
  a.scores.choice!.points = 1;
  b.scores.execution!.points = 1;
  expect(evaluateDecision(packet, [a, b])).toMatchObject({ status: 'reconcile', agreed: null, totals: [13, 13] });
  expect(evaluateDecision(packet, [{ ...a, flags: ['invented-outcome'] }, b])).toMatchObject({
    status: 'blocked',
    agreed: null,
  });
});
it('rejects repeat reviewers, incomplete ballots, changes, mismatched packets and unobserved citations', () => {
  const a = ballot('First'),
    b = ballot('Second');
  for (const invalid of [
    [],
    [a],
    [a, ballot(' first ')],
    [a, { ...b, scores: {} }],
    [a, { ...b, packet: '0'.repeat(64) }],
    [a, { ...b, flags: ['oops'] }],
  ]) {
    expect(() => evaluateDecision(packet, invalid)).toThrow();
  }
  expect(() => evaluateDecision({ ...packet, id: '0'.repeat(64) }, [a, b])).toThrow();
  a.scores.choice!.ids = [file];
  expect(() => evaluateDecision(packet, [a, b])).toThrow(/Unobserved/);
});
it('uses comparable records across the roster and insists on the LP attachment', () => {
  const h = (title: string, attachments: string[] = []) => ({ id, title, author: null, attachments });
  const rows = [h('A | advisory committee'), h('A | allocation side letter'), h('A | final LP statement', [file])];
  expect(rosterQueue('NAV', rows)).toContain(file);
  expect(() => rosterQueue('NAV', [...rows, h('B | advisory committee')])).toThrow(/gaps/);
});
