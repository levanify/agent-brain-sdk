/** What `agent-brain-sdk/effect` gives, used the way docs/integrate.md shows it. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { Database } from '@agent-kit/database/effect';
import { Effect, ManagedRuntime } from 'effect';
import { expect, inject, it } from 'vitest';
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

it('saves what a request that was left behind is still writing when a server stops', async () => {
  const runtime = ManagedRuntime.make(databaseAt('memory:', { snapshot: new Blob([new Uint8Array(await readFile(inject('snapshot')))]) }, 3));
  const db = await runtime.runPromise(Database);
  // Like a handler that got no answer in time: nobody interrupts it. Alone, the database would give it two seconds.
  let isSaved = false;
  const writes = Effect.runPromiseExit(db.transaction(Effect.andThen(Effect.sleep('2700 millis'), db.one('select 1 as n')))).then((exit) => { isSaved = exit._tag === 'Success'; });
  await new Promise((later) => { setTimeout(later, 100); });
  await runtime.dispose();
  // The program ends here.
  expect(isSaved).toBe(true);
  await writes;
});
