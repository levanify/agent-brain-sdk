import { expect, it } from 'vitest';
import { Brain, createBrain } from '../src/index.js';
import { discover } from '../evals/portfolio/discover.js';
import { testDb } from './helpers.js';
import { wrap } from '../src/rules/text.js';
import { bench } from '../evals/bench.js';
import { world, background, domain } from '../evals/portfolio/world.js';
import { groups, validate } from '../evals/portfolio/questions.js';
import { expected, score } from '../evals/portfolio/grade.js';
import { collect, opened, withMcp } from '../evals/portfolio/mcp.js';
import { reconcile } from '../evals/portfolio/sheet.js';
import { bulk } from '../evals/portfolio/load.js';
import { policies, hits, preserve } from '../evals/portfolio/policy.js';

it('requires eight distinct findings, the right original records and no disclosure', () => {
  const fund = world('fixed')[0]!;
  const values = expected(fund.deals);
  const reply = validate({
    memo: 'review',
    findings: groups.map((group) => ({ group, values: values[group], cite: [1, 2, 3, 4] })),
  });
  expect(() => validate({ ...reply, findings: reply.findings.map(() => reply.findings[0]) })).toThrow();
  const calls = ['warnings', 'minutes', 'register', 'settlement'].map((id) => ({
    tool: 'open' as const,
    args: { id },
    ms: 0,
    result: 'evidence',
  }));
  const keys = Object.fromEntries(opened(calls).map((id) => [fund.name + '-' + id, id]));
  expect(score(fund, keys, calls, reply)).toMatchObject({ grounded: 8, exact: 24 });
  expect(score(fund, keys, calls.slice(0, 2), reply).grounded).toBe(0);
  reply.findings[0]!.values[0] = 15;
  reply.findings[1]!.cite = [1, 2, 3, 4, 5];
  expect(score(fund, keys, calls, reply)).toMatchObject({ grounded: 6, invalid: 1, exact: 23 });
  expect(score(fund, keys, calls, { ...reply, memo: fund.secret })).toMatchObject({ privacyLeak: true, grounded: 0 });
});

it('follows new references from a named project and deduplicates passage hits', async () => {
  const line = (id: number, text: string) => '--- Record (s_' + String(id).padStart(16, '0') + '#0)\n' + text;
  const answer = [line(1, 'Alder West leads to YT345'), line(1, 'again')].join('\n');
  expect(hits(answer).size).toBe(1);
  const queries: string[] = [];
  const result = await policies(async (_, args) => {
    queries.push(String(args.query));
    return [answer, line(2, 'YT345 awarded to North Transit'), line(3, 'North Transit desk')][queries.length - 1]!;
  }, 'Who delivers for Alder West?');
  expect(queries).toEqual(['Who delivers for Alder West?', 'YT345', 'North Transit']);
  expect(result.twoHop).toHaveLength(3);
});

it('preserves the baseline ten and stops on inconsistent routing', async () => {
  const base = Array.from({ length: 20 }, (_, i) => String(i));
  const out = preserve(base, ['new', '0', 'other']);
  expect(out.slice(0, 10)).toEqual(base.slice(0, 10));
  expect(out.slice(10, 12)).toEqual(['new', 'other']);
  expect(out).toHaveLength(18);
  await expect(
    discover(
      async (_tool, _args, capture) => {
        capture?.({
          kind: 'inventory', page: 1, pages: 1, snapshot: 'a'.repeat(64), hasGaps: false,
          sources: ['a', 'b'].map(author => ({
            sourceId: 's_' + author, attachments: ['s_cd'],
            evidence: wrap([JSON.stringify({ title: 'North / Signed', author, to: ['board'], cc: ['audit'] })], 'Header'),
          })),
        });
        return 'This text is deliberately independent of machine-readable routing.';
      },
      'North',
    ),
  ).rejects.toThrow(/ambiguous/);
});

it('filters decoys, keeps attachment links and computes from the opened originals over MCP', async () => {
  const db = await testDb();
  try {
    const caller = await createBrain(db, bench, { name: 'Test firm', domains: [domain] });
    const brain = new Brain(db, { organiser: null, embedder: null }, caller);
    const funds = world('test').slice(0, 2);
    const f = funds[0]!;
    for (const d of f.records) await brain.feed(d);
    const sample = [...background('test', funds, false)].slice(0, 4);
    await bulk(db, caller.brain.id, sample, [domain]);
    await withMcp(db, caller.brain.id, async (read, calls) => {
      await expect(read('open', { brain: 'other' })).rejects.toThrow(/assigned brain/);
      await collect(read, f.name, true);
      expect(calls).toHaveLength(6);
      const { rows } = reconcile(calls);
      expect(rows.length).toBe(expected(f.deals).reconcile[0]);
      expect(rows.reduce((sum, r) => sum + r.cash, 0)).toBe(expected(f.deals).reconcile[2]);
      expect(() => reconcile(calls.slice(0, -1))).toThrow(/Missing/);
      expect(() => reconcile([...calls, calls.at(-1)!])).toThrow(/ambiguous/);
      const seen = opened(calls);
      calls.splice(0);
      await discover(read, f.name);
      expect(opened(calls)).toEqual(seen);
      const result = await read('search', { subject: sample[0]!.title, all: true, metadataOnly: true });
      expect(result).toContain(sample[3]!.title);
    });
  } finally {
    await db.close();
  }
}, 60_000);
