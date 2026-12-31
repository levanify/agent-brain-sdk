/** Search by meaning, prepared ahead: passages and claims that have no embedding yet get one. */
import { Effect, Exit } from 'effect';
import { InBrain, inBrain } from './db.js';
import type { Embedder } from './models.js';
import { each, failures, paidFor, unlessEnding } from './together.js';

const AT_ONCE = 64;
/** Requests at a time. A long document has thousands of passages. */
const REQUESTS = 4;
const TEXT = { passages: `heading || E'\\n' || coalesce((select string_agg(l.value, ', ' order by l.type, l.value) || E'\\n' from labels l where l.brain_id = passages.brain_id and l.source_id = passages.source_id and l.n = passages.n), '') || text`, claims: 'text' } as const;
/** Texts share a request in this order. Without one it is that of the disk, which changes. It is put on what was chosen, because sorting all that waits would read a large brain again for each request. */
const PLACE = { passages: '(source_id, n)', claims: 'id' };

/** No embedding yet, or one of another model than $2. Written so that an index finds them. */
export const unembedded = (t: string, model: string): string => `(${t}.embedding_model is null or ${t}.embedding_model < ${model} or ${t}.embedding_model > ${model})`;

export const embedPending = Effect.fn('embed.embedPending')(function* (brainId: string, model: Embedder) {
  let done = 0;
  for (const table of ['passages', 'claims'] as const) {
    for (;;) {
      yield* unlessEnding;
      // Rows embedded by another model count as not embedded, so changing the model just works.
      const rows = yield* inBrain(brainId, InBrain.use((sql) => sql.all<{ id: string; text: string }>(`select id, text from (select id, ${PLACE[table]} as place, ${TEXT[table]} as text from ${table} where brain_id = $1 and ${unembedded(table, '$2')} limit ${AT_ONCE * REQUESTS}) chosen order by place, id`, [brainId, model.name])));
      if (!rows.length) break;
      const parts = Array.from({ length: Math.ceil(rows.length / AT_ONCE) }, (_, i) => rows.slice(i * AT_ONCE, (i + 1) * AT_ONCE));
      const answers = yield* each(parts, (p) => paidFor(model.embed(p.map((r) => r.text)), '1 second'));
      const came = parts.flatMap((p, i) => (Exit.isSuccess(answers[i]!) ? p : []));
      const vectors = answers.flatMap((a) => (Exit.isSuccess(a) ? a.value : []));
      yield* inBrain(brainId, InBrain.use((sql) => sql.run(
        `update ${table} t set embedding = v.e::vector, embedding_model = $4 from unnest($2::text[], $3::text[]) v(id, e) where t.brain_id = $1 and t.id = v.id`, [brainId, came.map((r) => r.id), vectors.map((v) => `[${v.join(',')}]`), model.name])));
      // Those that came back are kept, and only the others are asked for again.
      for (const why of failures(answers)) return yield* Effect.failCause(why);
      done += rows.length;
    }
  }
  return done;
});
