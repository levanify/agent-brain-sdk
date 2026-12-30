/** What a claim stands on: what is left of it when a source, or an owner's word, takes something away. */
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { Brain } from '../src/core/brain.js';
import type { Db } from '../src/core/db.js';
import { answer, newBrain, refOf, Scripted, testDb } from './helpers.js';

let db: Db;
beforeAll(async () => { db = await testDb(); });
afterAll(() => db.close());

const PRICE = { A: ['2026-01-05', '1,000'], B: ['2026-02-05', '2,000'], C: ['2026-03-05', '3,000'] } as const;
type Letter = keyof typeof PRICE;
/** One letter after another says a price, each instead of that of an earlier one. */
async function letters(replaces: Partial<Record<Letter, Letter>>, from: Partial<Record<Letter, string>> = {}): Promise<{ brain: Brain; ids: Record<string, string>; prices: () => Promise<string[]> }> {
  const model = new Scripted();
  const { brain } = await newBrain(db, { organiser: model });
  const ids: Record<string, string> = {};
  for (const k of ['A', 'B', 'C'] as const) {
    const [at, price] = PRICE[k];
    const old = replaces[k];
    const text = `Letter ${k} says the Corvane price is ${price} dollars.`;
    ids[k] = (await brain.feed({ key: `mail:${k}`, kind: 'email', title: k, author: from[k] ?? 'Mei <mei@acme.example>', text, at })).id!;
    model.say((p: string) => answer([{ ref: 'E1', name: 'Corvane', known: k === 'A' ? null : refOf(p, 'K', 'Corvane') }], [{ ref: 'C1', subject: 'E1', text: `The Corvane price is ${price} dollars.`, quote: `the Corvane price is ${price} dollars`, replaces: old ? [refOf(p, 'O', PRICE[old][1])] : [] }]));
    await brain.tend({ skills: false });
  }
  return { brain, ids, prices: async () => (await brain.look({ show: 'facts' })).claims.map((c) => `${/[\d,]+/.exec(c.text)![0]} ${c.status}`).sort() };
}

it('erasing the middle of three letters leaves the first replaced by the last', async () => {
  const { brain, ids, prices } = await letters({ B: 'A', C: 'B' });
  expect(await prices()).toEqual(['1,000 past', '2,000 past', '3,000 current']);
  await brain.erase(ids.B!, { linked: false });
  expect(await prices()).toEqual(['1,000 past', '3,000 current']);
  const [last] = (await brain.look({ show: 'facts' })).claims.filter((c) => c.status === 'current');
  const old = (await brain.look({ show: 'facts' })).claims.find((c) => c.status === 'past')!;
  expect([old.replacedBy, old.until?.slice(0, 10)]).toEqual([last!.id, '2026-03-05']);
  // And without the last, the first holds again.
  await brain.erase(ids.C!, { linked: false });
  expect(await prices()).toEqual(['1,000 current']);
});
it.each([[false, ['1,000 past', '2,000 past', '3,000 current']], [true, ['1,000 past', '2,000 current', '3,000 current']]])('an owner who decides on an outsider (believed: %s) does not bring back what was replaced since', async (approve, after) => {
  const { brain, prices } = await letters({ B: 'A', C: 'A' }, { B: 'Pat <pat@else.example>' });
  expect(await prices()).toEqual(['1,000 past', '2,000 disputed', '3,000 current']);
  const [open] = (await brain.review()).filter((r) => r.kind === 'conflict');
  await brain.decide({ id: open!.id, approve });
  expect(await prices()).toEqual(after);
});
it('a claim is trusted as far as what is left of its sources', async () => {
  const model = new Scripted();
  const { brain } = await newBrain(db, { organiser: model });
  const says = (p: string) => { const old = refOf(p, 'O', 'Corvane'); return answer([{ ref: 'E1', name: 'Corvane' }], [{ ref: 'C1', subject: 'E1', text: 'Corvane has 900 staff.', quote: 'Corvane has 900 staff', same_as: old === 'missing' ? null : old }]); };
  const trust = async () => (await brain.look({ show: 'facts' })).claims.map((c) => c.trust);
  const outside = await brain.feed({ key: 'mail:o', kind: 'email', title: 'Outside', author: 'Pat <pat@corvane.example>', text: 'Corvane has 900 staff today.', at: '2026-03-01' });
  model.say(says);
  await brain.tend({ skills: false });
  const inside = await brain.feed({ key: 'mail:i', kind: 'email', title: 'Inside', author: 'Mei <mei@acme.example>', text: 'I checked: Corvane has 900 staff.', at: '2026-03-02' });
  model.say(says);
  await brain.tend({ skills: false });
  expect(await trust()).toEqual(['internal']);
  await brain.erase(inside.id!);
  expect(await trust()).toEqual(['external']);
  // A colleague who only passes on what an outsider wrote does not vouch for it, also when the original goes.
  await brain.feed({ key: 'mail:f', kind: 'email', title: 'Fwd', author: 'Mei <mei@acme.example>', at: '2026-03-03', text: 'See below.\n\nOn Mon, 2 Mar 2026 at 09:00, Pat <pat@corvane.example> wrote:\n> Corvane has 900 staff today.' });
  model.say(says);
  await brain.tend({ skills: false });
  expect(await trust()).toEqual(['external']);
  await brain.erase(outside.id!, { linked: false });
  expect(await trust()).toEqual(['external']);
});
it('an export holds every thing, however many there are', async () => {
  const { brain } = await newBrain(db);
  await db.inBrain(brain.caller.brain.id, (sql) => sql.query(`insert into entities (brain_id, id, type, name) select $1, 'e_' || lpad(to_hex(i), 16, '0'), 'topic', 'Thing ' || i from generate_series(1, 1005) i`, [sql.brainId]));
  expect(new Set((await brain.export()).map((f) => f.path)).size).toBe(1005);
}, 60_000);
