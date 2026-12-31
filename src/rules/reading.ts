/** What one call to the organiser reads and answers, before any of it is saved. */
import { Schema } from 'effect';
import type { ClaimId, DatedBy, EntityId, SourceId, Trust } from '../types.js';
import type { Known } from './names.js';

const { String, Boolean, NullOr } = Schema;
const Strings = Schema.mutable(Schema.Array(String));
export const Answer = Schema.Struct({
  entities: Schema.mutable(Schema.Array(Schema.Struct({
    ref: String, known: NullOr(String), type: String, name: String, also: Strings, email: NullOr(String), renamed: Boolean, not: Strings,
  }))),
  claims: Schema.mutable(Schema.Array(Schema.Struct({
    ref: String, source: String, subject: String, relation: String, object: NullOr(String), also_about: Strings, text: String, quote: String, date: NullOr(String),
    from: NullOr(String), until: NullOr(String), replaces: Strings, same_as: NullOr(String),
  }))),
  new_terms: Schema.mutable(Schema.Array(Schema.Struct({ of: Schema.Literals(['entity', 'relation']), name: String, about: String }))),
  written: Schema.mutable(Schema.Array(Schema.Struct({ source: String, date: String, quote: String }))),
});
export type Answer = typeof Answer.Type;

export interface SourceRow {
  id: SourceId; key: string; version: number; kind: string; title: string; author: string | null; people: string[]; sent_to: string[]; copied_to: string[]; at: Date; dated_by: DatedBy; fed_at: Date; text: string; trust: Trust;
  thread: string | null; read_to: number; fed_by: string | null;
  /** What whoever fed it, or the brain, wants recorded, in their words. */
  extract: string;
}
/** A source, or a stretch of a long one: its passages up to `to`. `before` is what was said earlier that this rests on. */
export interface Piece { source: SourceRow; text: string; to: number; last: boolean; before: string }
export interface OldClaim { id: ClaimId; things: EntityId[]; relation: string; text: string; trust: Trust; valid_from: Date | null; at: Date | null }

/** What one call read, before any of it is saved. */
export interface Reading { context: Context; pieces: Piece[]; answer: Answer }
/** A claim of a reading, and one from an earlier reading of the same round (`2.C5`) that it replaces or repeats. */
export interface Link { claim: string; earlier: string; how: 'replaces' | 'same' }
/** A saved claim, as far as a newer one needs to know it. */
export interface Held { id: ClaimId; things: EntityId[]; trust: Trust; from: Date | null }
export interface Context { terms: { kind: string; name: string; about: string }[]; entities: Known[]; claims: OldClaim[]; domains: string[]; before: string[] }

/** `O12` is the twelfth of its list. */
export const numbered = (kind: string, ref: string | null): number => Number(new RegExp(`^${kind}(\\d+)$`).exec(ref ?? '')?.[1]) - 1;
export const whenOf = (s: SourceRow): Date | null => (s.dated_by === 'added' ? null : s.at);
