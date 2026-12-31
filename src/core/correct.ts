/** Putting a claim right. This is the one place where someone's word, and not a fed original, changes what a brain believes. */
import { Effect } from 'effect';
import { Conflict, Forbidden, Invalid, NotFound } from '../errors.js';
import type { ClaimId, ClaimStatus, EntityId, Trust } from '../types.js';
import { addClaim } from './claims.js';
import { InBrain } from './db.js';
import { feed } from './feed.js';
import { now } from './now.js';
import { newUuid } from './random.js';
import { clean, oneLine } from '../rules/text.js';

export type Correction = { text: string } | { wrong: true };

/**
 * Replace what a claim says, or strike it out. The correction becomes a source of its own, so the brain
 * can say who corrected it and when. Returns the new claim, or null when it was only struck out.
 */
export const correctClaim = Effect.fn('correct.correctClaim')(function* (id: ClaimId, change: Correction, by: { memberId: string; name: string; trust: Trust; why: string }) {
  const sql = yield* InBrain;
  const old = yield* sql.one<{ subject: EntityId; object: EntityId | null; relation: string; status: ClaimStatus; trust: Trust }>('select subject, object, relation, status, trust from claims where brain_id = $1 and id = $2 for update', [sql.brainId, id]);
  if (!old) return yield* new NotFound({ message: `There is no claim ${id}.` });
  if (old.status === 'past') return yield* new Conflict({ message: 'This claim is already marked as no longer true.' });
  if (old.trust > by.trust) return yield* new Forbidden({ message: 'An owner confirmed this. Ask an owner to change it.' });
  if ('wrong' in change) {
    yield* sql.run(`update claims set status = 'past', valid_until = now() where brain_id = $1 and id = $2`, [sql.brainId, id]);
    yield* sql.run(`update claims set status = 'current', disputes = null where brain_id = $1 and disputes = $2`, [sql.brainId, id]);
    return null;
  }
  const text = oneLine(clean(change.text, 400));
  if (!text) return yield* new Invalid({ message: 'Say what is true instead.' });
  const why = by.why.trim();
  const said = yield* feed({ memberId: by.memberId, domains: [] }, { key: `correction:${yield* newUuid}`, kind: 'note', title: `Correction by ${by.name}`, author: by.name, text: why ? `${text}\n\nWhy: ${why}` : text });
  if (said.id === null) return yield* new Conflict({ message: 'This correction was erased before.' });
  // Already understood: it is one claim, about the same thing as the one it corrects.
  yield* sql.run('update sources set organised_at = now(), trust = $3 where brain_id = $1 and id = $2', [sql.brainId, said.id, by.trust]);
  const also = (yield* sql.all<{ entity_id: EntityId }>('select entity_id from claim_entities where brain_id = $1 and claim_id = $2 and place > 1 order by place', [sql.brainId, id])).map((r) => r.entity_id);
  const today = yield* now;
  const right = yield* addClaim({ subject: old.subject, relation: old.relation, object: old.object, also, text, from: today, until: null, trust: by.trust, source: said.id, quote: text, said: today });
  yield* sql.run(`update claims set status = 'past', valid_until = now(), replaced_by = $3 where brain_id = $1 and id = $2`, [sql.brainId, id, right]);
  return right;
});
