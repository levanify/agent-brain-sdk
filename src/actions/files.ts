/** Originals on their way in and out, byte for byte. */
import { Effect, Result, Schema } from 'effect';
import { answerSharing } from '@agent-access/client/effect';
import type { Brain } from '../core/brain.js';
import { StoreFailed } from '../core/files.js';
import { Invalid, readAs } from '../errors.js';
import { atMost, needed, object } from '../fields.js';
import { METADATA } from '../types.js';
import { Asker, enterByLink, Here, Site } from './entering.js';

/** Whoever asked can do nothing about it. */
const isStoreFailed = Schema.is(StoreFailed);
const sure = <A, E, R>(work: Effect.Effect<A, E, R>) => Effect.catchIf(work, isStoreFailed, (e) => Effect.die(new Error(`The file store: ${e.message}`)));
const Upload = object({ name: needed(500), key: Schema.optional(atMost(500)), attachedTo: Schema.optional(atMost(500)), external: Schema.optional(Schema.Literals(['true', 'false'])), why: Schema.optional(atMost(500)) });
const asJson = Schema.decodeUnknownResult(Schema.fromJsonString(Schema.Unknown));

export interface Sent<E> {
  /** `name` carries its name, `external=true` lowers its trust. */
  query: Readonly<Record<string, string>>;
  /** A JSON object, from a header. */
  metadata: string | undefined;
  bytes: Effect.Effect<Uint8Array, E>;
}
/** A file as it is: the server reads it. */
export const take = Effect.fn('files.take')(function* <E>(brain: Brain, { query, metadata: raw, bytes }: Sent<E>) {
  const q = yield* Effect.fromResult(readAs(Upload)(query));
  const said = raw === undefined ? undefined : yield* Effect.fromResult(Result.mapError(asJson(raw), () => new Invalid({ message: 'X-Brain-Metadata must be a JSON object.' })));
  const metadata = yield* Effect.fromResult(readAs(METADATA)(said));
  return yield* sure(brain.feedFile(q.name, yield* bytes, { ...q, metadata, external: q.external === 'true' }));
});
export const original = Effect.fn('files.original')(function* (id: string) { return yield* sure((yield* Here).file(id)); });

/** Whoever holds a link may fetch one original, for a few minutes. */
export const originalByLink = Effect.fn('files.originalByLink')(function* (request: Request, token: string) {
  const { brain, errand } = yield* enterByLink(request, token);
  if (!('fetch' in errand)) return yield* new Invalid({ message: 'This link is for sending files: POST the bytes to it, with ?name=<file name>.' });
  return yield* sure(brain.file(errand.fetch));
});
export const takeByLink = Effect.fn('files.takeByLink')(function* <E>(request: Request, token: string, sent: Sent<E>) {
  const { brain, errand } = yield* enterByLink(request, token);
  if (!('feed' in errand)) return yield* new Invalid({ message: 'This link is for fetching a file.' });
  return yield* take(brain, sent);
});

/** Who may open a brain: the answer to one request of `<agent-share>`. */
export const shareBrain = Effect.fn('files.shareBrain')(function* (request: Request) {
  const brain = yield* Here;
  const { people, origin } = yield* Site;
  return yield* answerSharing(people, request, yield* Asker, { ...(yield* brain.sharing()), url: `${origin}/#/${brain.caller.brain.id}` });
});
