/** Tells Agent Access what an agent did, so that those who run an organisation see it. */
import { AsyncLocalStorage } from 'node:async_hooks';
import { AccessError, type AgentIdentity, type Done } from '@agent-access/client';
import { z } from 'zod';
import { BrainError } from '../types.js';

/** All that a report needs to know of an agent. A link carries it too, for what is done with it later. */
export interface Acting extends Pick<AgentIdentity, 'organization'> { person: { id: string }; agent: { id: string } }

const inside = new AsyncLocalStorage<true>();
/** A tool uses several methods of a brain, and some of those use others. Only the outermost is what the agent did, so only that is told. */
export async function telling<T>(tell: ((done: Done) => void) | undefined, action: string, item: () => string | undefined, run: () => Promise<T>): Promise<T> {
  if (!tell || inside.getStore()) return run();
  const started = performance.now();
  const ended = (outcome: Done['outcome']) => tell({ action, outcome, item: item(), ms: performance.now() - started });
  try {
    const done = await inside.run(true, run);
    ended('ok');
    return done;
  } catch (e) {
    ended(e instanceof BrainError || e instanceof AccessError || e instanceof z.ZodError ? 'refused' : 'failed');
    throw e;
  }
}
/** For what the server does by itself while an agent is there. */
export const untold = <T>(run: () => Promise<T>): Promise<T> => inside.run(true, run);
/** The id in what was asked, if it is one. Never anything else: that is what somebody wrote. */
export const idIn = (text: unknown): string | undefined => (typeof text === 'string' ? /^[a-z]_[0-9a-f]{16}(?=#|$)/.exec(text)?.[0] : undefined);
