/**
 * One brain, as seen by someone who may open it. Everything the outside can do goes through here: the MCP
 * tools, the HTTP API, the CLI and code that embeds the engine.
 *
 * Each method does three things and no more: check the role, call the module that knows how, and note
 * who did it. Roles are checked here and nowhere else.
 */
import type { Done, Share } from '@agent-access/client/effect';
import { Database } from '@agent-kit/database/effect';
import { Cause, Effect, Exit, Schema } from 'effect';
import { Conflict, Forbidden, NotFound, readAs } from '../errors.js';
import { isId, type Id, type Kind } from '../ids.js';
import { BrainInput, Decision, EveryInput, LookInput, RANK, Role, RuleInput, SCOPE, SearchInput, Switches, TermInput, TRUST, type BatchInput, type ClaimId, type Entity, type FeedInput, type Opened, type PolicyInput, type Skill, type SkillId, type Source, type SourceId } from '../types.js';
import { deleteBrain, linkFor, share, sharesOf, switchesOf, turn, unshare, type Caller } from './access.js';
import { note } from './audit.js';
import { openBatch } from './batch.js';
import { claimsAbout, claimsBefore, claimsFrom, changes, expire, loadClaims, removeClaim } from './claims.js';
import { correctClaim, type Correction } from './correct.js';
import { InBrain, inBrain, isOfDatabase } from './db.js';
import { embedPending } from './embed.js';
import { describe, groups, mergedInto, separate } from './entities.js';
import { everything } from './every.js';
import { admit, currentOf, erase, linkedTo, screenLater } from './feed.js';
import { addGap, addRule, closeGap, listGaps, listRules, ranRule, removeRule } from './feeding.js';
import type { FileStore } from './files.js';
import { drawing, listEntities, lookup, related, toEntities, type EntityQuery } from './graph.js';
import { TRIES, original, readPending, sweep, takeFile, takeText, type Door, type FileOptions } from './intake.js';
import { label, type LabelResult } from './labeller.js';
import { labelAgain, naming, together } from './labels.js';
import { look } from './look.js';
import type { Embedder, ModelFailed, Organiser, UnusableAnswer } from './models.js';
import { now } from './now.js';
import type { Parser } from './ocr.js';
import { isUnpaid, organise, waitAfter, type OrganiseResult, type TakenOver } from './organise.js';
import { holdings, lastError } from './overview.js';
import { entityPage, exportPage, exportPath } from '../rules/pages.js';
import { allow, noteLeftOut, policyOf, screen, setPolicy } from './policy.js';
import { idIn, telling, type Acting } from './report.js';
import { decide, waiting } from './review.js';
import { LONG, search } from './search.js';
import { listSkills, seekSkills, suspendStale } from './skills.js';
import { around, attached, knownKeys, latestOf, latestSources, outlines, readSource } from './sources.js';
import { addTerm, listTerms } from './terms.js';
import { savingWhatCame } from './together.js';
import { oneLine, words } from '../rules/text.js';
import { momentOf } from '../rules/dates.js';
import { LimitReached, metered, type NotPaid, type Payer } from './usage.js';

/** What a brain works with. All of it is optional: without a model there are no facts and no labels, without a store no originals are kept, without a parser scans have no text. */
export interface Models { organiser: Organiser | null; /** A small model that says whom and what each part is about. Without one, `organiser` does it. */ labeller?: Organiser | null; embedder: Embedder | null; files?: FileStore | null; parser?: Parser | null; monthlyTokenLimit?: number | null; callsAtOnce?: number | undefined;
  /** Hears of each thing that an agent did with the brain, however it ended. For `people.record` of `@agent-access/client`. */
  record?: ((who: Acting, done: Done) => Effect.Effect<void>) | undefined }
export interface TendResult { /** Files a document parser read. */ read: number; /** Mails a filter looked at. */ screened: number; /** Why files are still waiting for the parser. */ notRead: string | null; labelled: LabelResult | null; organised: OrganiseResult | null; embedded: number; skillsProposed: number; skillsSuspended: number }
/** The id that a method was asked about: given by itself, in a list, or as one of its fields. */
const aboutWhat = (sent: unknown): string | undefined => idIn(sent) ?? (typeof sent === 'object' && sent !== null ? idIn('id' in sent ? sent.id : 'ids' in sent && Array.isArray(sent.ids) ? sent.ids[0] : undefined) : undefined);

/** Text from outside becomes an id here, or is refused. */
const idOf = <K extends Kind>(kind: K, text: string): Effect.Effect<Id<K>, NotFound> => {
  const id = text.trim();
  return isId(kind, id) ? Effect.succeed(id) : Effect.fail(new NotFound({ message: `"${oneLine(id, 60)}" is not the id of a ${kind}.` }));
};
const checked = <T, E>(schema: Schema.Codec<T, E>, input: unknown) => Effect.fromResult(readAs(schema)(input));
const isLimit = Schema.is(LimitReached);
/** Work that goes on without what was left over: the money is used up, or nobody pays. */
const isForLater = (why: unknown): boolean => isLimit(why) || isUnpaid(why);

/** What can stop a part of the upkeep. */
type Unfinished = NotFound | NotPaid | ModelFailed | UnusableAnswer | TakenOver;

export type Brain = ReturnType<typeof brainFor>;
/** The brain of `caller`, with only what their role allows. */
export function brainFor(models: Models, caller: Caller) {
  const { brain, member: me, acting } = caller;
  const { id: brainId } = brain;
  // What is in `models` can change while this brain is there, so it is read at each use.
  const labellerNow = () => models.labeller ?? models.organiser;
  const within = <A, E, R>(work: Effect.Effect<A, E, R>) => inBrain(brainId, work);

  // A link keeps only this much of an agent, which is all that a report reads.
  const tell = acting ? (done: Done) => models.record?.(acting, done) ?? Effect.void : undefined;
  /**
   * What Agent Access calls each thing that an agent does here: as the tool that does the same, if there is one.
   * Here, and not at a door, so that there is no way for an agent to act without it being told.
   */
  const as = <Sent extends unknown[], A, E, R>(action: string, run: (...sent: Sent) => Effect.Effect<A, E, R>) => (...sent: Sent): Effect.Effect<A, E, R> => telling(tell, action, () => aboutWhat(sent[0]) ?? brainId, run(...sent));

  const may = (role: Role): boolean => RANK[me.role] >= RANK[role];
  const needPerson: Effect.Effect<void, Forbidden> = me.agent ? Effect.fail(new Forbidden({ message: `An agent cannot do this. Ask an owner of "${brain.name}" to do it in the dashboard.` })) : Effect.void;
  const need = (role: Role): Effect.Effect<void, Forbidden> => {
    if (may(role)) return Effect.void;
    const refused = Effect.fail(new Forbidden({ message: `Only ${role === 'owner' ? 'an owner' : 'an editor or owner'} of "${brain.name}" can do this.${me.agent ? ' If the person you work for is one, they may have let you read only.' : ''}` }));
    return role === 'owner' ? Effect.andThen(needPerson, refused) : refused;
  };
  const doorNow = (): Door => ({ brainId, memberId: me.id, domains: brain.domains, files: models.files ?? null, parser: models.parser ?? null, fed: (id) => note(me, 'fed', [id]) });

  const review = as('review', Effect.fn('Brain.review')(function* () {
    yield* need('owner');
    return yield* within(waiting());
  }));
  const open = as('open', Effect.fn('Brain.open')(function* (idOrName: string) {
    // A passage, `s_...#3`, opens the source it is from.
    const [, id = '', passage] = /^(.*?)(?:#(\d{1,6}))?$/s.exec(idOrName.trim()) ?? [];
    const opened = (it: Opened): Opened => it;
    return yield* within(Effect.gen(function* () {
      if (isId('source', id)) return opened(yield* openSource(id, passage ? Number(passage) : null, (s) => s.fedBy === me.id || may('owner')));
      if (isId('claim', id)) return opened(yield* openClaim(id));
      if (isId('skill', id)) return opened(yield* openSkill(id, may('owner') ? ['approved', 'proposed', 'suspended'] : ['approved']));
      return opened(yield* openEntity(id));
    }));
  }));
  /** With how many there are in all. */
  const directory = as('entities', Effect.fn('Brain.directory')(function* (options: Partial<EntityQuery> = {}) {
    return yield* within(listEntities({ ...options, limit: Math.min(options.limit ?? 200, 1000) }));
  }));
  /** Facts and labels, on or off. On, they are made of everything that is already here too. Off, what was made stays. */
  const turned = as('turn', Effect.fn('Brain.turn')(function* (raw: Switches) {
    yield* need('owner');
    const to = yield* checked(Switches, raw);
    if (to.facts && !models.organiser) return yield* new Conflict({ message: 'No model is set that can make facts. Whoever runs this server can set AGENT_BRAIN_LLM.' });
    if (to.labels && !labellerNow()) return yield* new Conflict({ message: 'No model is set that can label. Whoever runs this server can set AGENT_BRAIN_LLM, or AGENT_BRAIN_LABEL.' });
    yield* turn(brainId, to);
    yield* within(note(me, 'switched'));
  }));

  return {
    caller, may,

    // Asking

    /** Whether facts are made from what is fed. */
    organises: Effect.fn('Brain.organises')(function* () { return !!models.organiser && (yield* switchesOf(brainId)).facts; }),
    overview: as('search', Effect.fn('Brain.overview')(function* () {
      const asked = may('owner') ? (yield* review()).length : 0;
      const { facts, labels } = yield* switchesOf(brainId);
      const on = { facts, labels: labels ?? false };
      const { calls, tokens, ...held } = yield* within(holdings(on));
      return { brain, me, review: asked, ...held, on, model: { organiser: models.organiser?.name ?? null, labeller: labellerNow()?.name ?? null, embedder: models.embedder?.name ?? null, calls, tokens, lastError: yield* lastError(brainId) } };
    })),

    search: as('search', Effect.fn('Brain.search')(function* (raw: SearchInput) {
      const q = yield* checked(SearchInput, raw);
      // Outside the transaction: a slow embedding server must not hold a database connection. Without it, words still find much.
      const vector = models.embedder && q.query ? yield* Effect.match(models.embedder.embed([q.query]), { onSuccess: (v) => v[0] ?? null, onFailure: () => null }) : null;
      const result = yield* within(search(q, vector, models.embedder?.name ?? null));
      if (result.weak && !SCOPE.some((k) => q[k] !== undefined) && words(q.query).length >= 2) yield* within(addGap(q.query));
      return result;
    })),

    /** Not the best few but all that fits, with how many there are and what may be missing. */
    every: as('search', Effect.fn('Brain.every')(function* (raw: EveryInput) {
      const q = yield* checked(EveryInput, raw);
      return yield* within(everything(q));
    })),

    /** The sections of the long ones among these. */
    outlines: as('search', Effect.fn('Brain.outlines')(function* (ids: string[]) { return yield* within(outlines(ids.filter((id) => isId('source', id)), LONG)); })),

    open,
    openMany: as('open', Effect.fn('Brain.openMany')(function* (input: BatchInput) { return yield* openBatch(input, open); })),

    related: as('related', Effect.fn('Brain.related')(function* (from: string, options: { to?: string | undefined; hops?: number | undefined } = {}) {
      return yield* within(Effect.gen(function* () {
        const [a, b] = [yield* named(from), options.to ? (yield* named(options.to)) : []];
        // A shared name is reported back rather than guessed at.
        const start = a.length === 1 && b.length <= 1 ? a[0] : undefined;
        return { from: yield* toEntities(a), to: yield* toEntities(b), links: start ? (yield* related(start.id, { to: b[0]?.id, hops: options.hops })) : [] };
      }));
    })),

    directory,
    entities: as('entities', Effect.fn('Brain.entities')(function* (options: Partial<EntityQuery> = {}) { return (yield* directory(options)).entities; })),
    graph: as('entities', Effect.fn('Brain.graph')(function* (options: { sources?: number | undefined; crowded?: boolean | undefined } = {}) { return yield* within(drawing(options)); })),
    sources: as('search', Effect.fn('Brain.sources')(function* (limit: number = 100) { return yield* within(latestSources(limit)); })),
    skills: as('open', Effect.fn('Brain.skills')(function* () { return yield* within(listSkills(['approved'])); })),
    terms: as('entities', Effect.fn('Brain.terms')(function* () { return yield* within(listTerms()); })),

    // Feeding

    feed: as('feed', Effect.fn('Brain.feed')(function* (input: FeedInput) {
      yield* need('editor');
      return yield* takeText(doorNow(), input);
    })),
    /** A file as it is. Its format decides who wrote it and when; `key` and `external` say what the file cannot. */
    feedFile: as('feed', Effect.fn('Brain.feedFile')(function* (name: string, bytes: Uint8Array, options: FileOptions = {}) {
      yield* need('editor');
      return yield* takeFile(doorNow(), name, bytes, options);
    })),
    /** The original, byte for byte. */
    file: as('open', Effect.fn('Brain.file')(function* (sourceId: string) {
      const id = yield* idOf('source', sourceId);
      const found = yield* within(readSource(id));
      if (!found) return yield* new NotFound({ message: `There is no source ${id}.` });
      if (!found.source.file || (found.source.waiting === 'screening' && found.source.fedBy !== me.id && !may('owner'))) return yield* new NotFound({ message: 'No original file is kept for this. What it says is in the brain.' });
      return { name: found.source.file.name, type: found.source.file.type, bytes: yield* original(models.files ?? null, brainId, id) };
    })),
    /** A link for a few minutes that needs no key: to fetch one original, or to send files. For agents, whose tools carry text only. */
    link: as('open', Effect.fn('Brain.link')(function* (errand: { fetch: string } | { feed: true }) {
      if ('feed' in errand) { yield* need('editor'); return yield* linkFor(caller, errand); }
      return yield* linkFor(caller, { fetch: yield* idOf('source', errand.fetch) });
    })),
    /** Which of these does the brain already have? Lets an agent skip fetching and sending them. */
    known: as('feeding_plan', Effect.fn('Brain.known')(function* (keys: string[]) { return yield* within(knownKeys(keys.slice(0, 500))); })),

    rules: as('feeding_plan', Effect.fn('Brain.rules')(function* () { return yield* within(listRules()); })),
    /** Instructions an agent will act on with someone's mailbox open, so a rule belongs to whoever wrote it. */
    addRule: as('add_rule', Effect.fn('Brain.addRule')(function* (raw: RuleInput) {
      yield* need('editor');
      const rule = yield* checked(RuleInput, raw);
      return yield* within(addRule(me, rule));
    })),
    removeRule: as('remove_rule', Effect.fn('Brain.removeRule')(function* (id: string) {
      yield* need('editor');
      yield* within(removeRule(id, may('owner') ? null : me.id));
    })),
    ranRule: as('feeding_plan', Effect.fn('Brain.ranRule')(function* (id: string) { yield* within(ranRule(id, me.id)); })),
    gaps: as('feeding_plan', Effect.fn('Brain.gaps')(function* () { return yield* within(listGaps()); })),
    closeGap: as('close_gap', Effect.fn('Brain.closeGap')(function* (id: string) {
      yield* need('editor');
      yield* within(closeGap(id));
    })),

    // Putting right

    /** An editor cannot overrule what an owner confirmed. */
    correct: as('correct', Effect.fn('Brain.correct')(function* (claimId: string, change: Correction, why: string = '') {
      yield* need('editor');
      const id = yield* idOf('claim', claimId);
      return yield* within(Effect.gen(function* () {
        const right = yield* correctClaim(id, change, { memberId: me.id, name: me.name, trust: may('owner') ? TRUST.confirmed : TRUST.internal, why });
        yield* note(me, right ? 'corrected' : 'struck_out', right ? [id, right] : [id]);
        return { claimId: right };
      }));
    })),
    /** An editor may take back what they fed themselves; the rest is for an owner. There is no way back, so never for an agent. `linked`: false leaves the mail it came with and the rest of the conversation. */
    erase: as('erase', Effect.fn('Brain.erase')(function* (sourceId: string, options: { linked?: boolean | undefined } = {}) {
      yield* need('editor');
      yield* needPerson;
      const id = yield* idOf('source', sourceId);
      const gone = yield* within(Effect.gen(function* () {
        const sql = yield* InBrain;
        const current = may('owner') ? null : (yield* currentOf(id));
        if (current) {
          const { brought, around } = yield* linkedTo(current);
          // Every version goes, so every version has to be theirs.
          const other = yield* sql.one<{ title: string; to_screen: boolean; this: boolean }>(
            `select s.title, s.to_screen, s.key = c.key as this from sources s join sources c on c.brain_id = $1 and c.id = $2
              where s.brain_id = $1 and s.key = any(array(select key from sources where brain_id = $1 and id = any($3::text[]))) and s.fed_by is distinct from $4 order by 3 desc, s.version desc limit 1`,
            [sql.brainId, current, [current, ...brought, ...(options.linked === false ? [] : around)], me.id]);
          if (other) return yield* new Forbidden({ message: other.this ? 'Someone else fed this, or a version of it. Ask an owner to remove it.' : `${other.to_screen ? 'Something' : `"${other.title}"`} goes with it, and someone else fed that. Remove this one alone, or ask an owner.` });
        }
        const erased = yield* erase(id, options);
        yield* note(me, 'erased', erased.sources);
        return erased;
      }));
      // If the store does not answer now, the next upkeep removes the files.
      const later = (e: { readonly message: string }) => Effect.logWarning(`${brainId}: removed files stay until the next upkeep: ${e.message}`);
      if (models.files) yield* sweep(brainId, models.files).pipe(Effect.catchTag('StoreFailed', later), Effect.catchIf(isOfDatabase, later));
      return gone;
    })),
    /** What would go with a source, for someone about to remove it. */
    linked: as('open', Effect.fn('Brain.linked')(function* (sourceId: string) {
      const id = yield* idOf('source', sourceId);
      return yield* within(Effect.gen(function* () {
        const sql = yield* InBrain;
        const { brought, around } = yield* linkedTo((yield* currentOf(id)) ?? id);
        // What waits for a filter is for whoever fed it, and for owners.
        const seen = Effect.fnUntraced(function* (ids: SourceId[]) { return yield* attached((yield* sql.all<{ id: SourceId }>('select id from sources where brain_id = $1 and id = any($2::text[]) and (not to_screen or fed_by = $3 or $4)', [sql.brainId, ids, me.id, may('owner')])).map((r) => r.id)); });
        return { brought: yield* seen(brought), around: yield* seen(around) };
      }));
    })),
    /** Take a claim out as if it had never been said. To say that it is wrong or over, use `correct`: that keeps the history. */
    removeClaim: as('remove_claim', Effect.fn('Brain.removeClaim')(function* (claimId: string) {
      yield* need('editor');
      yield* needPerson;
      const id = yield* idOf('claim', claimId);
      yield* within(Effect.gen(function* () {
        const [claim] = yield* loadClaims([id]);
        if (!claim) return yield* new NotFound({ message: `There is no claim ${id}.` });
        for (const e of claim.evidence) if (!may('owner') && (yield* readSource(e.sourceId))?.source.fedBy !== me.id) return yield* new Forbidden({ message: 'It rests on something that someone else fed. Correct it, or ask an owner to remove it.' });
        yield* removeClaim(id);
        yield* note(me, 'erased', [id]);
      }));
    })),

    // Looking after what comes in

    /** Everything in the brain, page by page, to look through and remove. What was left out is for owners, and for whoever fed it. */
    look: as('search', Effect.fn('Brain.look')(function* (raw: LookInput = {}) {
      const q = yield* checked(LookInput, raw);
      return yield* within(look(q, { id: me.id, owner: may('owner') }));
    })),
    /** The rules and prompts of the brain, and those of the one who asks. */
    policies: as('policies', Effect.fn('Brain.policies')(function* () { return yield* within(Effect.all({ brain: policyOf(null), mine: policyOf(me.id) }, { concurrency: 1 })); })),
    /** Not for an agent: a mail could talk it into letting in everything. */
    setPolicy: as('set_policy', Effect.fn('Brain.setPolicy')(function* (whose: 'brain' | 'mine', policy: PolicyInput) {
      yield* need(whose === 'brain' ? 'owner' : 'editor');
      yield* needPerson;
      yield* within(Effect.andThen(setPolicy(whose === 'brain' ? null : me.id, policy), note(me, 'ruled')));
    })),
    /** Take something after all that a filter left out, the next time it is fed. */
    allow: as('allow', Effect.fn('Brain.allow')(function* (key: string) {
      yield* need('editor');
      yield* needPerson;
      yield* within(allow(key, may('owner') ? null : me.id));
    })),

    // Deciding

    /** Everything waiting for an owner: possible duplicates, conflicts, new kinds of thing, skills. */
    review,
    decide: as('decide', Effect.fn('Brain.decide')(function* (raw: Decision) {
      yield* need('owner');
      const { id, approve, note: why } = yield* checked(Decision, raw);
      yield* within(Effect.andThen(decide(id, { approve, by: me.id, note: why }), note(me, approve ? 'approved' : 'rejected', [id])));
    })),
    separate: as('separate', Effect.fn('Brain.separate')(function* (entityId: string) {
      yield* need('owner');
      const id = yield* idOf('entity', entityId);
      yield* within(Effect.flatMap(separate(id, me.id), (apart) => note(me, 'separated', [id, apart])));
    })),
    merged: as('open', Effect.fn('Brain.merged')(function* (entityId: string) { return yield* within(mergedInto(yield* idOf('entity', entityId))); })),

    /** Whoever defines a kind of thing wants it found, so labels go on, unless an owner switched them off. Facts sort by kinds too, but not by topics. */
    addTerm: as('add_term', Effect.fn('Brain.addTerm')(function* (raw: TermInput) {
      yield* need('owner');
      const term = yield* checked(TermInput, raw);
      yield* within(addTerm(term));
      const { facts, labels } = yield* switchesOf(brainId);
      if (labels === null && labellerNow() && (term.of === 'topic' || (term.of === 'entity' && !facts))) yield* turned({ labels: true });
    })),
    turn: turned,
    /** After types or topics have changed: put the labels on again, with the next upkeep. The old ones hold until then. */
    relabel: as('relabel', Effect.fn('Brain.relabel')(function* () {
      yield* need('owner');
      if (!(yield* switchesOf(brainId)).labels) return yield* new Conflict({ message: 'Labels are switched off in this brain. Switch them on first.' });
      return yield* within(labelAgain());
    })),
    update: as('update', Effect.fn('Brain.update')(function* (change: { name?: string | undefined; purpose?: string | undefined; domains?: string[] | undefined }) {
      yield* need('owner');
      const next = yield* checked(BrainInput, { name: change.name ?? brain.name, purpose: change.purpose ?? brain.purpose, domains: change.domains ?? brain.domains });
      const db = yield* Database;
      yield* db.run('update brains set name = $2, purpose = $3, domains = $4 where id = $1', [brainId, next.name, next.purpose, next.domains]);
    })),

    /** With everything in it, for everyone, and for good. */
    delete: as('delete', Effect.fn('Brain.delete')(function* () {
      yield* need('owner');
      const { files } = models;
      // The files first: if the store does not answer, the brain is still there to try again. And what came in meanwhile.
      if (files) yield* files.removeAll(brainId);
      yield* deleteBrain(brainId);
      if (files) yield* files.removeAll(brainId).pipe(Effect.catchTag('StoreFailed', (e) => Effect.logWarning(`${brainId}: files that came in while it was deleted may be left: ${e.message}`)));
    })),

    // Sharing

    /** Who may open it, for `answerSharing`, which checks everything about whom it is shared with. */
    sharing: Effect.fn('Brain.sharing')(function* () {
      const { name, organization } = brain;
      if (organization === null) return yield* new Forbidden({ message: 'This brain belongs to you alone. Make one in an organisation to share it.' });
      return {
        name, organization, publicly: false, warning: 'They can read everything in this brain, and whatever is fed to it later.',
        roles: may('owner') ? [...Role.literals] : [],
        list: sharesOf(brainId),
        put: (to: Share) => share(brainId, to),
        remove: (principal: Share['principal']) => unshare(brainId, principal),
      };
    }),

    // Learning

    /** One round of upkeep: end what has ended, read files, apply filters, understand what is new, label it, embed it, and unless told not to, look for skills. Cheap when nothing changed. Interrupting it ends the waiting for models at once and frees the brain. What came back before is saved, and the rest keeps waiting. */
    tend: as('tend', (options: { skills?: boolean | undefined; payer?: Payer | null | undefined } = {}) => savingWhatCame(Effect.gen(function* () {
      yield* need('editor');
      const suspended = yield* within(Effect.andThen(expire(), suspendStale()));
      const paid = (m: Organiser | null) => (m ? metered(brainId, m, models.monthlyTokenLimit ?? null, options.payer) : Effect.succeed(null));
      const on = yield* switchesOf(brainId);
      // What the filter, the labels or the embeddings could not do is told at the end, and the rest goes on.
      const failures: Cause.Cause<Unfinished>[] = [];
      const goingOn = <A, E extends Unfinished, R, B>(work: Effect.Effect<A, E, R>, instead: B) => Effect.flatMap(Effect.exit(work), (exit) => {
        if (Exit.isSuccess(exit)) return Effect.succeed<A | B>(exit.value);
        if (Cause.hasInterrupts(exit.cause)) return Effect.failCause(exit.cause);
        failures.push(exit.cause);
        return Effect.succeed<A | B>(instead);
      });
      // What a filter in someone's own words lets in needs a model, whichever there is and whatever is switched on.
      const reader = yield* paid(models.organiser ?? labellerNow());
      const screened = reader ? yield* goingOn(screenAll(brainId, reader), 0) : 0;
      const { files, parser } = models;
      if (files) yield* sweep(brainId, files);
      // A parser that is down keeps its files waiting, and nothing else.
      const { read, notRead } = files && parser ? (yield* readPending(brainId, files, parser, parserLastRead())) : { read: 0, notRead: null };
      const model = on.facts ? yield* paid(models.organiser) : null;
      const organised = model && (yield* organise(brainId, model, models.callsAtOnce));
      // Before the embeddings, which take the labels in.
      const byLabeller = on.labels ? yield* paid(labellerNow()) : null;
      const labelled = byLabeller && (yield* goingOn(labelAll(brainId, byLabeller), null));
      const embedded = models.embedder ? (yield* goingOn(embedPending(brainId, models.embedder), 0)) : 0;
      // Not organised here means another worker has this brain: it will look for skills when it is done.
      const skillsProposed = model && organised && options.skills !== false
        ? (yield* seekSkills(brainId, model, me).pipe(Effect.catchIf(isForLater, () => Effect.succeed(0)))) : 0;
      const db = yield* Database;
      const [failed] = failures;
      yield* db.run(`update brains set tended_at = now()${failed ? '' : ', failures = 0, retry_at = null, last_error = $2'} where id = $1`, failed ? [brainId] : [brainId,
        organised?.unusable ? `The model gave no usable answer for ${organised.unusable} of the documents. They can be searched, and what was known from an earlier version still stands.` : null]);
      if (failed) {
        const why = Cause.squash(failed);
        if (!isForLater(why)) yield* waitAfter(brainId, why instanceof Error ? why.message : String(why));
        return yield* Effect.failCause(failed);
      }
      const result: TendResult = { read, screened, notRead, organised, labelled, embedded, skillsProposed, skillsSuspended: suspended.length };
      return result;
    })).pipe(Effect.withSpan('Brain.tend'))),

    /** Every page as a file, for a repository, a wiki or another brain. */
    export: as('export', Effect.fn('Brain.export')(function* () {
      const today = yield* now;
      const files: { path: string; text: string }[] = [];
      const all: Entity[] = [];
      for (let more = true; more;) {
        const { total, entities } = yield* directory({ limit: 1000, offset: all.length });
        all.push(...entities);
        more = entities.length > 0 && all.length < total;
      }
      for (const e of all) files.push({ path: exportPath(e), text: exportPage(e, yield* within(claimsAbout(e.id)), today) });
      return files;
    })),
  };
}

const labelAll = label;
/** Apply the instructions of whoever fed them to the mails that wait for that. */
const screenAll = <E>(brainId: string, model: Organiser<E>) => screen(brainId, model, {
  admit: (id) => inBrain(brainId, admit(id)), later: (id) => inBrain(brainId, screenLater(id)),
  reject: (id, why) => inBrain(brainId, Effect.gen(function* () {
    const found = yield* readSource(id);
    if (!found) return;
    const { source: s } = found;
    yield* erase(id, { linked: false, forget: true });
    yield* noteLeftOut({ key: s.key, title: s.title, author: s.author, at: s.at === null ? null : momentOf(s.at), member: s.fedBy, reason: why });
  })),
});

/** One parser serves all brains: a file of any of them shows that it works. */
const parserLastRead = Effect.fn('brain.parserLastRead')(function* () {
  const db = yield* Database;
  return (yield* db.one<{ at: string | null }>('select max(tried_at)::text as at from sources where not to_read and read_tries < $1', [TRIES]))?.at ?? null;
});

// Opening one thing, by what kind of thing it is

const openSource = Effect.fn('brain.openSource')(function* (id: SourceId, passage: number | null, maySee: (s: Source) => boolean) {
  const found = yield* readSource(id);
  // Until a filter let it in it is nobody's but its feeder's.
  if (!found || (found.source.waiting === 'screening' && !maySee(found.source))) return yield* new NotFound({ message: `There is no source ${id}.` });
  const now = yield* changes([id]);
  const say = (disputed: boolean) => now.filter((c) => c.disputed === disputed).map((c) => ({ quote: c.quote, now: c.now }));
  return { kind: 'source' as const, ...found, claims: yield* claimsFrom(id), changed: say(false), disputed: say(true), passage, ...(yield* around(id)) };
});
const openClaim = Effect.fn('brain.openClaim')(function* (id: ClaimId) {
  const [claim] = yield* loadClaims([id]);
  if (!claim) return yield* new NotFound({ message: `There is no claim ${id}.` });
  return { kind: 'claim' as const, claim, history: yield* claimsBefore(id) };
});
const openSkill = Effect.fn('brain.openSkill')(function* (id: SkillId, visible: Skill['status'][]) {
  const skill = (yield* listSkills(visible)).find((s) => s.id === id);
  if (!skill) return yield* new NotFound({ message: `There is no approved skill ${id}.` });
  return { kind: 'skill' as const, skill };
});
const openEntity = Effect.fn('brain.openEntity')(function* (idOrName: string) {
  const entities = yield* toEntities(yield* named(idOrName));
  const [entity, ...others] = entities;
  if (!entity || others.length) return { kind: 'several' as const, entities };
  const claims = yield* claimsAbout(entity.id);
  const members = (yield* groups()).members(entity.id);
  const near = yield* together(members, 15);
  const names = new Map((yield* describe(near.map((n) => n.id))).map((e) => [e.id, e]));
  return {
    kind: 'entity' as const, entity, claims, page: entityPage(entity, claims), named: yield* latestOf(yield* naming(members, entity.name), 15),
    together: near.flatMap((n) => { const e = names.get(n.id); return e ? [{ id: e.id, type: e.type, name: e.name, sources: n.sources }] : []; }),
  };
});
const named = Effect.fn('brain.named')(function* (idOrName: string) {
  const found = yield* lookup(idOrName);
  if (!found.length) return yield* new NotFound({ message: `Nothing here is called "${oneLine(idOrName, 100)}". Try search.` });
  return found;
});
