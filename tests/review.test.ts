import { expect, it } from 'vitest';
import { book } from '../evals/review/book.js';
import { evaluate, type Submission } from '../evals/review/grade.js';

it('grades a retrospective against the records opened at submission', () => {
  const seed = 'coverage test';
  const ids = { roster: 'csv', vote0: 'first', vote1: 'second', statement: 'xlsx', revision: 'corrected' };
  const key = { seed, ids, brain: 'test' };
  const cite = Object.values(ids);
  const reply: Submission = {
    answer: {
      cases: book(seed).rows.map(({ code, capital, plan, cash, state, exception }) =>
        ({ code, capital, plan, cash, state, exception, cite })),
      capitalLoss: 0, netMiss: 0, shortfall: 0, leader: [], excludingLargest: [],
      memo: 'A narrative still needs to be assessed independently of the calculations.',
    },
    calls: cite.map(id => ({ tool: 'open', args: { id }, result: 'evidence', ms: 1 })),
  };
  expect(evaluate(reply, key)).toMatchObject({ exact: 60, supported: 12, outcomes: [false, false, false, false, false] });
  const submitted = structuredClone(reply);
  submitted.calls = [];
  expect(evaluate(submitted, key)).toMatchObject({ exact: 60, completeEvidence: 0, supported: 0 });
  reply.calls.pop();
  for (const row of reply.answer.cases) row.cite = row.cite.filter(id => id !== ids.revision);
  expect(evaluate(reply, key)).toMatchObject({ exact: 60, completeEvidence: 10, supported: 10 });
  const one = reply.answer.cases[0]!;
  one.plan += 1;
  expect(evaluate(reply, key)).toMatchObject({ exact: 59 });
  reply.answer.cases.push(one);
  expect(() => evaluate(reply, key)).toThrow(/duplicate/);
});
