/** What nobody can guess: ids, and the secret part of links. */
import { randomBytes, randomUUID } from 'node:crypto';
import { Effect } from 'effect';
import { idFrom, type Id, type Kind } from '../ids.js';

export const newId = <K extends Kind>(kind: K): Effect.Effect<Id<K>> => Effect.sync(() => idFrom(kind, randomBytes(8).toString('hex')));
/** For what another system knows it by. */
export const newUuid: Effect.Effect<string> = Effect.sync(() => randomUUID());
export const newSecret: Effect.Effect<string> = Effect.sync(() => randomBytes(24).toString('base64url'));
