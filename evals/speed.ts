/**
 * How fast is a large brain? Fills one with made-up entities and claims, then times every way of reading it.
 *   tsx evals/speed.ts [claims] [database] [numbers in a vector]      default 20000, memory: and no search by meaning
 */
import { createBrain } from '../src/core/access.js';
import { Brain } from '../src/core/brain.js';
import { openDb } from '../src/core/db.js';
import { nameKey } from '../src/core/entities.js';
import { feed } from '../src/core/feed.js';
import { toVector, wordPrefix } from '../src/core/text.js';
import { bench } from './bench.js';

const claims = Number(process.argv[2] ?? 20_000);
const entities = Math.round(claims / 4);
const sources = Math.round(claims / 10);
const db = await openDb(process.argv[3] ?? 'memory:');
const size = Number(process.argv[4] ?? 0);
const { brain, member } = await createBrain(db, bench, { name: 'Speed', domains: ['a.example'] });
const id = (kind: string, n: number) => `${kind}_${n.toString(16).padStart(16, '0')}`;
const WORDS = 'budget pilot drone vendor contract permit safety sensor crane harbour image review licence battery model invoice schedule partner audit training'.split(' ');
const word = (n: number) => WORDS[n % WORDS.length]!;
const name = (n: number) => `${['Kestrel', 'Aeromark', 'Bluefin', 'Cobalt', 'Delta', 'Evergate', 'Fathom'][n % 7]} ${word(n)} ${n}`;
const t0 = Date.now();
await db.inBrain(brain.id, async (sql) => {
  const real: string[] = [];
  for (let i = 0; i < sources; i++) real.push((await feed(sql, { memberId: member.id, domains: brain.domains }, { key: `d:${i}`, title: `Note ${i}`, text: `${name(i)} and ${name(i * 3)} discussed the ${word(i)} ${word(i * 7)} for site ${i}. The ${word(i + 5)} is due on day ${i % 300}.` })).id!);
  await sql.query(`insert into entities (brain_id, id, type, name) select $1, * from unnest($2::text[], $3::text[], $4::text[])`, [brain.id, ...[(n: number) => id('e', n), (n: number) => (n % 3 ? 'organisation' : 'person'), name].map((f) => Array.from({ length: entities }, (_, n) => f(n)))]);
  await sql.query(`insert into names (brain_id, entity_id, key, name) select $1, * from unnest($2::text[], $3::text[], $4::text[]) on conflict do nothing`, [brain.id, ...[(n: number) => id('e', n), (n: number) => nameKey(name(n)), name].map((f) => Array.from({ length: entities }, (_, n) => f(n)))]);
  for (let from = 0; from < claims; from += 2000) {
    const some = Array.from({ length: Math.min(2000, claims - from) }, (_, i) => from + i);
    const texts = some.map((n) => `${name(n % entities)} has the ${word(n)} ${word(n * 3 + 1)} number ${n} with ${name((n * 7 + 1) % entities)}.`);
    const vectors = texts.map((t) => toVector(wordPrefix(brain.id), t));
    await sql.query(`insert into claims (brain_id, id, subject, relation, object, text, valid_from, trust, terms, length) select $1, a, b, 'uses', c, d, now(), 2, e::tsvector, f from unnest($2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::int[]) x(a, b, c, d, e, f)`,
      [brain.id, some.map((n) => id('c', n)), some.map((n) => id('e', n % entities)), some.map((n) => id('e', (n * 7 + 1) % entities)), texts, vectors.map((v) => v.vector), vectors.map((v) => v.length)]);
    await sql.query(`insert into claim_entities (brain_id, claim_id, entity_id, place) select $1, * from unnest($2::text[], $3::text[], $4::int[]) on conflict do nothing`, [brain.id, some.flatMap((n) => [id('c', n), id('c', n)]), some.flatMap((n) => [id('e', n % entities), id('e', (n * 7 + 1) % entities)]), some.flatMap(() => [0, 1])]);
    await sql.query(`insert into evidence (brain_id, claim_id, source_id, quote, said_at) select $1, a, b, 'said so', now() from unnest($2::text[], $3::text[]) x(a, b)`, [brain.id, some.map((n) => id('c', n)), some.map((n) => real[n % sources]!)]);
  }
});
console.log(`${sources} sources, ${entities} entities, ${claims} claims, filled in ${Math.round((Date.now() - t0) / 1000)} s`);

// Made-up vectors: the time does not depend on what they say.
const embedder = size ? { name: 'made/up', embed: async (texts: string[]) => texts.map(() => Array.from({ length: size }, () => Math.random() - 0.5)) } : null;
if (size) for (const table of ['claims', 'passages']) {
  const { rows } = await db.admin.query<{ id: string }>(`select id::text as id from ${table} where brain_id = $1`, [brain.id]);
  for (let from = 0; from < rows.length; from += 1000) {
    const some = rows.slice(from, from + 1000);
    await db.admin.query(`update ${table} t set embedding = v.e::vector, embedding_model = 'made/up' from unnest($2::text[], $3::text[]) v(id, e) where t.brain_id = $1 and t.id::text = v.id`,
      [brain.id, some.map((x) => x.id), (await embedder!.embed(some.map(() => ''))).map((v) => `[${v.map((n) => n.toFixed(4)).join(',')}]`)]);
  }
}
const b = new Brain(db, { organiser: null, embedder }, { brain, member });
const time = async (what: string, run: (i: number) => Promise<unknown>) => {
  const ms: number[] = [];
  for (let i = 0; i < 7; i++) { const t = performance.now(); await run(i * 13); ms.push(performance.now() - t); }
  ms.sort((x, y) => x - y);
  console.log(`${what.padEnd(28)} median ${Math.round(ms[3]!)} ms, slowest ${Math.round(ms[6]!)} ms`);
};
await time('search, common words', (i) => b.search({ query: `${word(i)} ${word(i + 3)} due` }));
await time('search, a name', (i) => b.search({ query: `${name(i)} contract` }));
await time('open a page', (i) => b.open(name(i)));
await time('related, 2 steps', (i) => b.related(id('e', i), { hops: 2 }));
await time('path between two', (i) => b.related(id('e', i), { to: id('e', (i + 900) % entities) }));
await time('overview', () => b.overview());
await time('map', () => b.graph());
await time('list of entities', () => b.entities({ limit: 1000 }));
await time('review', () => b.review());
await db.close();
