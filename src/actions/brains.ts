/** What the dashboard and programs can do, each with its address below `/v1`. No rules live here: the brain itself says who may. */
import { action, Stopping, undescribed } from '@agent-kit/product/effect';
import { Deferred, Effect, Schema } from 'effect';
import { createBrain, listBrains } from '../core/access.js';
import { Conflict, Invalid, readAs, REFUSALS } from '../errors.js';
import { atMost, list, needed, object, whole, yesNo } from '../fields.js';
import { BatchInput, BrainInput, Decision, EveryInput, FeedInput, LookInput, POLICY, RuleInput, SearchInput, Switches, TermInput } from '../types.js';
import { Asker, Here, Site } from './entering.js';

const Ok = Schema.Struct({ ok: Schema.Literal(true) });
const ok: typeof Ok.Type = { ok: true };
const common = { tool: false, errors: REFUSALS } as const;
const reads = { ...common, scope: 'read', answer: undescribed } as const;
/** It changes something, and there is nothing to say about it. */
const changes = { ...common, scope: 'write', answer: Ok } as const;
const makes = { ...common, scope: 'write', answer: undescribed } as const;
const none = object({});
const named = object({ id: Schema.String });
const text = Schema.optional(Schema.String);
/** Works with the one brain of the address. */
const here = <A, E, R>(work: (brain: Here['Service']) => Effect.Effect<A, E, R>) => Effect.flatMap(Here, work);
const done = <A, E, R>(work: (brain: Here['Service']) => Effect.Effect<A, E, R>) => Effect.as(here(work), ok);

const unfinished = (e: { message: string }) => Effect.fail(new Conflict({ message: `Not finished: ${e.message}` }));

/** For whoever is signed in. */
export const everywhere = [
  action({
    ...reads, name: 'who_am_i', path: '/me', input: none, description: 'Who is signed in, and the organisations they are in.',
    run: Effect.fnUntraced(function* () {
      const { person, organizations } = yield* Asker;
      return { person: { id: person.id, name: person.name }, organizations: organizations.map(({ id, name }) => ({ id, name })), alone: (yield* Site).people.kind === 'me' };
    }),
  }),
  action({
    ...reads, name: 'list_brains', path: '/brains', input: none, description: 'The brains that they may open.',
    run: Effect.fnUntraced(function* () { return { brains: (yield* listBrains(yield* Asker)).map(({ brain, member }) => ({ ...brain, role: member.role })) }; }),
  }),
  action({
    ...makes, name: 'create_brain', path: '/brains', input: BrainInput, description: 'Make a brain.',
    run: Effect.fnUntraced(function* (input) { return { brain: (yield* createBrain(yield* Asker, input)).brain }; }),
  }),
] as const;

const which = { brain: Schema.String };
/** The brain itself, at its own address. */
export const itself = [
  action({
    ...changes, name: 'change_brain', path: '/:brain', method: 'PATCH', description: 'Another name, purpose or domains.', input: object({ ...which, name: text, purpose: text, domains: Schema.optional(list(Schema.String)) }),
    run: ({ name, purpose, domains }) => done((brain) => brain.update({ name, purpose, domains })),
  }),
  action({ ...changes, name: 'delete_brain', path: '/:brain', method: 'DELETE', destructive: true, description: 'Delete a brain with everything in it.', input: object(which), run: () => done((brain) => Effect.catchTag(brain.delete(), 'StoreFailed', (e) => Effect.die(new Error(e.message)))) }),
] as const;

/** Inside one brain. */
export const inside = [
  action({ ...changes, name: 'switch', path: '/switches', description: 'Facts and labels, on or off.', input: Switches, run: (to) => done((brain) => brain.turn(to)) }),
  action({ ...reads, name: 'overview', path: '/overview', input: none, description: 'What a brain holds.', run: () => here((brain) => brain.overview()) }),
  action({ ...reads, name: 'search', path: '/search', method: 'POST', input: SearchInput, description: 'The best that fits.', run: (q) => here((brain) => brain.search(q)) }),
  action({ ...reads, name: 'every', path: '/every', method: 'POST', input: EveryInput, description: 'All that fits, page by page.', run: (q) => here((brain) => brain.every(q)) }),
  action({ ...reads, name: 'open_many', path: '/open', method: 'POST', input: BatchInput, description: 'Up to four originals.', run: (input) => here((brain) => brain.openMany(input)) }),
  action({ ...reads, name: 'open', path: '/open/:id', input: named, description: 'What an id or a name leads to.', run: ({ id }) => here((brain) => brain.open(id)) }),
  action({
    ...reads, name: 'related', path: '/related', input: object({ from: Schema.String.check(Schema.isMinCodePoints(1)), to: text, hops: Schema.optional(whole(1, 3)) }), description: 'What something is linked to.',
    run: ({ from, ...options }) => here((brain) => brain.related(from, options)),
  }),
  action({
    ...reads, name: 'entities', path: '/entities', input: object({ type: text, words: Schema.optional(atMost(200)), limit: Schema.optional(whole(1, 1000)), offset: Schema.optional(whole(0)) }), description: 'People and things by name.',
    run: (q) => here((brain) => brain.directory(q)),
  }),
  action({ ...reads, name: 'graph', path: '/graph', input: object({ sources: Schema.optional(whole(1, 100)), crowded: Schema.optional(yesNo) }), description: 'The map.', run: (q) => here((brain) => brain.graph(q)) }),
  action({ ...reads, name: 'sources', path: '/sources', input: none, description: 'The latest originals.', run: () => here((brain) => Effect.map(brain.sources(500), (sources) => ({ sources }))) }),
  action({ ...reads, name: 'skills', path: '/skills', input: none, description: 'Approved skills.', run: () => here((brain) => Effect.map(brain.skills(), (skills) => ({ skills }))) }),
  action({ ...reads, name: 'gaps', path: '/gaps', input: none, description: 'Questions that it could not answer.', run: () => here((brain) => Effect.map(brain.gaps(), (gaps) => ({ gaps }))) }),
  action({ ...changes, name: 'close_gap', path: '/gaps/:id', method: 'DELETE', input: named, description: 'A question that needs no answer any more.', run: ({ id }) => done((brain) => brain.closeGap(id)) }),
  action({ ...reads, name: 'terms', path: '/terms', input: none, description: 'Kinds of things, topics and relations.', run: () => here((brain) => Effect.map(brain.terms(), (terms) => ({ terms }))) }),
  action({ ...changes, name: 'add_term', path: '/terms', input: TermInput, description: 'Define a kind of thing.', run: (term) => done((brain) => brain.addTerm(term)) }),
  action({ ...makes, name: 'relabel', path: '/relabel', input: none, description: 'Put the labels on again.', run: () => here((brain) => Effect.map(brain.relabel(), (sources) => ({ sources }))) }),

  action({ ...makes, name: 'feed', path: '/feed', input: FeedInput, description: 'Give it a text to keep.', run: (input) => here((brain) => brain.feed(input)) }),
  action({ ...reads, name: 'linked', path: '/sources/:id/linked', input: named, description: 'What would go with a source.', run: ({ id }) => here((brain) => brain.linked(id)) }),
  action({
    ...makes, name: 'erase', path: '/sources/:id', method: 'DELETE', destructive: true, input: object({ id: Schema.String, linked: text }), description: 'Remove a source, and everything linked to it unless `linked` is "false".',
    run: ({ id, linked }) => here((brain) => brain.erase(id, { linked: linked !== 'false' })),
  }),
  action({ ...changes, name: 'remove_claim', path: '/claims/:id', method: 'DELETE', destructive: true, input: named, description: 'Take a claim out as if it had never been said.', run: ({ id }) => done((brain) => brain.removeClaim(id)) }),
  action({ ...reads, name: 'look', path: '/look', input: LookInput, description: 'Everything in the brain, to look through.', run: (q) => here((brain) => brain.look(q)) }),
  action({ ...reads, name: 'policies', path: '/policies', input: none, description: 'What is kept out.', run: () => here((brain) => brain.policies()) }),
  action({
    ...changes, name: 'set_policy', path: '/policies/:whose', method: 'PUT', input: object({ whose: Schema.String, ...POLICY }), description: 'Decide what is kept out.',
    run: Effect.fnUntraced(function* ({ whose, ...policy }) {
      const side = yield* Effect.fromResult(readAs(Schema.Literals(['brain', 'mine']))(whose));
      return yield* done((brain) => brain.setPolicy(side, policy));
    }),
  }),
  action({ ...changes, name: 'allow', path: '/allow', input: object({ key: needed(500) }), description: 'Take something after all that was left out.', run: ({ key }) => done((brain) => brain.allow(key)) }),
  action({
    ...makes, name: 'correct', path: '/claims/:id/correct', input: object({ id: Schema.String, text, wrong: Schema.optional(Schema.Boolean), why: Schema.optional(atMost(500)) }), description: 'Say what is true instead, or that it is wrong.',
    run: Effect.fnUntraced(function* ({ id, text: right, wrong, why }) {
      if (!right?.trim() && !wrong) return yield* new Invalid({ message: 'Give the true statement, or wrong: true.' });
      return yield* here((brain) => brain.correct(id, right?.trim() ? { text: right } : { wrong: true }, why));
    }),
  }),
  action({ ...reads, name: 'rules', path: '/rules', input: none, description: 'What agents feed it by themselves.', run: () => here((brain) => Effect.map(brain.rules(), (rules) => ({ rules }))) }),
  action({ ...makes, name: 'add_rule', path: '/rules', input: RuleInput, description: 'Let an agent feed it.', run: (rule) => here((brain) => Effect.map(brain.addRule(rule), (id) => ({ id }))) }),
  action({ ...changes, name: 'remove_rule', path: '/rules/:id', method: 'DELETE', input: named, description: 'Stop that.', run: ({ id }) => done((brain) => brain.removeRule(id)) }),

  action({ ...reads, name: 'review', path: '/review', input: none, description: 'What waits for an owner.', run: () => here((brain) => Effect.map(brain.review(), (items) => ({ items }))) }),
  action({ ...changes, name: 'decide', path: '/review', input: Decision, description: 'Approve or reject it.', run: (decision) => done((brain) => brain.decide(decision)) }),
  action({ ...reads, name: 'merged', path: '/entities/:id/merged', input: named, description: 'What went into one thing.', run: ({ id }) => here((brain) => Effect.map(brain.merged(id), (merged) => ({ merged }))) }),
  action({ ...changes, name: 'separate', path: '/entities/:id/separate', input: named, description: 'Take two things apart again.', run: ({ id }) => done((brain) => brain.separate(id)) }),
  action({ ...reads, name: 'export', path: '/export', input: none, description: 'Every page as a file.', run: () => here((brain) => Effect.map(brain.export(), (files) => ({ files }))) }),
] as const;

/** Do now what is waiting. No action, because Agent Access can refuse it for reasons of its own, such as that there are no credits. */
export const tendNow = Effect.fn('brains.tendNow')(function* () {
  const { people: { credits }, creditsPerMillionTokens: price } = yield* Site;
  const { person } = yield* Asker;
  const brain = yield* Here;
  const { organization } = brain.caller.brain;
  // What a person asks for, they pay for. What a brain does by itself in the background, nobody does.
  const payer = credits && price && organization !== null ? { credits, price, organization, person: person.id } : null;
  // A server that stops does not wait for a model. Ended like this, the work counts nothing and frees the brain.
  const stopping = Effect.flatMap(Stopping, Deferred.await).pipe(Effect.andThen(Effect.fail(new Conflict({ message: 'Not finished: This operation was aborted' }))));
  return yield* brain.tend({ payer }).pipe(Effect.raceFirst(stopping), Effect.catchTags({ LimitReached: unfinished, ModelFailed: unfinished, StoreFailed: unfinished, UnusableAnswer: unfinished, TakenOver: unfinished }));
});
