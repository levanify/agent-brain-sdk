/** How far a source can be trusted, by where it came from. */
import { TRUST, type Trust } from '../types.js';

/** The domain of the real address. A display name can say anything, so with `Name <address>` only the last bracket counts. */
export function domainOf(who: string | undefined): string | null {
  const address = who?.includes('<') ? who.slice(who.lastIndexOf('<') + 1) : who;
  return /^\s*[^\s@<>]+@([a-z0-9.-]+\.[a-z0-9-]+)\s*>?\s*$/i.exec(address ?? '')?.[1]?.toLowerCase() ?? null;
}

/**
 * Outside or inside, judged by the address it came from. When a brain knows its own domains, mail
 * without a readable address counts as outside: not knowing is no reason to trust.
 */
export function trustOf(input: { kind: string; author?: string | undefined; external: boolean }, domains: string[]): Trust {
  if (input.external || input.kind === 'web') return TRUST.external;
  if (!domains.length) return TRUST.internal;
  const from = domainOf(input.author);
  if (!from) return input.kind === 'email' ? TRUST.external : TRUST.internal;
  return domains.some((d) => from === d || from.endsWith(`.${d}`)) ? TRUST.internal : TRUST.external;
}
