/** What one call to the organiser reads and answers, before any of it is saved. */
import { z } from 'zod';
import type { ClaimId, DatedBy, EntityId, SourceId, Trust } from '../types.js';
import type { Known } from './entities.js';

export const Answer = z.object({
  entities: z.array(z.object({
    ref: z.string(), known: z.string().nullable(), type: z.string(), name: z.string(), also: z.array(z.string()), email: z.string().nullable(), renamed: z.boolean(), not: z.array(z.string()),
  })),
  claims: z.array(z.object({
    ref: z.string(), source: z.string(), subject: z.string(), relation: z.string(), object: z.string().nullable(), also_about: z.array(z.string()), text: z.string(), quote: z.string(), date: z.string().nullable(),
    from: z.string().nullable(), until: z.string().nullable(), replaces: z.array(z.string()), same_as: z.string().nullable(),
  })),
  new_terms: z.array(z.object({ of: z.enum(['entity', 'relation']), name: z.string(), about: z.string() })),
  written: z.array(z.object({ source: z.string(), date: z.string(), quote: z.string() })),
});
export type Answer = z.infer<typeof Answer>;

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
