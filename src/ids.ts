/**
 * Ids say what they name: `s_...` is a source, `c_...` a claim. The types say it too, so a claim's id
 * cannot be passed where a source's belongs. Text from outside becomes an id only through `isId`.
 */
const PREFIX = { source: 's', claim: 'c', entity: 'e', skill: 'k', merge: 'm', rule: 'r', gap: 'q' } as const;
export type Kind = keyof typeof PREFIX;
export type Id<K extends Kind> = `${(typeof PREFIX)[K]}_${string}`;
export type SourceId = Id<'source'>;
export type ClaimId = Id<'claim'>;
export type EntityId = Id<'entity'>;
export type SkillId = Id<'skill'>;

/** The id made from sixteen random digits, see core/random.ts. */
export const idFrom = <K extends Kind>(kind: K, digits: string): Id<K> => `${PREFIX[kind]}_${digits}`;
export const isId = <K extends Kind>(kind: K, text: string): text is Id<K> => new RegExp(`^${PREFIX[kind]}_[0-9a-f]+$`).test(text);
