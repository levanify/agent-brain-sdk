/**
 * One brain, as seen by someone who may open it. Everything the outside can do goes through here: the MCP
 * tools, the HTTP API, the CLI and code that embeds the engine.
 *
 * Each method does three things and no more: check the role, call the module that knows how, and note
 * who did it. Roles are checked here and nowhere else.
 */
import { openBatch } from './batch.js';
import { type BatchInput, type Batch, BrainError, BrainInput, Decision, EveryInput, LookInput, RANK, Role, RuleInput, SCOPE, SearchInput, Switches, TermInput, TRUST, type Attached, type Claim, type ClaimId, type Entity, type EntityId, type EntityRef, type Everything, type FeedInput, type FeedResult, type FileResult, type Gap, type Id, type Look, type Outline, type Policy, type PolicyInput, type ReviewItem, type Rule, type SearchResult, type Skill, type SkillId, type Source, type SourceId, type Term } from '../types.js';
import { AccessError, type AgentIdentity, type Done, type Principal, type Share } from '@agent-access/client';
import { isId, type Kind } from '../ids.js';
import { deleteBrain, linkFor, share, sharesOf, switchesOf, turn, unshare, type Caller, type Member } from './access.js';
import { note } from './audit.js';
import type { DocParser } from '@agent-doc-parser/client';
import { claimsAbout, claimsBefore, claimsFrom, changes, expire, loadClaims, removeClaim } from './claims.js';
import { correctClaim, type Correction } from './correct.js';
import type { BrainSql, Db } from './db.js';
import { embedPending } from './embed.js';
import { describe, groups, mergedInto, separate } from './entities.js';
import { everything } from './every.js';
import { admit, currentOf, erase, linkedTo, screenLater, type Erased } from './feed.js';
import { addGap, addRule, closeGap, listGaps, listRules, ranRule, removeRule } from './feeding.js';
import { drawing, listEntities, lookup, related, toEntities, type Drawing, type EntityQuery, type Link } from './graph.js';
import { LabelWorker, type LabelResult } from './labeller.js';
import { labelAgain, naming, together } from './labels.js';
import type { Embedder, Organiser } from './models.js';
import type { FileStore } from './files.js';
import { TRIES, original, readPending, sweep, takeFile, takeText, type Door, type FileOptions } from './intake.js';
import { look } from './look.js';
import { OrganiseWorker, waitAfter, type OrganiseResult } from './organise.js';
import { holdings, lastError, type Overview } from './overview.js';
import { entityPage, exportPage, exportPath } from './pages.js';
import { allow, noteLeftOut, policyOf, screen, setPolicy } from './policy.js';
import { idIn, telling } from './report.js';
import { decide, waiting } from './review.js';
import { LONG, search } from './search.js';
import { listSkills, seekSkills, suspendStale } from './skills.js';
import { around, attached, knownKeys, latestOf, latestSources, outlines, readSource } from './sources.js';
import { addTerm, listTerms } from './terms.js';
import { oneLine, words } from './text.js';
import { LimitReached, metered, type Payer } from './usage.js';

/** What a brain works with. All of it is optional: without a model there are no facts and no labels, without a store no originals are kept, without a parser scans have no text. */
export interface Models { organiser: Organiser | null; /** A small model that says whom and what each part is about. Without one, `organiser` does it. */ labeller?: Organiser | null; embedder: Embedder | null; files?: FileStore | null; parser?: DocParser | null; monthlyTokenLimit?: number | null; callsAtOnce?: number | undefined;
  /** Hears of each thing that an agent did with the brain, however it ended. For `people.record` of `@agent-access/client`. */
  record?: ((who: AgentIdentity, done: Done) => void) | undefined }
export interface TendResult { /** Files a document parser read. */ read: number; /** Mails a filter looked at. */ screened: number; /** Why files are still waiting for the parser. */ notRead: string | null; labelled: LabelResult | null; organised: OrganiseResult | null; embedded: number; skillsProposed: number; skillsSuspended: number }
export type Opened =
  | { kind: 'source'; source: Source; text: string; claims: Claim[]; changed: { quote: string; now: string }[]; disputed: { quote: string; now: string }[];
    /** The passage asked for, with `s_...#3`. */
    passage: number | null;
    /** What came with it, what it came with, and the rest of its conversation. */
    inside: Attached[]; cameWith: Attached[]; conversation: Attached[] }
  | { kind: 'entity'; entity: Entity; page: string; claims: Claim[];
    /** The latest originals that name it, by their labels. */
    named: Attached[];
    /** What is named most often in the same part of a text. */
    together: (EntityRef & { sources: number })[] }
  | { kind: 'claim'; claim: Claim; history: Claim[] }
  | { kind: 'skill'; skill: Skill }
  | { kind: 'several'; entities: Entity[] };

/** The id that a method was asked about: given by itself, in a list, or as one of its fields. */
const aboutWhat = (sent: unknown): string | undefined => idIn(sent) ?? (typeof sent === 'object' && sent !== null ? idIn('id' in sent ? sent.id : 'ids' in sent && Array.isArray(sent.ids) ? sent.ids[0] : undefined) : undefined);

/** Text from outside becomes an id here, or is refused. */
function idOf<K extends Kind>(kind: K, text: string): Id<K> {
  const id = text.trim();
  if (!isId(kind, id)) throw new BrainError('not_found', `"${oneLine(id, 60)}" is not the id of a ${kind}.`);
  return id;
}

/** What Agent Access calls each thing that an agent does here: as the tool that does the same, if there is one. A new method needs a name too, or this does not compile. */
const ACTIONS: Record<Exclude<keyof Brain, 'caller' | 'may' | 'organises' | 'sharing'>, string> = {
  overview: 'search', search: 'search', every: 'search', outlines: 'search', sources: 'search', look: 'search',
  open: 'open', openMany: 'open', file: 'open', link: 'open', linked: 'open', merged: 'open', skills: 'open',
  related: 'related', entities: 'entities', directory: 'entities', graph: 'entities', terms: 'entities',
  feed: 'feed', feedFile: 'feed', correct: 'correct', known: 'feeding_plan', rules: 'feeding_plan', ranRule: 'feeding_plan', gaps: 'feeding_plan',
  addRule: 'add_rule', removeRule: 'remove_rule', closeGap: 'close_gap', erase: 'erase', removeClaim: 'remove_claim', policies: 'policies', setPolicy: 'set_policy', allow: 'allow',
  review: 'review', decide: 'decide', separate: 'separate', addTerm: 'add_term', turn: 'turn', relabel: 'relabel', update: 'update', delete: 'delete', tend: 'tend', export: 'export',
};

export class Brain {
  constructor(private readonly db: Db, private readonly models: Models, readonly caller: Caller) {
    const { acting, brain } = caller;
    const { record } = models;
    // A link keeps only this much of an agent, which is all that a report reads.
    const who = acting as AgentIdentity | undefined;
    // Here, and not at a door, so that there is no way for an agent to act without it being told.
    if (who && record) return new Proxy(this, { get(inner, name) {
      const found: unknown = Reflect.get(inner, name, inner);
      if (typeof found !== 'function' || typeof name !== 'string' || !Object.hasOwn(ACTIONS, name)) return found;
      return (...sent: unknown[]) => telling((done) => record(who, done), ACTIONS[name as keyof typeof ACTIONS], () => aboutWhat(sent[0]) ?? brain.id, async () => found.apply(inner, sent) as unknown);
    } });
  }

  private get id(): string { return this.caller.brain.id; }
  private get me(): Member { return this.caller.member; }
  private get labeller(): Organiser | null { return this.models.labeller ?? this.models.organiser; }
  private in<T>(run: (sql: BrainSql) => Promise<T>): Promise<T> { return this.db.inBrain(this.id, run); }

  may(role: Role): boolean { return RANK[this.me.role] >= RANK[role]; }
  private need(role: Role): void {
    if (this.may(role)) return;
    if (role === 'owner') this.needPerson();
    throw new BrainError('forbidden', `Only ${role === 'owner' ? 'an owner' : 'an editor or owner'} of "${this.caller.brain.name}" can do this.${this.me.agent ? ' If the person you work for is one, they may have let you read only.' : ''}`);
  }
  private needPerson(): void {
    if (this.me.agent) throw new BrainError('forbidden', `An agent cannot do this. Ask an owner of "${this.caller.brain.name}" to do it in the dashboard.`);
  }

  // Asking

  /** Whether facts are made from what is fed. */
  async organises(): Promise<boolean> { return !!this.models.organiser && (await switchesOf(this.db.admin, this.id)).facts; }
  async overview(): Promise<Overview> {
    const review = this.may('owner') ? (await this.review()).length : 0;
    const { facts, labels } = await switchesOf(this.db.admin, this.id);
    const on = { facts, labels: labels ?? false };
    const { calls, tokens, ...held } = await this.in((sql) => holdings(sql, on));
    return { brain: this.caller.brain, me: this.me, review, ...held, on, model: { organiser: this.models.organiser?.name ?? null, labeller: this.labeller?.name ?? null, embedder: this.models.embedder?.name ?? null, calls, tokens, lastError: await lastError(this.db.admin, this.id) } };
  }

  async search(raw: SearchInput): Promise<SearchResult> {
    const q = SearchInput.parse(raw);
    // Outside the transaction: a slow embedding server must not hold a database connection.
    const vector = this.models.embedder && q.query ? await this.models.embedder.embed([q.query]).then((v) => v[0] ?? null, () => null) : null;
    const result = await this.in((sql) => search(sql, q, vector, this.models.embedder?.name ?? null));
    if (result.weak && !SCOPE.some((k) => q[k] !== undefined) && words(q.query).length >= 2) await this.in((sql) => addGap(sql, q.query));
    return result;
  }

  /** Not the best few but all that fits, with how many there are and what may be missing. */
  async every(raw: EveryInput): Promise<Everything> {
    const q = EveryInput.parse(raw);
    return this.in((sql) => everything(sql, q));
  }

  /** The sections of the long ones among these. */
  outlines(ids: string[]): Promise<Outline[]> { return this.in((sql) => outlines(sql, ids.filter((id) => isId('source', id)), LONG)); }

  open(idOrName: string): Promise<Opened> {
    // A passage, `s_...#3`, opens the source it is from.
    const [, id = '', passage] = /^(.*?)(?:#(\d{1,6}))?$/s.exec(idOrName.trim()) ?? [];
    return this.in((sql) => {
      if (isId('source', id)) return openSource(sql, id, passage ? Number(passage) : null, (s) => s.fedBy === this.me.id || this.may('owner'));
      if (isId('claim', id)) return openClaim(sql, id);
      if (isId('skill', id)) return openSkill(sql, id, this.may('owner') ? ['approved', 'proposed', 'suspended'] : ['approved']);
      return openEntity(sql, id);
    });
  }

  openMany(input: BatchInput): Promise<Batch> { return openBatch(input, id => this.open(id)); }

  related(from: string, options: { to?: string | undefined; hops?: number | undefined } = {}): Promise<{ from: Entity[]; to: Entity[]; links: Link[] }> {
    return this.in(async (sql) => {
      const [a, b] = [await named(sql, from), options.to ? await named(sql, options.to) : []];
      // A shared name is reported back rather than guessed at.
      const start = a.length === 1 && b.length <= 1 ? a[0] : undefined;
      return { from: await toEntities(sql, a), to: await toEntities(sql, b), links: start ? await related(sql, start.id, { to: b[0]?.id, hops: options.hops }) : [] };
    });
  }

  async entities(options: Partial<EntityQuery> = {}): Promise<Entity[]> { return (await this.directory(options)).entities; }
  /** The same, with how many there are in all. */
  directory(options: Partial<EntityQuery> = {}): Promise<{ total: number; entities: Entity[] }> { return this.in((sql) => listEntities(sql, { ...options, limit: Math.min(options.limit ?? 200, 1000) })); }
  graph(options: { sources?: number | undefined; crowded?: boolean | undefined } = {}): Promise<Drawing> { return this.in((sql) => drawing(sql, options)); }
  sources(limit = 100): Promise<Source[]> { return this.in((sql) => latestSources(sql, limit)); }
  skills(): Promise<Skill[]> { return this.in((sql) => listSkills(sql, ['approved'])); }
  terms(): Promise<Term[]> { return this.in(listTerms); }

  // Feeding

  async feed(input: FeedInput): Promise<FeedResult> {
    this.need('editor');
    return takeText(this.door, input);
  }
  /** A file as it is. Its format decides who wrote it and when; `key` and `external` say what the file cannot. */
  async feedFile(name: string, bytes: Uint8Array, options: FileOptions = {}): Promise<FileResult> {
    this.need('editor');
    return takeFile(this.door, name, bytes, options);
  }
  private get door(): Door {
    return { db: this.db, brainId: this.id, memberId: this.me.id, domains: this.caller.brain.domains, files: this.models.files ?? null, parser: this.models.parser ?? null, fed: (sql, id) => note(sql, this.me, 'fed', [id]) };
  }
  /** The original, byte for byte. */
  async file(sourceId: string): Promise<{ name: string; type: string; bytes: Uint8Array }> {
    const id = idOf('source', sourceId);
    const found = await this.in((sql) => readSource(sql, id));
    if (!found) throw new BrainError('not_found', `There is no source ${id}.`);
    if (!found.source.file || (found.source.waiting === 'screening' && found.source.fedBy !== this.me.id && !this.may('owner'))) throw new BrainError('not_found', 'No original file is kept for this. What it says is in the brain.');
    return { name: found.source.file.name, type: found.source.file.type, bytes: await original(this.models.files ?? null, this.id, id) };
  }
  /** A link for a few minutes that needs no key: to fetch one original, or to send files. For agents, whose tools carry text only. */
  async link(errand: { fetch: string } | { feed: true }): Promise<string> {
    if ('feed' in errand) { this.need('editor'); return linkFor(this.db, this.caller, errand); }
    return linkFor(this.db, this.caller, { fetch: idOf('source', errand.fetch) });
  }
  /** Which of these does the brain already have? Lets an agent skip fetching and sending them. */
  known(keys: string[]): Promise<string[]> { return this.in((sql) => knownKeys(sql, keys.slice(0, 500))); }

  rules(): Promise<Rule[]> { return this.in(listRules); }
  /** Instructions an agent will act on with someone's mailbox open, so a rule belongs to whoever wrote it. */
  async addRule(raw: RuleInput): Promise<string> {
    this.need('editor');
    const rule = RuleInput.parse(raw);
    return this.in((sql) => addRule(sql, this.me, rule));
  }
  async removeRule(id: string): Promise<void> {
    this.need('editor');
    await this.in((sql) => removeRule(sql, id, this.may('owner') ? null : this.me.id));
  }
  ranRule(id: string): Promise<void> { return this.in((sql) => ranRule(sql, id, this.me.id)); }
  gaps(): Promise<Gap[]> { return this.in(listGaps); }
  async closeGap(id: string): Promise<void> {
    this.need('editor');
    await this.in((sql) => closeGap(sql, id));
  }

  // Putting right

  /** An editor cannot overrule what an owner confirmed. */
  async correct(claimId: string, change: Correction, why = ''): Promise<{ claimId: ClaimId | null }> {
    this.need('editor');
    const id = idOf('claim', claimId);
    return this.in(async (sql) => {
      const right = await correctClaim(sql, id, change, { memberId: this.me.id, name: this.me.name, trust: this.may('owner') ? TRUST.confirmed : TRUST.internal, why });
      await note(sql, this.me, right ? 'corrected' : 'struck_out', right ? [id, right] : [id]);
      return { claimId: right };
    });
  }
  /** An editor may take back what they fed themselves; the rest is for an owner. There is no way back, so never for an agent. */
  async erase(sourceId: string, options: { /** False leaves the mail it came with and the rest of the conversation. */ linked?: boolean | undefined } = {}): Promise<Erased> {
    this.need('editor');
    this.needPerson();
    const id = idOf('source', sourceId);
    const gone = await this.in(async (sql) => {
      const current = this.may('owner') ? null : await currentOf(sql, id);
      if (current) {
        const { brought, around } = await linkedTo(sql, current);
        // Every version goes, so every version has to be theirs.
        const other = (await sql.query<{ title: string; to_screen: boolean; this: boolean }>(
          `select s.title, s.to_screen, s.key = c.key as this from sources s join sources c on c.brain_id = $1 and c.id = $2
            where s.brain_id = $1 and s.key = any(array(select key from sources where brain_id = $1 and id = any($3::text[]))) and s.fed_by is distinct from $4 order by 3 desc, s.version desc limit 1`,
          [sql.brainId, current, [current, ...brought, ...(options.linked === false ? [] : around)], this.me.id])).rows[0];
        if (other) throw new BrainError('forbidden', other.this ? 'Someone else fed this, or a version of it. Ask an owner to remove it.' : `${other.to_screen ? 'Something' : `"${other.title}"`} goes with it, and someone else fed that. Remove this one alone, or ask an owner.`);
      }
      const erased = await erase(sql, id, options);
      await note(sql, this.me, 'erased', erased.sources);
      return erased;
    });
    // If the store does not answer now, the next upkeep removes the files.
    if (this.models.files) await sweep(this.db, this.id, this.models.files).catch(() => {});
    return gone;
  }
  /** What would go with a source, for someone about to remove it. */
  async linked(sourceId: string): Promise<{ brought: Attached[]; around: Attached[] }> {
    const id = idOf('source', sourceId);
    return this.in(async (sql) => {
      const { brought, around } = await linkedTo(sql, await currentOf(sql, id) ?? id);
      // What waits for a filter is for whoever fed it, and for owners.
      const seen = async (ids: SourceId[]) => attached(sql, (await sql.query<{ id: SourceId }>('select id from sources where brain_id = $1 and id = any($2::text[]) and (not to_screen or fed_by = $3 or $4)', [sql.brainId, ids, this.me.id, this.may('owner')])).rows.map((r) => r.id));
      return { brought: await seen(brought), around: await seen(around) };
    });
  }
  /** Take a claim out as if it had never been said. To say that it is wrong or over, use `correct`: that keeps the history. */
  async removeClaim(claimId: string): Promise<void> {
    this.need('editor');
    this.needPerson();
    const id = idOf('claim', claimId);
    await this.in(async (sql) => {
      const [claim] = await loadClaims(sql, [id]);
      if (!claim) throw new BrainError('not_found', `There is no claim ${id}.`);
      for (const e of claim.evidence) if (!this.may('owner') && (await readSource(sql, e.sourceId))?.source.fedBy !== this.me.id) throw new BrainError('forbidden', 'It rests on something that someone else fed. Correct it, or ask an owner to remove it.');
      await removeClaim(sql, id);
      await note(sql, this.me, 'erased', [id]);
    });
  }

  // Looking after what comes in

  /** Everything in the brain, page by page, to look through and remove. What was left out is for owners, and for whoever fed it. */
  async look(raw: LookInput = {}): Promise<Look> {
    const q = LookInput.parse(raw);
    return this.in((sql) => look(sql, q, { id: this.me.id, owner: this.may('owner') }));
  }
  /** The rules and prompts of the brain, and those of the one who asks. */
  policies(): Promise<{ brain: Policy; mine: Policy }> { return this.in(async (sql) => ({ brain: await policyOf(sql, null), mine: await policyOf(sql, this.me.id) })); }
  /** Not for an agent: a mail could talk it into letting in everything. */
  async setPolicy(whose: 'brain' | 'mine', policy: PolicyInput): Promise<void> {
    this.need(whose === 'brain' ? 'owner' : 'editor');
    this.needPerson();
    await this.in(async (sql) => { await setPolicy(sql, whose === 'brain' ? null : this.me.id, policy); await note(sql, this.me, 'ruled'); });
  }
  /** Take something after all that a filter left out, the next time it is fed. */
  async allow(key: string): Promise<void> {
    this.need('editor');
    this.needPerson();
    await this.in((sql) => allow(sql, key, this.may('owner') ? null : this.me.id));
  }

  // Deciding

  /** Everything waiting for an owner: possible duplicates, conflicts, new kinds of thing, skills. */
  async review(): Promise<ReviewItem[]> {
    this.need('owner');
    return this.in(waiting);
  }
  async decide(raw: Decision): Promise<void> {
    this.need('owner');
    const { id, approve, note: why } = Decision.parse(raw);
    await this.in(async (sql) => {
      await decide(sql, id, { approve, by: this.me.id, note: why });
      await note(sql, this.me, approve ? 'approved' : 'rejected', [id]);
    });
  }
  async separate(entityId: string): Promise<void> {
    this.need('owner');
    const id = idOf('entity', entityId);
    await this.in(async (sql) => note(sql, this.me, 'separated', [id, await separate(sql, id, this.me.id)]));
  }
  merged(entityId: string): Promise<{ id: EntityId; name: string }[]> { return this.in((sql) => mergedInto(sql, idOf('entity', entityId))); }

  /** Whoever defines a kind of thing wants it found, so labels go on, unless an owner switched them off. Facts sort by kinds too, but not by topics. */
  async addTerm(raw: TermInput): Promise<void> {
    this.need('owner');
    const term = TermInput.parse(raw);
    await this.in((sql) => addTerm(sql, term));
    const { facts, labels } = await switchesOf(this.db.admin, this.id);
    if (labels === null && this.labeller && (term.of === 'topic' || (term.of === 'entity' && !facts))) await this.turn({ labels: true });
  }
  /** Facts and labels, on or off. On, they are made of everything that is already here too. Off, what was made stays. */
  async turn(raw: Switches): Promise<void> {
    this.need('owner');
    const to = Switches.parse(raw);
    if (to.facts && !this.models.organiser) throw new BrainError('conflict', 'No model is set that can make facts. Whoever runs this server can set AGENT_BRAIN_LLM.');
    if (to.labels && !this.labeller) throw new BrainError('conflict', 'No model is set that can label. Whoever runs this server can set AGENT_BRAIN_LLM, or AGENT_BRAIN_LABEL.');
    await turn(this.db.admin, this.id, to);
    await this.in((sql) => note(sql, this.me, 'switched'));
  }
  /** After types or topics have changed: put the labels on again, with the next upkeep. The old ones hold until then. */
  async relabel(): Promise<number> {
    this.need('owner');
    if (!(await switchesOf(this.db.admin, this.id)).labels) throw new BrainError('conflict', 'Labels are switched off in this brain. Switch them on first.');
    return this.in(labelAgain);
  }
  async update(change: { name?: string | undefined; purpose?: string | undefined; domains?: string[] | undefined }): Promise<void> {
    this.need('owner');
    const b = this.caller.brain;
    const next = BrainInput.parse({ name: change.name ?? b.name, purpose: change.purpose ?? b.purpose, domains: change.domains ?? b.domains });
    await this.db.admin.query('update brains set name = $2, purpose = $3, domains = $4 where id = $1', [this.id, next.name, next.purpose, next.domains]);
  }

  /** With everything in it, for everyone, and for good. */
  async delete(): Promise<void> {
    this.need('owner');
    // The files first: if the store does not answer, the brain is still there to try again. And what came in meanwhile.
    await this.models.files?.removeAll(this.id);
    await deleteBrain(this.db, this.id);
    await this.models.files?.removeAll(this.id).catch(() => {});
  }

  // Sharing

  /** Who may open it, for `answerSharing`, which checks everything about whom it is shared with. */
  sharing() {
    const { name, organization } = this.caller.brain;
    if (organization === null) throw new BrainError('forbidden', 'This brain belongs to you alone. Make one in an organisation to share it.');
    return {
      name, organization, publicly: false, warning: 'They can read everything in this brain, and whatever is fed to it later.',
      roles: this.may('owner') ? Role.options : [],
      list: () => sharesOf(this.db.admin, this.id),
      put: (to: Share) => share(this.db, this.id, to),
      remove: (principal: Principal) => unshare(this.db, this.id, principal),
    };
  }

  // Learning

  /** One round of upkeep: end what has ended, read files, apply filters, understand what is new, label it, embed it, and unless told not to, look for skills. Cheap when nothing changed. */
  async tend(options: { skills?: boolean; payer?: Payer | null; /** Stops it at once, and frees the brain. What was not saved keeps waiting. */ signal?: AbortSignal | undefined } = {}): Promise<TendResult> {
    this.need('editor');
    const suspended = await this.in(async (sql) => { await expire(sql); return suspendStale(sql); });
    const paid = (m: Organiser | null | undefined) => (m ? metered(this.db, this.id, m, this.models.monthlyTokenLimit ?? null, options.payer, options.signal) : null);
    const on = await switchesOf(this.db.admin, this.id);
    const [model, labeller] = [on.facts ? paid(this.models.organiser) : null, on.labels ? paid(this.labeller) : null];
    const { files, parser } = this.models;
    const { signal } = options;
    let screened = 0;
    // What the filter, the labels or the embeddings could not do is told at the end, and the rest goes on.
    let failed: unknown;
    // What a filter in someone's own words lets in needs a model, whichever there is and whatever is switched on.
    const reader = paid(this.models.organiser ?? this.labeller);
    if (reader) screened = await screen(this.db, this.id, reader, { admit: (id) => this.in((sql) => admit(sql, id)), later: (id) => this.in(async (sql) => { await screenLater(sql, id); }), reject: (id, why) => this.in(async (sql) => {
      const found = await readSource(sql, id);
      if (!found) return;
      const { source: s } = found;
      await erase(sql, id, { linked: false, forget: true });
      await noteLeftOut(sql, { key: s.key, title: s.title, author: s.author, at: s.at === null ? null : new Date(s.at), member: s.fedBy, reason: why });
    }) }, signal).catch((e: unknown) => { failed = e; return 0; });
    signal?.throwIfAborted();
    if (files) await sweep(this.db, this.id, files);
    // A parser that is down keeps its files waiting, and nothing else.
    const { read, notRead } = files && parser ? await readPending(this.db, this.id, files, parser, () => parserLastRead(this.db), signal) : { read: 0, notRead: null };
    const organised = model && await new OrganiseWorker(this.db, model, this.models.callsAtOnce).run(this.id, signal);
    // Before the embeddings, which take the labels in.
    const labelled = labeller && await new LabelWorker(this.db, labeller).run(this.id, signal).catch((e: unknown) => { failed ??= e; return null; });
    const embedded = this.models.embedder ? await embedPending(this.db, this.id, this.models.embedder, signal).catch((e: unknown) => { failed ??= e; return 0; }) : 0;
    signal?.throwIfAborted();
    // Not organised here means another worker has this brain: it will look for skills when it is done.
    const skillsProposed = model && organised && options.skills !== false
      ? await seekSkills(this.db, this.id, model, this.me).catch((e: unknown) => { if (e instanceof LimitReached || e instanceof AccessError) return 0; throw e; }) : 0;
    await this.db.admin.query(`update brains set tended_at = now()${failed ? '' : ', failures = 0, retry_at = null, last_error = $2'} where id = $1`, failed ? [this.id] : [this.id,
      organised?.unusable ? `The model gave no usable answer for ${organised.unusable} of the documents. They can be searched, and what was known from an earlier version still stands.` : null]);
    if (failed) {
      if (!(failed instanceof LimitReached || failed instanceof AccessError)) await waitAfter(this.db, this.id, failed);
      throw failed;
    }
    return { read, screened, notRead, organised, labelled, embedded, skillsProposed, skillsSuspended: suspended.length };
  }

  /** Every page as a file, for a repository, a wiki or another brain. */
  async export(): Promise<{ path: string; text: string }[]> {
    const now = new Date();
    const files: { path: string; text: string }[] = [];
    const all: Entity[] = [];
    for (let more = true; more;) {
      const { total, entities } = await this.directory({ limit: 1000, offset: all.length });
      all.push(...entities);
      more = entities.length > 0 && all.length < total;
    }
    for (const e of all) files.push({ path: exportPath(e), text: exportPage(e, await this.in((sql) => claimsAbout(sql, e.id)), now) });
    return files;
  }
}

/** One parser serves all brains: a file of any of them shows that it works. */
const parserLastRead = async (db: Db): Promise<string | null> =>
  (await db.admin.query<{ at: string | null }>('select max(tried_at)::text as at from sources where not to_read and read_tries < $1', [TRIES])).rows[0]?.at ?? null;

// Opening one thing, by what kind of thing it is

async function openSource(sql: BrainSql, id: SourceId, passage: number | null, maySee: (s: Source) => boolean): Promise<Opened> {
  const found = await readSource(sql, id);
  // Until a filter let it in it is nobody's but its feeder's.
  if (!found || (found.source.waiting === 'screening' && !maySee(found.source))) throw new BrainError('not_found', `There is no source ${id}.`);
  const now = await changes(sql, [id]);
  const say = (disputed: boolean) => now.filter((c) => c.disputed === disputed).map((c) => ({ quote: c.quote, now: c.now }));
  return { kind: 'source', ...found, claims: await claimsFrom(sql, id), changed: say(false), disputed: say(true), passage, ...await around(sql, id) };
}
async function openClaim(sql: BrainSql, id: ClaimId): Promise<Opened> {
  const [claim] = await loadClaims(sql, [id]);
  if (!claim) throw new BrainError('not_found', `There is no claim ${id}.`);
  return { kind: 'claim', claim, history: await claimsBefore(sql, id) };
}
async function openSkill(sql: BrainSql, id: SkillId, visible: Skill['status'][]): Promise<Opened> {
  const skill = (await listSkills(sql, visible)).find((s) => s.id === id);
  if (!skill) throw new BrainError('not_found', `There is no approved skill ${id}.`);
  return { kind: 'skill', skill };
}
async function openEntity(sql: BrainSql, idOrName: string): Promise<Opened> {
  const entities = await toEntities(sql, await named(sql, idOrName));
  const [entity, ...others] = entities;
  if (!entity || others.length) return { kind: 'several', entities };
  const claims = await claimsAbout(sql, entity.id);
  const members = (await groups(sql)).members(entity.id);
  const near = await together(sql, members, 15);
  const names = new Map((await describe(sql, near.map((n) => n.id))).map((e) => [e.id, e]));
  return {
    kind: 'entity', entity, claims, page: entityPage(entity, claims), named: await latestOf(sql, await naming(sql, members, entity.name), 15),
    together: near.flatMap((n) => { const e = names.get(n.id); return e ? [{ id: e.id, type: e.type, name: e.name, sources: n.sources }] : []; }),
  };
}
async function named(sql: BrainSql, idOrName: string) {
  const found = await lookup(sql, idOrName);
  if (!found.length) throw new BrainError('not_found', `Nothing here is called "${oneLine(idOrName, 100)}". Try search.`);
  return found;
}
