/** Independent scale probe on short normalized mail and chat originals, no question keys. */
import { Brain, createBrain, openDb, type FeedInput } from '../../src/index.js';
import { bench } from '../bench.js';
import { benchmarkDatabase } from '../database.js';
import { bulk } from '../portfolio/load.js';

function* messages(start: number, end: number): Generator<FeedInput> {
  for (let n = start; n < end; n++) {
    const actor = 'desk' + (n % 1000);
    const at = new Date(Date.UTC(2015, 0, 1) + (n % 3650) * 86400000 + Math.floor(n / 3650) * 1000);
    const key = 'case' + String(n).padStart(7, '0');
    const body = 'Confirm reserve on ' + key + ' at the next review.';
    yield Math.floor(n / 1000) % 5 === 0
      ? { key, title: 'Shift review', kind: 'chat', at, text: actor + ': ' + body }
      : {
          key,
          title: 'Reserve review',
          kind: 'email',
          at,
          author: actor + '@desk.example',
          to: ['ic@desk.example'],
          text: body,
        };
  }
}

const max = Number(process.argv[2] ?? 10000);
if (![10000, 100000, 1000000].includes(max) || (max > 10000 && !process.env.AGENT_BRAIN_TEST_DB))
  throw new Error('Use 10000, 100000 or 1000000. Larger runs need a disposable PostgreSQL server.');
const db = await openDb(await benchmarkDatabase());
try {
  const b = new Brain(db, { organiser: null, embedder: null }, await createBrain(db, bench, { name: 'Scale' }));
  for (let n = 10000; n <= max; n *= 10) {
    const start = performance.now(),
      prior = n === 10000 ? 0 : n / 10;
    const count = await bulk(db, b.caller.brain.id, messages(prior, n));
    if (count !== n - prior) throw new Error('Missing inputs');
    const ingestMs = Math.round(performance.now() - start);
    await db.admin.query('analyze sources');
    const size = (await db.admin.query<{ bytes: string }>('select pg_database_size(current_database())::text as bytes'))
      .rows[0]!.bytes;
    console.log(
      JSON.stringify({ n, count, ingestMs, docsPerSecond: Math.round((count * 1000) / ingestMs), bytes: Number(size) }),
    );
    for (const task of ['sender', 'timeline', 'keyword'] as const)
      for (const concurrency of [1, 4]) {
        const run = async (i: number) => {
          const who = 'desk' + i;
          const begin = performance.now();
          if (task === 'keyword') {
            const key = 'case' + String(i).padStart(7, '0');
            const found = await b.search({ query: key });
            if (!found.passages.some((p) => p.text.includes(key))) throw new Error('Missing keyword hit ' + key);
          } else {
            const box = who + '@desk.example';
            const result = await b.every({
              ...(task === 'sender' ? { from: box } : { by: [who, box], order: 'oldest' as const }),
              limit: 10,
              metadataOnly: true,
            });
            if (
              result.total !== (task === 'sender' ? 0.8 : 1) * (n / 1000) ||
              result.missing.length ||
              (task === 'timeline' && result.sources.some((s, j) => j > 0 && s.at! < result.sources[j - 1]!.at!))
            )
              throw new Error('Wrong population or order at ' + n);
          }
          return performance.now() - begin;
        };
        await run(42);
        const times: number[] = [];
        for (let i = 0; i < 20; i += concurrency)
          times.push(...(await Promise.all(Array.from({ length: concurrency }, (_, j) => run(i + j)))));
        times.sort((a, b) => a - b);
        console.log(
          JSON.stringify({
            n,
            task,
            concurrency,
            samples: times.length,
            medianMs: Math.round((times[9]! + times[10]!) / 2),
            p95Ms: Math.round(times[18]!),
          }),
        );
      }
  }
} finally {
  await db.close();
}
