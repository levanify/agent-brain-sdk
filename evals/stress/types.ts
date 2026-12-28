export interface Entity { id: string; type: string; name: string; also: string[]; mails: string[] }
export interface Fact { id: string; text: string; status: string; s: string; o: string | null; ev: number }
/** What is in the brain when a story is over. */
export interface State { ents: Entity[]; claims: Fact[]; asks: string[] }
export interface M { from: string; text: string; at: string; key?: string; to?: string[]; cc?: string[]; title?: string; kind?: 'email' | 'document'; external?: boolean }
/** A story: what arrives in each round, and what must hold after the last. `seed` puts facts there first, without a model. `check` gives "ok", "asked: ..." or what is wrong. */
export interface Scn { id: string; group: string; what: string; rounds: M[][]; seed?: { names: string[]; claims: { who: number; text: string }[] }; check: (s: State) => string }
