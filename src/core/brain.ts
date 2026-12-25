/**
 * One brain, as seen by someone who may open it. Everything the outside can do goes through here: the MCP
 * tools, the HTTP API, the CLI and code that embeds the engine.
 *
 * Each method does three things and no more: check the role, call the module that knows how, and note
 * who did it. Roles are checked here and nowhere else.
 */
import { BrainError, BrainInput, Decision, RANK, Role, RuleInput, SearchInput, TermInput, TRUST, type Claim, type ClaimId, type Entity, type EntityId, type FeedInput, type FeedResult, type Gap, type Id, type ReviewItem, type Rule, type SearchResult, type Skill, type SkillId, type Source, type SourceId, type Term } from '../types.js';
import { AccessError, type Principal, type Share } from '@agent-access/client';
import { isId, type Kind } from '../ids.js';
import { deleteBrain, share, sharesOf, unshare, type Caller, type Member } from './access.js';
import { note } from './audit.js';
import { claimsAbout, claimsBefore, claimsFrom, changes, expire, loadClaims } from './claims.js';
import { correctClaim, type Correction } from './correct.js';
import type { BrainSql, Db } from './db.js';
import { embedPending } from './embed.js';
import { mergedInto, separate } from './entities.js';
import { erase, feed, type Erased } from './feed.js';
import { addGap, addRule, closeGap, listGaps, listRules, ranRule, removeRule } from './feeding.js';
import { drawing, listEntities, lookup, related, toEntities, type Drawing, type Link } from './graph.js';
import type { Embedder, Organiser } from './models.js';
import { OrganiseWorker, type OrganiseResult } from './organise.js';
import { holdings, lastError, type Overview } from './overview.js';
import { entityPage, exportPage, exportPath } from './pages.js';
import { readFileAs } from './read.js';
import { decide, waiting } from './review.js';
import { search } from './search.js';
import { listSkills, seekSkills, suspendStale } from './skills.js';
import { knownKeys, latestSources, readSource } from './sources.js';
import { addTerm, listTerms } from './terms.js';
import { oneLine, words } from './text.js';
import { LimitReached, metered, type Payer } from './usage.js';

export interface Models { organiser: Organiser | null; embedder: Embedder | null; monthlyTokenLimit?: number | null; callsAtOnce?: number | undefined }
export interface TendResult { organised: OrganiseResult | null; embedded: number; skillsProposed: number; skillsSuspended: number }
export type Opened =
  | { kind: 'source'; source: Source; text: string; claims: Claim[]; changed: { quote: string; now: string }[]; disputed: { quote: string; now: string }[];
    /** The passage asked for, with `s_...#3`. */
    passage: number | null }
  | { kind: 'entity'; entity: Entity; page: string; claims: Claim[] }
  | { kind: 'claim'; claim: Claim; history: Claim[] }
  | { kind: 'skill'; skill: Skill }
  | { kind: 'several'; entities: Entity[] };

/** Text from outside becomes an id here, or is refused. */
function idOf<K extends Kind>(kind: K, text: string): Id<K> {
  const id = text.trim();
  if (!isId(kind, id)) throw new BrainError('not_found', `"${oneLine(id, 60)}" is not the id of a ${kind}.`);
  return id;
}

export class Brain {
  constructor(private readonly db: Db, private readonly models: Models, readonly caller: Caller) {}

  private get id(): string { return this.caller.brain.id; }
  private get me(): Member { return this.caller.member; }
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

  async overview(): Promise<Overview> {
    const review = this.may('owner') ? (await this.review()).length : 0;
    const { calls, tokens, ...held } = await this.in(holdings);
    return { brain: this.caller.brain, me: this.me, review, ...held, model: { organiser: this.models.organiser?.name ?? null, embedder: this.models.embedder?.name ?? null, calls, tokens, lastError: await lastError(this.db.admin, this.id) } };
  }

  async search(raw: SearchInput): Promise<SearchResult> {
    const q = SearchInput.parse(raw);
    // Outside the transaction: a slow embedding server must not hold a database connection.
    const vector = this.models.embedder ? await this.models.embedder.embed([q.query]).then((v) => v[0] ?? null, () => null) : null;
    const result = await this.in((sql) => search(sql, q, vector, this.models.embedder?.name ?? null));
    if (result.weak && words(q.query).length >= 2) await this.in((sql) => addGap(sql, q.query));
    return result;
  }

  open(idOrName: string): Promise<Opened> {
    // A passage, `s_...#3`, opens the source it is from.
    const [, id = '', passage] = /^(.*?)(?:#(\d{1,6}))?$/s.exec(idOrName.trim()) ?? [];
    return this.in((sql) => {
      if (isId('source', id)) return openSource(sql, id, passage ? Number(passage) : null);
      if (isId('claim', id)) return openClaim(sql, id);
      if (isId('skill', id)) return openSkill(sql, id, this.may('owner') ? ['approved', 'proposed', 'suspended'] : ['approved']);
      return openEntity(sql, id);
    });
  }

  related(from: string, options: { to?: string | undefined; hops?: number | undefined } = {}): Promise<{ from: Entity[]; to: Entity[]; links: Link[] }> {
    return this.in(async (sql) => {
      const [a, b] = [await named(sql, from), options.to ? await named(sql, options.to) : []];
      // A shared name is reported back rather than guessed at.
      const start = a.length === 1 && b.length <= 1 ? a[0] : undefined;
      return { from: await toEntities(sql, a), to: await toEntities(sql, b), links: start ? await related(sql, start.id, { to: b[0]?.id, hops: options.hops }) : [] };
    });
  }

  entities(options: { type?: string | undefined; limit?: number | undefined } = {}): Promise<Entity[]> { return this.in((sql) => listEntities(sql, { type: options.type, limit: Math.min(options.limit ?? 200, 1000) })); }
  graph(limit = 80): Promise<Drawing> { return this.in((sql) => drawing(sql, limit)); }
  sources(limit = 100): Promise<Source[]> { return this.in((sql) => latestSources(sql, limit)); }
  skills(): Promise<Skill[]> { return this.in((sql) => listSkills(sql, ['approved'])); }
  terms(): Promise<Term[]> { return this.in(listTerms); }

  // Feeding

  async feed(input: FeedInput): Promise<FeedResult> {
    this.need('editor');
    return this.in(async (sql) => {
      const r = await feed(sql, { memberId: this.me.id, domains: this.caller.brain.domains }, input);
      if (r.status === 'added' || r.status === 'updated') await note(sql, this.me, 'fed', [r.id]);
      return r;
    });
  }
  /** A file as it is. Its format decides who wrote it and when; `key` and `external` say what the file cannot. */
  async feedFile(name: string, bytes: Uint8Array, options: { key?: string | undefined; external?: boolean | undefined } = {}): Promise<FeedResult & { title: string }> {
    this.need('editor');
    const read = await readFileAs(name, bytes);
    return { title: read.title, ...await this.feed({ ...read, key: options.key ?? read.key, external: options.external || read.external }) };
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
  async erase(sourceId: string): Promise<Erased> {
    this.need('editor');
    this.needPerson();
    const id = idOf('source', sourceId);
    return this.in(async (sql) => {
      const found = await readSource(sql, id);
      if (found && found.source.fedBy !== this.me.id) this.need('owner');
      const gone = await erase(sql, id);
      await note(sql, this.me, 'erased', gone.sources);
      return gone;
    });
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

  async addTerm(raw: TermInput): Promise<void> {
    this.need('owner');
    const term = TermInput.parse(raw);
    await this.in((sql) => addTerm(sql, term));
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
    await deleteBrain(this.db, this.id);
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

  /** One round of upkeep: end what has ended, understand what is new, embed it, and unless told not to, look for skills. Cheap when nothing changed. */
  async tend(options: { skills?: boolean; payer?: Payer | null } = {}): Promise<TendResult> {
    this.need('editor');
    const suspended = await this.in(async (sql) => { await expire(sql); return suspendStale(sql); });
    const model = this.models.organiser && metered(this.db, this.id, this.models.organiser, this.models.monthlyTokenLimit ?? null, options.payer);
    const organised = model && await new OrganiseWorker(this.db, model, this.models.callsAtOnce).run(this.id);
    const embedded = this.models.embedder ? await embedPending(this.db, this.id, this.models.embedder) : 0;
    // Not organised here means another worker has this brain: it will look for skills when it is done.
    const skillsProposed = model && organised && options.skills !== false
      ? await seekSkills(this.db, this.id, model, this.me).catch((e: unknown) => { if (e instanceof LimitReached || e instanceof AccessError) return 0; throw e; }) : 0;
    await this.db.admin.query('update brains set tended_at = now() where id = $1', [this.id]);
    return { organised, embedded, skillsProposed, skillsSuspended: suspended.length };
  }

  /** Every page as a file, for a repository, a wiki or another brain. */
  async export(): Promise<{ path: string; text: string }[]> {
    const now = new Date();
    const files: { path: string; text: string }[] = [];
    for (const e of await this.entities({ limit: 1000 })) files.push({ path: exportPath(e), text: exportPage(e, await this.in((sql) => claimsAbout(sql, e.id)), now) });
    return files;
  }
}

// Opening one thing, by what kind of thing it is

async function openSource(sql: BrainSql, id: SourceId, passage: number | null): Promise<Opened> {
  const found = await readSource(sql, id);
  if (!found) throw new BrainError('not_found', `There is no source ${id}.`);
  const now = await changes(sql, [id]);
  const say = (disputed: boolean) => now.filter((c) => c.disputed === disputed).map((c) => ({ quote: c.quote, now: c.now }));
  return { kind: 'source', ...found, claims: await claimsFrom(sql, id), changed: say(false), disputed: say(true), passage };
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
  return { kind: 'entity', entity, claims, page: entityPage(entity, claims) };
}
async function named(sql: BrainSql, idOrName: string) {
  const found = await lookup(sql, idOrName);
  if (!found.length) throw new BrainError('not_found', `Nothing here is called "${oneLine(idOrName, 100)}". Try search.`);
  return found;
}
