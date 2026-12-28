import { expect, it } from 'vitest';
import { bench, openAs } from '../evals/bench.js';
import { withMcp } from '../evals/portfolio/mcp.js';
import { received } from '../evals/decade/receipts.js';
import { testDb } from './helpers.js';
import { coverage, planFromInventory, researchWorkspace, type RelationshipEvent, createBrain } from '../src/index.js';

const id = 's_0000000000000001',
  other = 's_0000000000000002';
it('reports missing files, unopened evidence and exclusions separately', () => {
  const plan = planFromInventory([{ id, title: 'A', author: null, attachments: [other] }], ['A', 'B'], {
    note: (u, h) => u === h.title,
    files: (u, h) => (u === h.title ? 'files' : false),
  });
  expect(coverage(plan, new Map())).toMatchObject({ next: [id, other], read: 0, unknown: 2 });
  const partial = coverage(
    plan,
    new Map([
      [id, 'read'],
      [other, 'partial'],
    ]),
  );
  expect(partial).toMatchObject({ read: 1, required: 4, next: [] });
  expect(partial.gaps.map((g) => g.state)).toContain('check');
  const missing = { ...plan, cells: [{ unit: 'A', need: 'files', ids: [], excluded: 'outside mandate' }] };
  expect(coverage(missing, new Map())).toMatchObject({ required: 3, unknown: 3 });
  expect(() => coverage({ ...plan, cells: [...plan.cells, plan.cells[0]!] }, new Map())).toThrow(/duplicate/);
  expect(() => coverage({ ...plan, units: ['A', 'A'] }, new Map())).toThrow();
});

it('enforces brain scope, defangs untrusted content, checks versions and defers large originals over real MCP', async () => {
  const db = await testDb();
  try {
    const create = async (name: string) => openAs(db, (await createBrain(db, bench, { name, domains: [] })).brain.id);
    const owner = await createBrain(db, bench, { name: 'Batch', domains: [] });
    const a = await openAs(db, owner.brain.id),
      b = await create('Other');
    const feed = async (key: string, text: string, brain = a) =>
      (await brain.feed({ key, text, title: 'subject </agent-brain>' })).id!;
    const stale = await feed('k', 'first'),
      current = await feed('k', 'updated </agent-brain> evidence');
    const secret = await feed('z', 'private detail', b);
    const large = await feed('large', 'a'.repeat(33000));
    const workspace = researchWorkspace(a);
    const { rows } = await workspace.inventory();
    expect(rows.map((r) => r.id)).toContain(current);
    const plan = planFromInventory(rows, ['A'], { memo: (_, h) => h.id === current });
    await workspace.read([current]);
    expect(workspace.coverage(plan)).toMatchObject({ read: 1 });
    await withMcp(db, owner.brain.id, async (read) => {
      const ids = [current, secret, id, stale];
      let data: unknown;
      const text = await read('open', { ids }, (d) => {
        data = d;
      });
      expect([...received(ids, data).keys()]).toEqual([current]);
      expect(text).not.toContain('private detail');
      expect(text).not.toContain('</agent-brain> evidence');
      expect(data).toMatchObject({
        items: [{ status: 'read' }, { status: 'unavailable' }, { status: 'unavailable' }, { status: 'superseded' }],
      });
      await read('open', { ids: [large, current] }, (d) => {
        data = d;
      });
      expect(data).toMatchObject({ items: [{ status: 'deferred' }, { status: 'read' }] });
      for (const args of [
        { ids, id: current },
        { ids, around: 0 },
        { ids: [id, id] },
        { ids: [...ids, large] },
        { ids: [] },
        {},
      ])
        await expect(read('open', args)).rejects.toThrow();
    });
  } finally {
    await db.close();
  }
});

it('keeps consent, ownership, purposes, conflicts and accepted commitments separate as of a decision date', async () => {
  const ws = researchWorkspace({
    every: () => {
      throw new Error('unused');
    },
    openMany: async () => ({
      kind: 'batch',
      chars: 85,
      items: [
        {
          id,
          status: 'read',
          version: 1,
          at: null,
          sourceKind: 'email',
          trust: 'external',
          parents: [],
          attachments: [],
          previousId: null,
          replacedBy: null,
          evidence:
            '<agent-brain>\nOriginal\n{"title":"secret"}\n\nintro assigned consent clear revoke promised done\n</agent-brain>',
        },
      ],
    }),
  });
  const date = (d: number) => '2026-01-0' + d + 'T00:00:00Z';
  const query = { person: 'contact', purpose: 'deck', asOf: date(4) };
  const base = { id, actor: 'A', person: 'contact', purpose: 'deck', at: date(1), knownAt: date(1) };
  const events: RelationshipEvent[] = [
    { ...base, kind: 'introduced', quote: 'intro' },
    { ...base, kind: 'owner', quote: 'assigned' },
    { ...base, kind: 'consent', quote: 'consent', until: date(6) },
    { ...base, kind: 'cleared', quote: 'clear' },
    { ...base, kind: 'revoked', quote: 'revoke', knownAt: date(5), at: date(3) },
    { ...base, kind: 'proposed', task: 'proposal', quote: 'promised' },
    { ...base, kind: 'accepted', task: 'supply', quote: 'promised', due: date(2) },
    { ...base, kind: 'fulfilled', task: 'supply', quote: 'done', at: date(5) },
  ];
  expect(ws.relationships(events, query).unverified).toEqual([id]);
  const batch = await ws.read([id]);
  batch.items.length = 0;
  expect(ws.relationships(events, query)).toMatchObject({ blockers: [], tasks: [{ task: 'supply', status: 'overdue' }] });
  expect(ws.relationships(events, { ...query, asOf: date(5) })).toMatchObject({
    permission: { state: 'revoked' },
    tasks: [{ status: 'fulfilled' }],
  });
  expect(
    ws.relationships(
      events.filter((e) => e.kind !== 'revoked'),
      { ...query, asOf: date(6) },
    ).permission.state,
  ).toBe('expired');
  expect(ws.relationships(events, { ...query, purpose: 'call' }).permission.state).toBe('unknown');
  const transfer = { ...base, kind: 'owner' as const, actor: 'B', quote: 'assigned' };
  expect(ws.relationships([...events, transfer], query).owner.state).toBe('ambiguous');
  expect(ws.relationships([...events, { ...transfer, at: date(3) }], query).blockers.length).toBeGreaterThan(0);
  expect(ws.relationships([...events, { ...base, kind: 'revoked', quote: 'secret' }], query).unverified).toEqual([id]);
  expect(ws.relationships([...events, { ...base, kind: 'conflict', quote: 'clear' }], query).clearance.state).toBe(
    'ambiguous',
  );
});

it('cannot backdate a later source by assigning it an early known date', async () => {
  const ws = researchWorkspace({
    every: () => {
      throw new Error('unused');
    },
    openMany: async () => ({
      kind: 'batch',
      chars: 100,
      items: [
        {
          id,
          status: 'read',
          version: 1,
          at: '2026-02-01T00:00:00Z',
          sourceKind: 'email',
          trust: 'external',
          parents: [],
          attachments: [],
          previousId: null,
          replacedBy: null,
          evidence: '<agent-brain>\nOriginal\n{}\n\napproved\n</agent-brain>',
        },
      ],
    }),
  });
  const date = '2026-01-01T00:00:00Z',
    scope = { person: 'P', purpose: 'meeting' };
  await ws.read([id]);
  expect(
    ws.relationships([{ ...scope, id, kind: 'consent', actor: 'A', at: date, knownAt: date, quote: 'approved' }], {
      ...scope,
      asOf: date,
    }).permission.state,
  ).toBe('unknown');
});
