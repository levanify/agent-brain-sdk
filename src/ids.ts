/**
 * Ids say what they name: `s_...` is a source, `c_...` a claim. The types say it too, so a claim's id
 * cannot be passed where a source's belongs. Text from outside becomes an id only through `isId`.
 */
import { randomBytes } from 'node:crypto';

const PREFIX = { source: 's', claim: 'c', entity: 'e', skill: 'k', merge: 'm', rule: 'r', gap: 'q' } as const;
export type Kind = keyof typeof PREFIX;
export type Id<K extends Kind> = `${(typeof PREFIX)[K]}_${string}`;
export type SourceId = Id<'source'>;
export type ClaimId = Id<'claim'>;
export type EntityId = Id<'entity'>;
export type SkillId = Id<'skill'>;

export const newId = <K extends Kind>(kind: K): Id<K> => `${PREFIX[kind]}_${randomBytes(8).toString('hex')}` as Id<K>;
export const isId = <K extends Kind>(kind: K, text: string): text is Id<K> => new RegExp(`^${PREFIX[kind]}_[0-9a-f]+$`).test(text);
