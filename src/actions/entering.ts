/** Who came in, and which brains that opens for them. The doors ask here, and everything behind them works with what this gives. */
import { traceOf, type AgentIdentity, type Done, type PeopleShape } from '@agent-access/client/effect';
import { respond, type Entered } from '@agent-kit/product/effect';
import { Context, Effect } from 'effect';
import { listBrains, openBrain, openLink, type Caller, type Who } from '../core/access.js';
import { brainFor, type Brain, type Models } from '../core/brain.js';
import type { Acting } from '../core/report.js';
import { Forbidden } from '../errors.js';

/** What this server has to work with, and where it is. */
export class Site extends Context.Service<Site, {
  readonly origin: string; readonly people: PeopleShape;
  /** Without `record`, which is added here for each request. */
  readonly models: Omit<Models, 'record'>;
  /** What a person pays for the organising they ask for. Null for nothing. */
  readonly creditsPerMillionTokens: number | null;
}>()('agent-brain/Site') {}
/** Who asks: a person in the dashboard, or an agent with its token. */
export class Asker extends Context.Service<Asker, Who>()('agent-brain/Asker') {}
/** The one brain that an address names. */
export class Here extends Context.Service<Here, Brain>()('agent-brain/Here') {}
/** The brains that an agent may use here. */
export class Shelf extends Context.Service<Shelf, { readonly brains: readonly Brain[]; readonly origin: string }>()('agent-brain/Shelf') {}

/** What a link keeps of an agent is all that a report needs. Nobody signs in with this. */
export const identityOf = ({ organization, person, agent }: Acting): AgentIdentity => ({
  organization, person: { ...person, name: '', email: '', confirmed: false }, agent: { ...agent, name: '' }, scopes: [], organizations: [], principals: [], signedOutAt: null,
});
/** Every brain here is made by this, so whatever an agent does with one, by any address, is told to Agent Access. */
const brainOf = Effect.fn('entering.brainOf')(function* (request: Request, caller: Caller) {
  const { people, models } = yield* Site;
  const trace = traceOf(request);
  return brainFor({ ...models, record: (who: Acting, done: Done) => people.record(identityOf(who), { ...done, trace }) }, caller);
});

export const enterBrain = Effect.fn('entering.enterBrain')(function* (request: Request, who: Who, id: string) {
  return yield* brainOf(request, yield* openBrain(who, id));
});
/** All of them, or only the one that is named. */
export const enterBrains = Effect.fn('entering.enterBrains')(function* (request: Request, who: Who, only: string | undefined) {
  const callers = only === undefined ? yield* listBrains(who) : [yield* openBrain(who, only)];
  return yield* Effect.forEach(callers, (caller) => brainOf(request, caller), { concurrency: 1 });
});
/** With the token of a link, for whoever holds it. */
export const enterByLink = Effect.fn('entering.enterByLink')(function* (request: Request, token: string) {
  const { caller, errand } = yield* openLink(token);
  return { brain: yield* brainOf(request, caller), errand };
});

/** For an agent: it has to be allowed to read. Fails with the answer that makes it sign in. */
export const enterAgent = Effect.fn('entering.enterAgent')(function* (request: Request) {
  const { people } = yield* Site;
  const agent = yield* people.agent(request).pipe(Effect.catchTag('Respond', ({ response }) => respond(response)));
  if (!agent.scopes.includes('read')) return yield* new Forbidden({ message: 'This agent may not read brains. Its person can connect it again and let it.' });
  return agent;
});
/** An agent finds the tools that feed only if there is a brain that it may feed. */
export const enteredWith = (brains: readonly Brain[], origin: string, record?: Entered<Shelf>['record']): Entered<Shelf> => ({
  scopes: brains.some((b) => b.may('editor')) ? ['read', 'write'] : ['read'], services: Shelf.context({ brains, origin }), record,
});
export { isUp } from '../core/db.js';
