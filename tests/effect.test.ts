/** What `agent-brain-sdk/effect` gives, used the way docs/integrate.md shows it. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Effect } from 'effect';
import { expect, it } from 'vitest';
import { brainFor, createBrain, databaseAt, openBrain } from '../src/effect.js';
import { crew } from './helpers.js';


it('makes, feeds and asks a brain, and says in the type what can go wrong', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'brain-effect-'));
  const { people, join: joins } = crew();
  const [mei, arjun] = [await people.identity(joins('Mei').id), await people.identity(joins('Arjun').id)];
  if (!mei || !arjun) throw new Error('They are not there.');
  const none = { organiser: null, embedder: null };
  const asked = Effect.gen(function* () {
    const caller = yield* createBrain(mei, { name: 'Robotics' });
    const mine = brainFor(none, caller);
    yield* mine.feed({ key: 'note:1', kind: 'note', title: 'Call with Priya', text: 'Priya says yes.' });
    const found = yield* mine.search({ query: 'What did Priya say?' });
    // Somebody else hears that it is not there, as a value and not as a crash.
    const other = yield* openBrain(arjun, caller.brain.id).pipe(Effect.catchTag('NotFound', (e) => Effect.succeed(e.message)));
    return { titles: found.passages.map((p) => p.title), other };
  }).pipe(Effect.provide(databaseAt(folder)));
  try {
    expect(await Effect.runPromise(asked)).toEqual({ titles: ['Call with Priya'], other: 'There is no such brain, or it is not shared with you.' });
  } finally {
    rmSync(folder, { recursive: true });
  }
}, 60_000);
