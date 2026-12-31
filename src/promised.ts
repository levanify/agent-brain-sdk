/** What programs with promises are given: a database to ask, a server to call, and a line to an agent. */
import type { Done } from '@agent-access/client';

export interface Rows<T> { rows: T[]; count: number }
export interface Sql { query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<Rows<T>> }
/** Work inside one brain. Only `inBrain` makes one, so a function that takes it cannot be handed the owner's connection, which sees every brain. */
export interface BrainSql extends Sql { readonly brainId: string }

/** Answers requests. Give `fetch` to any server that speaks in those. */
export interface App {
  readonly fetch: (request: Request) => Promise<Response>;
  /** The same by an address, for tests. A path is enough. */
  request(asked: string | URL | Request, init?: RequestInit): Promise<Response>;
  readonly routes: readonly { method: string; path: string }[];
}

/** What a client and a server send each other over, as `@modelcontextprotocol/client` has them. */
export interface Transport { start(): Promise<void>; send(message: object): Promise<void>; close(): Promise<void>; onmessage?: ((message: never) => void) | undefined }
export interface McpOptions {
  /** Hears of every call of a tool, however it ended. */
  report?: ((done: Done) => void) | undefined;
  log?: ((message: string) => void) | undefined;
}
