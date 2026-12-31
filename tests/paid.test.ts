/** Several models are asked at once. When one fails, breaks or hangs, what the others answer is counted, paid and kept. */
import { ParserUnavailable } from '@agent-doc-parser/client/effect';
import { Effect } from 'effect';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { brainFor, type Models } from '../src/core/brain.js';
import { ModelFailed, type Request } from '../src/core/models.js';
import type { Db } from '../src/index.js';
import { runOn } from '../src/promises.js';
import { answer, newBrain, Scripted, testDb } from './helpers.js';

let db: Db;
beforeAll(async () => { db = await testDb(); });
afterAll(() => db.close());

type How = 'fails' | 'breaks' | 'hangs';
/** The others answer after one has failed or broken, and before the stop that ends the one that hangs. */
class Side {
  begun = 0;
  came = 0;
  constructor(readonly how: How) {}
  ask<A, E>(unlucky: boolean, value: () => A, failure: () => E): Effect.Effect<A, E> {
    const answered = Effect.sync(() => { this.came++; return value(); });
    return Effect.suspend((): Effect.Effect<A, E> => {
      this.begun++;
      if (!unlucky) return Effect.andThen(Effect.sleep(this.how === 'hangs' ? 20 : 250), answered);
      return this.how === 'hangs' ? Effect.never : Effect.andThen(Effect.sleep(20), this.how === 'breaks' ? Effect.die(new Error('A bug.')) : Effect.fail(failure()));
    });
  }
}
const down = () => new ModelFailed({ message: 'The provider is down.' });
const long = (name: string) => `${name} came. ${'It lifts boxes all day long. '.repeat(300)}`;
const organiser = (side: Side, reply: (input: Request) => unknown, unlucky = (input: Request) => input.user.includes('UNLUCKY')) => ({
  name: 'side by side', complete: (input: Request) => side.ask(unlucky(input), () => ({ json: reply(input), inputTokens: 10, outputTokens: 1 }), down),
});
const comparing = (input: Request) => input.user.startsWith('# Older claims');
const labels = (input: Request) => ({ documents: [...input.user.matchAll(/<source ref="(D\d+)">/g)].map(([, ref]) => ({ ref, labels: [], same: [], new_topic: null, written: null })) });
function memory() {
  const kept = new Map<string, Uint8Array>();
  return { name: 'memory', put: (key: string, bytes: Uint8Array) => Effect.sync(() => { kept.set(key, bytes); }), get: (key: string) => Effect.sync(() => kept.get(key) ?? null), remove: (key: string) => Effect.sync(() => { kept.delete(key); }), removeAll: () => Effect.void };
}

interface Place {
  feed: Record<string, string>; scans?: string[]; models: (side: Side) => Partial<Models>;
  /** How many answer beside the one that does not, and how many of those are counted. */
  others: number; counted: number;
  /** Counts what is kept of theirs. */
  kept: string; keeps: number;
}
const three = { One: long('Alder'), Two: long('UNLUCKY'), Three: long('Cedar') };
const organised = 'select count(*)::int as n from sources where brain_id = $1 and organised_at is not null';
const labelled = 'select count(*)::int as n from sources where brain_id = $1 and labelled_at is not null';
const PLACES: Record<string, Place> = {
  'reading documents for facts': { feed: three, models: (side) => ({ organiser: organiser(side, () => answer([], [])) }), others: 2, counted: 2, kept: organised, keeps: 2 },
  'comparing facts': {
    feed: three, others: 4, counted: 4, kept: organised, keeps: 2,
    models: (side) => ({ organiser: organiser(side, (input) => (comparing(input) ? { links: [] }
      : answer([{ ref: 'E1', name: 'Crane' }], [{ ref: 'C1', subject: 'E1', text: `Crane does what ${/(\w+) came\./.exec(input.user)![1]!} does.`, quote: 'It lifts boxes all day long.' }])),
    (input) => comparing(input) && /# Newer claims[^]*UNLUCKY/.test(input.user)) }),
  },
  'labelling documents': { feed: three, models: (side) => ({ labeller: organiser(side, labels) }), others: 2, counted: 2, kept: labelled, keeps: 2 },
  // Labels are saved for a whole document, so nothing is kept of this one. It is counted all the same.
  'labelling one long document': {
    feed: { Long: `${'A paragraph about cranes.\n\n'.repeat(3000)}UNLUCKY` }, others: 3, counted: 3, kept: labelled, keeps: 0,
    models: (side) => ({ labeller: organiser(side, labels, (input) => /\[PART[^]*UNLUCKY/.test(input.user)) }),
  },
  'preparing search by meaning': {
    feed: { Many: Array.from({ length: 200 }, (_, i) => `# Part ${i}\n\n${i === 199 ? 'UNLUCKY' : 'Crane'} ${'lifts a box. '.repeat(20)}`).join('\n\n') },
    others: 3, counted: 0, kept: "select count(*)::int as n from passages where brain_id = $1 and embedding_model = 'e/m'", keeps: 192,
    models: (side) => ({ embedder: { name: 'e/m', embed: (texts) => side.ask(texts.some((t) => t.includes('UNLUCKY')), () => texts.map(() => [1, 0, 0]), down) } }),
  },
  'reading scans': {
    feed: {}, scans: ['a.png', 'UNLUCKY.png', 'c.png'], others: 2, counted: 0, kept: "select count(*)::int as n from sources where brain_id = $1 and text like 'The text of%'", keeps: 2,
    models: (side) => ({ files: memory(), parser: { reads: () => true, ready: Effect.succeed(true),
      parse: (name) => side.ask(name.includes('UNLUCKY'), () => ({ text: `The text of ${name}.`, pages: null, missing: null }), () => new ParserUnavailable({ message: 'It gave up.' })) } }),
  },
};

describe.each(Object.entries(PLACES))('%s', (_name, place) => {
  it.each<How>(['fails', 'breaks', 'hangs'])('counts, pays and keeps what the others answer when one %s', async (how) => {
    const side = new Side(how);
    const models: Models = { organiser: null, embedder: null, ...place.models(side) };
    const { caller } = await newBrain(db, { organiser: models.organiser ? new Scripted() : null, ...(models.labeller ? { labeller: new Scripted() } : {}) });
    const brain = brainFor(models, caller);
    for (const [i, [title, text]] of Object.entries(place.feed).entries()) await runOn(db, brain.feed({ key: title, title, text, at: `2026-01-0${i + 1}` }));
    for (const [i, file] of (place.scans ?? []).entries()) await runOn(db, brain.feedFile(file, new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, i])));

    const bills = new Map<string, number[]>();
    const payer = { organization: 'o', person: 'p', price: 1_000_000, credits: {
      reserve: ({ reference }: { reference: string }) => Effect.sync(() => { bills.set(reference, []); return { id: reference, available: 1 }; }),
      settle: ({ id, credits }: { id: string; credits: number }) => Effect.sync(() => { bills.get(id)!.push(credits); return { available: 1 }; }),
    } };
    const stop = new AbortController();
    const tending = runOn(db, brain.tend({ skills: false, payer }), { signal: stop.signal }).then(() => null, (e: unknown) => e);
    if (how === 'hangs') { await expect.poll(() => side.came, { timeout: 20_000 }).toBe(place.others); stop.abort(); }
    const ended = await tending;
    // A file that a parser breaks on is tried again later, and holds up nothing.
    if (place.scans && how !== 'hangs') expect(ended).toBeNull(); else expect(ended).toBeInstanceOf(Error);

    const count = async (query: string) => (await db.admin.query<{ n: number }>(query, [caller.brain.id])).rows[0]?.n ?? 0;
    expect({ begun: side.begun, came: side.came }).toEqual({ begun: place.others + 1, came: place.others });
    expect(await count('select calls as n from model_usage where brain_id = $1')).toBe(place.counted);
    expect([...bills.values()].filter(([paid, ...again]) => paid === undefined || again.length)).toEqual([]);
    expect([...bills.values()].filter(([paid]) => paid! > 0)).toHaveLength(place.counted);
    expect(await count(place.kept)).toBe(place.keeps);
    // Nothing stays held.
    expect(await count('select count(*)::int as n from sources where brain_id = $1 and labelled_at is null and labelling_until is not null')).toBe(0);
    expect(await count('select count(*)::int as n from brains where id = $1 and lease_until is not null')).toBe(0);
  });
});
