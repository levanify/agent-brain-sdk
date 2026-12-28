/** Deterministic control for the two synthetic registries. Read only what the SDK returns.
 * The patterns below are specific to this fixture. They are not a general document reader. */
import assert from 'node:assert/strict';
import { analysisWorkspace, Brain, createBrain, openDb, type Observation } from '../../src/index.js';
import { benchmarkDatabase } from '../database.js';
import { bench } from '../bench.js';
import { portfolio } from './portfolio.js';

const db = await openDb(await benchmarkDatabase());
try {
  for (const split of ['dev', 'test'] as const) {
    const brain = new Brain(db, { organiser: null, embedder: null }, await createBrain(db, bench, { name: split }));
    const keys = new Map<string, string>();
    for (const { id, ...source } of portfolio(split).sources) {
      const r = await brain.feed({ key: id, ...source });
      assert.ok(r.id);
      keys.set(r.id, id);
    }
    const found = await brain.search({ query: 'signed fund register finance' });
    const register = found.passages.find(p => p.title === 'Fund register, signed by finance');
    assert.ok(register);
    const original = await brain.open(register.sourceId);
    assert.equal(original.kind, 'source');
    const cost = Number(/equity cheque was (\d+)/.exec(original.text)?.[1]);
    const cases = [...original.text.matchAll(/(\w+) = ([^,.]+)/g)].map(m => ({ key: m[1]!, aliases: [m[2]!] }));
    const work = analysisWorkspace(brain, {
      version: '1', question: 'Reconcile realised forecast misses and waived controls.',
      cases, columns: { plan: 'number', cash: 'number', exception: 'boolean', exposure: 'string' },
    }, async ({ evidence }): Promise<Observation[]> => {
      const vote = /Project (\w+) approved\. (Committee waived|Closing file confirms) [^.]+\. Base gross proceeds USD (\d+)m\./.exec(evidence);
      if (vote) return [
        { key: vote[1]!, quote: vote[0], column: 'plan', value: Number(vote[3]) },
        { key: vote[1]!, quote: vote[0], column: 'exception', value: vote[2] === 'Committee waived' },
      ];
      const exit = /^([A-Za-z ]+) returned USD (\d+)m gross cash at final exit\./m.exec(evidence);
      if (exit) return [{ key: exit[1]!, quote: exit[0], column: 'cash', value: Number(exit[2]) }];
      const warning = /Project (\w+)\. .*?We request ([^.]+)\./.exec(evidence);
      return warning ? [{ key: warning[1]!, quote: warning[0], column: 'exposure', value: warning[2]! }] : [];
    });
    const scope = { after: '1900-01-01', limit: 10 };
    const review = await work.run(scope, { reuse: true });
    assert.ok(review.complete, review.gaps.join(', '));
    const rows = review.rows.map(({ key, cells }) => {
      const plan = Number(cells.plan!.value), cash = Number(cells.cash!.value);
      const citations = [...new Set(Object.values(cells).flatMap(c => c.evidence.map(e => keys.get(e.sourceId))))];
      assert.equal(citations.length, 3);
      return { key, plan, cash, exception: cells.exception!.value === true, exposure: String(cells.exposure!.value),
        shortfall: Math.max(0, plan - cash), loss: Math.max(0, cost - cash), citations };
    });
    const total = (field: 'plan' | 'cash' | 'shortfall' | 'loss') => rows.reduce((n, d) => n + d[field], 0);
    const waived = rows.filter(r => r.exception);
    const rank = (items: typeof rows) => [...Map.groupBy(items, r => r.exposure)].map(([control, ds]) => ({
      control, shortfall: ds.reduce((n, r) => n + r.shortfall, 0), misses: ds.filter(r => r.shortfall > 0).length, cases: ds.length,
    })).sort((a,b) => b.shortfall - a.shortfall);
    const omit = waived.toSorted((a,b) => b.shortfall - a.shortfall)[0]!;
    const totals = [total('plan'), total('cash'), total('shortfall'), total('loss')];
    const again = await work.run(scope, { reuse: true });
    assert.equal(again.reused, review.total);
    assert.equal(rows.length, 12);
    if (split === 'dev') assert.deepEqual(totals, [199, 161, 51, 10]);
    assert.equal(rank(waived)[0]?.shortfall, split === 'dev' ? 22 : 20);
    console.log(JSON.stringify({ split, register: keys.get(register.sourceId), reviewed: review.reviewed,
      reused: again.reused, rows, totals, ranking: rank(waived), omit: omit.key, sensitivity: rank(waived.filter(r => r !== omit)) }));
    work.clear();
  }
} finally { await db.close(); }
