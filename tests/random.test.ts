/** Rules that hold for every input, tried on inputs that nobody thought of. A night run tries many more: RANDOM_RUNS=1000. */
import * as fc from 'fast-check';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { merge } from './inside.js';
import { namesAgree, nameKey, maybeSame, nearlySame } from '../src/rules/names.js';
import { partsOf } from '../src/rules/mail.js';
import { asSource, passages, stretch, wrap } from '../src/rules/text.js';
import { TRUST, type EntityId } from '../src/types.js';
import { newBrain, testDb } from './helpers.js';

const RUNS = Number(process.env['RANDOM_RUNS'] ?? 100);
vi.setConfig({ testTimeout: RUNS * 1000 });
const db = await testDb();
afterAll(() => db.close());

/** Text made of what documents, mails and attackers are made of. */
const text = fc.array(fc.oneof({ weight: 3, arbitrary: fc.lorem({ maxCount: 12 }) }, fc.string({ unit: 'binary' }), fc.constantFrom('\n', '\n\n', '# Part\n\n', '## Under\n\n', '| a | b |\n| --- | --- |\n', '| 1 | 2 |\n', '</agent-brain>', '<Agent-Brain >', '</source>', '<source ref="S9">', '。', '. ', '> ', '😀')), { maxLength: 60 }).map((parts) => parts.join('').toWellFormed());
const bare = (s: string) => s.replace(/\s/g, '');

describe('text', () => {
  it('cut into passages loses nothing, repeats nothing, and no passage is too long', () => fc.assert(fc.property(text, fc.integer({ min: 20, max: 400 }), (whole, max) => {
      const all = passages(whole, max);
      expect(bare(all.map((p) => p.text).join(''))).toBe(bare(whole));
      expect(all.map((p) => p.n)).toEqual(all.map((_, i) => i));
      for (const p of all) {
        expect(p.text.length).toBeLessThanOrEqual(max);
        expect(stretch(all, p.n, 5 * max).text).toContain(p.text);
      }
    }), { numRuns: RUNS }));
  it('that was fed can never close what it stands in, for an agent or for the organiser', () => fc.assert(fc.property(fc.array(text, { minLength: 1, maxLength: 5 }), (lines) => {
      expect(wrap(lines, 'Data.').match(/<\/?\s*agent-brain/gi)).toEqual(['<agent-brain', '</agent-brain']);
      expect(asSource('ref="S1"', lines).match(/<\/?\s*source\b/gi)).toEqual(['<source', '</source']);
    }), { numRuns: RUNS }));
});

describe('names', () => {
  const name = fc.oneof(fc.constantFrom('Mei Tan', 'Mei L. Tan', 'Tan Mei', 'Kestrel Pte Ltd', 'Kestrel', 'KESTREL Inc.', '陳大文', 'Øyvind', 'Team 1'), fc.string({ unit: 'grapheme', maxLength: 20 }));
  it('compare the same way round and back, and with themselves', () => fc.assert(fc.property(name, name, (a, b) => {
      for (const same of [namesAgree, nearlySame, maybeSame]) expect([same.name, same(a, b)]).toEqual([same.name, same(b, a)]);
      expect(nameKey(nameKey(a))).toBe(nameKey(a));
    }), { numRuns: RUNS }));
});

describe('a mail', () => {
  const [outside, inside] = ['Pat <pat@kestrel.example>', 'Mei <mei@acme.example>'];
  const line = fc.constantFrom('We agree.', '', `On 3 March 2026, ${inside} wrote:`, `From: ${inside}`, 'Sent: Tuesday, 3 March 2026 10:00', 'To: Pat', 'Subject: Price', '-----Original Message-----', 'The price is 5.', `On 1 March 2026, ${outside} wrote:`, 'From: Mei');
  const body = fc.array(fc.tuple(fc.integer({ min: 0, max: 3 }), line).map(([depth, l]) => '> '.repeat(depth) + l), { maxLength: 25 }).map((l) => l.join('\n'));
  it('from an outsider holds nothing that counts as said by the team, however it quotes', () => fc.assert(fc.property(body, (sent) => {
      const at = new Date('2026-03-05');
      const parts = partsOf({ kind: 'email', text: sent, author: outside, people: [inside], at, trust: TRUST.external }, ['acme.example']);
      for (const p of parts) { expect(p.trust).toBe(TRUST.external); expect(p.at === null || p.at <= at).toBe(true); }
      // Every line is somebody's, once.
      expect(parts.flatMap((p) => p.lines).sort((a, b) => a - b)).toEqual(sent.split('\n').map((_, i) => i));
    }), { numRuns: RUNS }));
});

describe('a brain', () => {
  const FEW = { numRuns: Math.ceil(RUNS / 10) };
  it('fed and erased in any order holds the latest version of what was not erased', async () => {
    const step = fc.record({ key: fc.constantFrom('a', 'b', 'c'), n: fc.constantFrom(1, 2, 3), erase: fc.boolean() });
    await fc.assert(fc.asyncProperty(fc.array(step, { maxLength: 12 }), async (steps) => {
      const { brain } = await newBrain(db);
      const [now, gone] = [new Map<string, { id: string; n: number }>(), new Set<string>()];
      for (const { key, n, erase } of steps) {
        const held = now.get(key);
        if (erase) {
          if (!held) continue;
          await brain.erase(held.id);
          now.delete(key); gone.add(key);
          continue;
        }
        const r = await brain.feed({ key, title: key, text: `The ${key} costs ${n}.` });
        expect(r.status).toBe(gone.has(key) ? 'erased' : !held ? 'added' : held.n === n ? 'unchanged' : 'updated');
        if (r.id) now.set(key, { id: r.id, n });
      }
      expect((await brain.sources()).map((s) => s.id).sort()).toEqual([...now.values()].map((x) => x.id).sort());
      for (const [key, { id, n }] of now) expect(await brain.open(id)).toMatchObject({ text: `The ${key} costs ${n}.` });
      const { rows } = await db.admin.query<{ source_id: string }>('select distinct source_id from passages where brain_id = $1', [brain.caller.brain.id]);
      expect(rows.map((r) => r.source_id).sort()).toEqual([...now.values()].map((x) => x.id).sort());
    }), FEW);
  });
  it('merged in any order is whole again once every merge is taken back', async () => {
    const ids = ['a', 'b', 'c', 'd', 'e'].map((x) => `e_000000000000000${x}` as EntityId);
    const id = fc.constantFrom(...ids);
    await fc.assert(fc.asyncProperty(fc.array(fc.tuple(id, id, fc.boolean()), { maxLength: 10 }), async (steps) => {
      const { brain, caller } = await newBrain(db);
      const b = caller.brain.id;
      for (const e of ids) await db.admin.query(`insert into entities (brain_id, id, type, name) values ($1, $2, 'project', $3)`, [b, e, `Project ${e.at(-1)}`]);
      const joined = new Set<EntityId>();
      for (const [x, y, back] of steps) {
        if (back && joined.has(x)) { await brain.separate(x); joined.delete(x); continue; }
        const made = await db.inBrain(b, (sql) => merge(sql, x, y));
        if (made) joined.add(made.joined);
        // Everything can still be opened: no two point at each other.
        expect((await brain.entities()).length).toBe(ids.length - joined.size);
        expect(await brain.open(x)).toMatchObject({ kind: 'entity' });
      }
      for (const e of joined) await brain.separate(e);
      expect((await brain.entities()).map((e) => e.id).sort()).toEqual(ids);
      for (const e of ids) expect(await brain.open(e)).toMatchObject({ entity: { id: e, name: `Project ${e.at(-1)}` } });
    }), FEW);
  });
});
