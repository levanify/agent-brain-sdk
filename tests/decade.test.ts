import { expect, it } from 'vitest';
import { budgets, type Question } from '../evals/decade/contract.js';
import { documents, events } from '../evals/decade/archive.js';
import { grade, score, type Trial } from '../evals/decade/grade.js';
import { questions, type Key } from '../evals/decade/questions.js';
import { answer, required } from '../evals/decade/reader.js';
import { channel } from '../evals/decade/session.js';
import { replay } from '../evals/decade/strategies.js';
import { fixtureId } from '../evals/portfolio/load.js';

const id = fixtureId('receipt'),
  other = fixtureId('other');
const q: Question = {
  id: 'abc',
  ask: 'What was final cash?',
  fields: ['finalCash'],
  scope: [{ mandate: 'X', first: 2021, last: 2021 }],
};
const key: Key = { question: q, expected: { finalCash: null }, required: [id], group: 'a', family: 'dossier' };
const trace = [{ tool: 'open' as const, id, ms: 10, chars: 8, digest: 'test' }];
const correct = { values: { finalCash: null }, cite: [id] };
const good: Trial = { id: q.id, answer: correct, budget: 3, trace };

it('requires exact values and all and only opened originals for a supported result', () => {
  expect(grade(key, good).values.supported).toBe(1);
  expect(grade(key, { ...good, trace: [] }).invalid).toEqual([id]);
  expect(grade(key, { ...good, answer: { ...correct, cite: [other] } }).values.supported).toBe(0);
  expect(grade(key, { ...good, answer: { ...correct, cite: [id, other] } }).failure).toBe('citations');
  expect(grade(key, { ...good, answer: { ...correct, values: { finalCash: 0 } } }).unsupportedNull).toBe(true);
  expect(grade(key, { ...good, answer: { ...correct, values: {} } }).failure).toBe('no-answer');
  expect(() => grade(key, { ...good, answer: { ...correct, cite: [id, id] } })).toThrow();
  expect(() => grade(key, { ...good, answer: { ...correct, values: { typo: 1 } } })).toThrow();
  expect(() => grade(key, { ...good, trace: Array.from({ length: 4 }, () => trace[0]!) })).toThrow();
  const study = { keys: [key], seed: 's', brain: 'b', fingerprint: '0'.repeat(64), split: 'dev' as const };
  expect(() => score(study, 'control', [good])).toThrow(/Incomplete/);
  expect(() =>
    score(
      study,
      'control',
      budgets.map(() => good),
    ),
  ).toThrow(/Duplicate/);
  expect(
    score(
      study,
      'control',
      budgets.map((budget) => ({ ...good, budget })),
    ).map((s) => s.overall.supported),
  ).toEqual([1, 1, 1, 1]);
});

it('enforces read-only budgets before dispatch and charges failed calls', async () => {
  let calls = 0;
  const s = channel(q, async (tool, _, record) => {
    calls++;
    if (tool === 'search') throw new Error('internal detail');
    record?.({});
    return 'evidence';
  });
  for (const item of [
    { tool: 'feed', args: {} },
    { tool: 'open', args: { id, brain: 'other' } },
    { tool: 'search', args: { brain: 'other' } },
    { tool: 'submit', answer: correct },
  ]) {
    await expect(s.send(item)).rejects.toThrow();
  }
  expect(calls).toBe(0);
  const open = { tool: 'open', args: { id } };
  expect(JSON.stringify(await s.send({ tool: 'search', args: {} }))).not.toContain('internal detail');
  await s.send(open);
  await s.send(open);
  await expect(s.send(open)).rejects.toThrow(/checkpoint/);
  expect(calls).toBe(3);
  await expect(s.send({ tool: 'submit', answer: { values: { unknown: 'x' }, cite: [] } })).rejects.toThrow();
  for (const budget of budgets) {
    await s.send({ tool: 'submit', answer: correct });
    expect(s.trials.at(-1)?.budget).toBe(budget);
    if (budget === 3) await s.send(open);
  }
  expect(s.trials.map((t) => t.trace.length)).toEqual([3, 4, 4, 4]);
  await expect(s.send(open)).rejects.toThrow(/Closed/);
});

it('keeps prompt IDs separate, exercises attachments and checks all calculations against original bodies', () => {
  const seed = 'repeatable case',
    source = events(seed),
    docs = documents(source, seed),
    keys = questions(source, seed);
  expect(docs).toHaveLength(10000);
  expect(source.flatMap((c) => c.deals)).toHaveLength(300);
  expect(docs.some((d) => d.attachedTo)).toBe(true);
  expect(keys).toEqual(questions(events(seed), seed));
  expect(keys).toHaveLength(150);
  expect(new Set(keys.map((k) => k.family)).size).toBe(6);
  expect(new Set(keys.map((k) => k.question.ask)).size).toBe(150);
  expect(questions(events('new'), 'new').some((k) => keys.some((j) => j.question.id === k.question.id))).toBe(false);
  const catalog = new Map(docs.map((d) => [d.key, d]));
  for (const k of keys) {
    const prompt = k.question;
    expect(Object.keys(prompt).every((f) => ['ask', 'id', 'fields', 'scope', 'project'].includes(f))).toBe(true);
    const records = k.required.map((label) => {
      const doc = catalog.get(label)!;
      const issuer = doc.author!.split('@')[0]!;
      expect(required(prompt)).toContain(issuer);
      return { id: fixtureId(label), text: doc.text, issuer, scope: label.split('/').slice(0, 2).join('/') };
    });
    expect(answer(prompt, records).values, prompt.ask).toEqual(k.expected);
    expect(answer(prompt, records.slice(1)).values).toEqual({});
  }
}, 60000);

it('does not use a later read at an early checkpoint and follows the attached ledger', async () => {
  const labels = ['ops', 'people', 'dispatch'],
    originals = labels.map((x) => fixtureId(x));
  const bodies = [
    'Review Rose completed by staff T9 at 2020-01-20 11:00 UTC.',
    'Staff T9 used a.east through 2020-01-20 11:59, then a.west from 2020-01-20 12:00.',
    '[2020-01-20 11:01] a.east: Planning A.\n[2020-01-20 12:05] a.east: Started Wrong.\n[2020-01-20 12:15] a.west: Started Right.',
  ];
  const prompt = {
    ...q,
    scope: [{ mandate: 'X', first: 2020, last: 2020 }],
    fields: ['staff', 'nextTask', 'startDate', 'days'],
  };
  const trials = await replay(prompt, 'focus', async (tool, args) => {
    if (tool === 'open') return { text: bodies[originals.indexOf(String(args.id))]!, ms: 1, structured: {} };
    const sources = labels.map((x, i) => ({
      sourceId: i === 2 ? other : originals[i],
      attachments: i === 2 ? [originals[i]] : [],
      evidence: [
        '<agent-brain>',
        'data',
        JSON.stringify({
          title: 'X FY2020 | log',
          author: x + '@aster.example',
          to: ['board@aster.example'],
          cc: ['audit@aster.example'],
        }),
        '</agent-brain>',
      ].join('\n'),
    }));
    return {
      text: 'list',
      ms: 1,
      structured: { kind: 'inventory', page: 1, pages: 1, snapshot: 'a'.repeat(64), hasGaps: false, sources },
    };
  });
  expect(trials[0]!.answer).toEqual({ values: {}, cite: originals.slice(0, 2) });
  expect(trials[1]!.answer).toEqual({
    values: { staff: 'T9', nextTask: 'Right', startDate: '2020-01-20', days: 0 },
    cite: originals,
  });
  expect(trials.map((t) => t.trace.length)).toEqual([3, 4, 4, 4]);
});

it('charges malformed batches and gives credit only for originals delivered intact', async () => {
  const evidence = '<agent-brain>\noriginal\n</agent-brain>';
  let intact = false;
  const s = channel(q, async (_tool, _args, record) => {
    record?.({
      kind: 'batch',
      items: [
        { id: intact ? id : other, status: 'read', evidence },
        { id: other, status: 'deferred' },
      ],
    });
    return evidence;
  });
  const batch = { tool: 'open', args: { ids: [id, other] } };
  await s.send(batch);
  expect(s.trace).toHaveLength(1);
  expect(s.trace[0]?.ids ?? []).toEqual([]);
  intact = true;
  await s.send(batch);
  expect(s.trace[1]?.ids).toEqual([id]);
  await expect(s.send({ tool: 'open', args: { ids: [id, id] } })).rejects.toThrow();
  expect(s.trace).toHaveLength(2);
});

it('never credits a hidden body or an incomplete single source', async () => {
  const s = channel(q, async (_tool, args, record) => {
    if ('ids' in args)
      record?.({ kind: 'batch', items: [{ id, status: 'read', evidence: '<agent-brain>\nsecret\n</agent-brain>' }] });
    else record?.({ kind: 'source', sourceId: id, partial: true, unread: false, replacedBy: null, waiting: null });
    return '<agent-brain>\nvisible\n</agent-brain>';
  });
  await s.send({ tool: 'open', args: { ids: [id] } });
  await s.send({ tool: 'open', args: { id } });
  expect(s.trace.flatMap((t) => t.ids ?? (t.id ? [t.id] : []))).toEqual([]);
});
