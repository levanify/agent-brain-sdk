/** Putting a claim right. This is the one place where someone's word, and not a fed original, changes what a brain believes. */
import { randomUUID } from 'node:crypto';
import { BrainError, type ClaimId, type ClaimStatus, type EntityId, type Trust } from '../types.js';
import { addClaim } from './claims.js';
import type { BrainSql } from './db.js';
import { feed } from './feed.js';
import { clean, oneLine } from './text.js';

export type Correction = { text: string } | { wrong: true };

/**
 * Replace what a claim says, or strike it out. The correction becomes a source of its own, so the brain
 * can say who corrected it and when. Returns the new claim, or null when it was only struck out.
 */
export async function correctClaim(sql: BrainSql, id: ClaimId, change: Correction, by: { memberId: string; name: string; trust: Trust; why: string }): Promise<ClaimId | null> {
  const old = (await sql.query<{ subject: EntityId; object: EntityId | null; relation: string; status: ClaimStatus; trust: Trust }>('select subject, object, relation, status, trust from claims where brain_id = $1 and id = $2 for update', [sql.brainId, id])).rows[0];
  if (!old) throw new BrainError('not_found', `There is no claim ${id}.`);
  if (old.status === 'past') throw new BrainError('conflict', 'This claim is already marked as no longer true.');
  if (old.trust > by.trust) throw new BrainError('forbidden', 'An owner confirmed this. Ask an owner to change it.');
  if ('wrong' in change) {
    await sql.query(`update claims set status = 'past', valid_until = now() where brain_id = $1 and id = $2`, [sql.brainId, id]);
    await sql.query(`update claims set status = 'current', disputes = null where brain_id = $1 and disputes = $2`, [sql.brainId, id]);
    return null;
  }
  const text = oneLine(clean(change.text, 400));
  if (!text) throw new BrainError('invalid', 'Say what is true instead.');
  const why = by.why.trim();
  const said = await feed(sql, { memberId: by.memberId, domains: [] }, { key: `correction:${randomUUID()}`, kind: 'note', title: `Correction by ${by.name}`, author: by.name, text: why ? `${text}\n\nWhy: ${why}` : text });
  if (said.id === null) throw new BrainError('conflict', 'This correction was erased before.');
  // Already understood: it is one claim, about the same thing as the one it corrects.
  await sql.query('update sources set organised_at = now(), trust = $3 where brain_id = $1 and id = $2', [sql.brainId, said.id, by.trust]);
  const also = (await sql.query<{ entity_id: EntityId }>('select entity_id from claim_entities where brain_id = $1 and claim_id = $2 and place > 1 order by place', [sql.brainId, id])).rows.map((r) => r.entity_id);
  const right = await addClaim(sql, { subject: old.subject, relation: old.relation, object: old.object, also, text, from: new Date(), until: null, trust: by.trust, source: said.id, quote: text, said: new Date() });
  await sql.query(`update claims set status = 'past', valid_until = now(), replaced_by = $3 where brain_id = $1 and id = $2`, [sql.brainId, id, right]);
  return right;
}
