/** `agent-brain serve`: the server, the dashboard and the work in the background. Loaded only for this command, because all others need no database. */
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { layer as peopleLayer, People } from '@agent-access/client/effect';
import { DocParser } from '@agent-doc-parser/client/effect';
import { runProduct, serve } from '@agent-kit/product/effect/node';
import { ConfigProvider, Console, Effect, Layer, Redacted, Schema } from 'effect';
import { Site } from '../actions/entering.js';
import { upkeep } from '../core/upkeep.js';
import type { Settings } from '../config.js';
import type { Models } from '../core/brain.js';
import { filesFrom } from '../core/files.js';
import { embedderFrom, organiserFrom } from '../core/models.js';
import { localOcr } from '../core/ocr.js';
import { databaseAt } from '../promises.js';
import { appAt, projectOf } from '../server/http.js';
import { linesTo } from '../server/log.js';
import { pageIn } from '../server/web.js';
import { attempt, Existing, failed, hostOf, originOf, ownerKeyIn, why } from './remote.js';
import type { Typed } from './words.js';

class KeyExists extends Schema.TaggedError<KeyExists, { readonly brand: unique symbol }>()('KeyExists', {}) {}
/** Alone on this computer it starts without any setting: a key is made once, and kept beside the brains. */
const ownerKey = Effect.fnUntraced(function* (set: Settings, host: string) {
  if (Object.keys(set.people).length || !['127.0.0.1', 'localhost', '::1'].includes(host)) return null;
  yield* attempt(() => mkdir(set.home, { recursive: true, mode: 0o700 }));
  const file = ownerKeyIn(set.home);
  // Fails if there is one already, which is then used.
  yield* Effect.tryPromise({
    try: () => writeFile(file, `${randomBytes(24).toString('base64url')}\n`, { mode: 0o600, flag: 'wx' }), catch: (error) => (Schema.is(Existing)(error) ? new KeyExists() : failed(why(error))),
  }).pipe(Effect.catchTag('KeyExists', () => Effect.void));
  return (yield* attempt(() => readFile(file, 'utf8'))).trim();
});
const parserOf = ({ localOcr: language, parser }: Settings) => (language ? Effect.fromResult(localOcr(language))
  : parser ? DocParser.make({ ...parser, key: parser.key === undefined ? undefined : Redacted.make(parser.key) }) : Effect.succeed(null));
const modelsOf = Effect.fnUntraced(function* (set: Settings) {
  return {
    organiser: yield* Effect.fromResult(organiserFrom(set.organiser)), labeller: yield* Effect.fromResult(organiserFrom(set.labeller)), embedder: yield* Effect.fromResult(embedderFrom(set.embedder)),
    files: yield* filesFrom(set.files, set.s3), parser: yield* parserOf(set), monthlyTokenLimit: set.monthlyTokenLimit, callsAtOnce: set.callsAtOnce,
  } satisfies Models;
});

export function start(set: Settings, words: Typed): void {
  const host = hostOf(set, words), origin = originOf(set, words);
  const around = Effect.gen(function* () {
    const key = yield* ownerKey(set, host);
    const models = yield* modelsOf(set);
    const people = peopleLayer(projectOf(origin)).pipe(Layer.provide(ConfigProvider.layer(ConfigProvider.fromUnknown({ ...set.people, ...(key && { OWNER_KEY: key }) }))));
    const site = Layer.effect(Site, Effect.map(People, (who) => ({ origin: projectOf(origin).origin, people: who, models, creditsPerMillionTokens: set.creditsPerMillionTokens })));
    const app = appAt({ origin, page: pageIn(fileURLToPath(new URL('../../web', import.meta.url))), maxFileBytes: set.maxFileBytes });
    return { key, models, app, services: Layer.provideMerge(site, Layer.mergeAll(people, databaseAt(set.db, { pool: set.dbPool }, 3))) };
  });
  const main = Effect.gen(function* () {
    const { key, models, app, services } = yield* around;
    // Docker kills it after ten seconds. What is open gets three to answer, and what it writes gets five more to be saved, two of them from the database itself. What agents did takes five at most to report.
    return yield* Effect.gen(function* () {
      yield* serve(app, { port: set.port, host, lastAnswers: '3 seconds' });
      yield* Console.log(`Brain server on ${origin}${key ? `\n  owner key  ${key}   (to sign in, kept in ${ownerKeyIn(set.home)})` : ''}\n  agents     ${origin}/mcp\n  model      ${models.organiser?.name ?? models.labeller?.name ?? 'none: everything can be searched. For labels or facts, set AGENT_BRAIN_LLM.'}${models.labeller && models.organiser ? `\n  labels     ${models.labeller.name}` : ''}\n  originals  ${models.files.name}\n  parser     ${set.localOcr ? `local OCR ${set.localOcr}` : set.parser?.url ?? 'none: scans and pictures are kept, without their text. Set AGENT_DOC_PARSER_URL.'}`);
      yield* Effect.forkScoped(upkeep(models));
      return yield* Effect.never;
    }).pipe(Effect.scoped, Effect.provide(services));
  });
  // On standard error, with the time. Standard output is for what a person started it for.
  const lines = linesTo((message, at) => { process.stderr.write(`${at.toISOString()} ${message}\n`); });
  runProduct(main, lines, { longestStop: '9 seconds', logs: 'whole' });
}
