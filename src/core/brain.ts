/**
 * One brain, as seen by one of its members. Everything the outside can do goes through here: the MCP
 * tools, the HTTP API, the CLI and code that embeds the engine. Roles are checked here and nowhere else.
 */
import { BrainError, BrainInput, Decision, RuleInput, SearchInput, TermInput, TRUST, trustName, type Brain as BrainInfo, type Claim, type Entity, type FeedInput, type FeedResult, type Gap, type ReviewItem, type Rule, type SearchResult, type Skill, type Source, type Term } from '../types.js';
import { need, type Caller, type Member } from './accounts.js';
import type { Db, Sql } from './db.js';
import { describe, groups, merge, type Known } from './entities.js';
import { erase, feed, newId, sameKey, sha, wordPrefix } from './feed.js';
import type { Embedder, Organiser } from './models.js';
import { expire, OrganiseWorker, type OrganiseResult } from './organise.js';
import { entityPage, exportPage } from './pages.js';
import { changes, loadClaims, lookup, related, search, toEntities, type Link } from './search.js';
import { decideSkill, derive, listSkills, material, propose, suspendStale } from './skills.js';
import { clean, oneLine, toVector, words } from './text.js';

export interface Models { organiser: Organiser | null; embedder: Embedder | null; monthlyTokenLimit?: number | null }

/** A term the organiser wanted this often is worth an owner's time. */
const TERM_WANTED = 3;
const CLAIMS_ON_PAGE = 300;

export interface Overview {
  brain: BrainInfo; me: Member; sources: number; claims: number; entities: number; pending: number; review: number;
  top: Entity[]; latest: Source[]; skills: Pick<Skill, 'id' | 'name' | 'description'>[]; types: { type: string; n: number }[];
  model: { organiser: string | null; embedder: string | null; calls: number; tokens: number; lastError: string | null };
}
export interface TendResult { organised: OrganiseResult | null; embedded: number; skillsProposed: number; skillsSuspended: number }
export type Opened =
  | { kind: 'source'; source: Source; text: string; claims: Claim[]; changed: { quote: string; now: string }[] }
  | { kind: 'entity'; entity: Entity; page: string; claims: Claim[] }
  | { kind: 'claim'; claim: Claim; history: Claim[] }
  | { kind: 'skill'; skill: Skill }
  | { kind: 'several'; entities: Entity[] };

export class Brain {
  constructor(private readonly db: Db, private readonly models: Models, readonly caller: Caller) {}

  private get id(): string { return this.caller.brain.id; }
  private in<T>(run: (sql: Sql) => Promise<T>): Promise<T> { return this.db.inBrain(this.id, run); }
  private note(sql: Sql, action: string, ids: string[]): Promise<unknown> {
    return sql.query('insert into audit (brain_id, member_id, action, ids) values ($1, $2, $3, $4)', [this.id, this.caller.member.id, action, ids]);
  }

  // Asking

  async overview(): Promise<Overview> {
    const review = this.caller.member.role === 'owner' ? (await this.review()).length : 0;
    const admin = (await this.db.admin.query<{ last_error: string | null }>('select last_error from brains where id = $1', [this.id])).rows[0];
    return this.in(async (sql) => {
      const n = (await sql.query<{ sources: number; claims: number; entities: number; pending: number; calls: number; tokens: number }>(
        `select (select count(*) from sources where brain_id = $1 and replaced_by is null)::int as sources, (select count(*) from claims where brain_id = $1 and status = 'current')::int as claims,
                (select count(*) from entities where brain_id = $1 and merged_into is null)::int as entities, (select count(*) from sources where brain_id = $1 and replaced_by is null and organised_at is null)::int as pending,
                (select coalesce(sum(calls), 0) from model_usage where brain_id = $1 and month = date_trunc('month', now())::date)::int as calls,
                (select coalesce(sum(input_tokens + output_tokens), 0) from model_usage where brain_id = $1 and month = date_trunc('month', now())::date)::float as tokens`, [this.id])).rows[0]!;
      const top = (await sql.query<{ id: string }>(
        `select e.id from entities e join claims c on c.brain_id = e.brain_id and (c.subject = e.id or c.object = e.id) where e.brain_id = $1 and e.merged_into is null and c.status = 'current'
          group by e.brain_id, e.id order by count(*) desc, e.id limit 12`, [this.id])).rows.map((r) => r.id);
      const types = (await sql.query<{ type: string; n: number }>('select type, count(*)::int as n from entities where brain_id = $1 and merged_into is null group by type order by n desc', [this.id])).rows;
      return {
        brain: this.caller.brain, me: this.caller.member, sources: n.sources, claims: n.claims, entities: n.entities, pending: n.pending, review, types,
        top: await toEntities(sql, this.id, await describe(sql, this.id, top)), latest: await sourceRows(sql, this.id, 'replaced_by is null', [], 8),
        skills: (await listSkills(sql, this.id, ['approved'])).map(({ id, name, description }) => ({ id, name, description })),
        model: { organiser: this.models.organiser?.name ?? null, embedder: this.models.embedder?.name ?? null, calls: n.calls, tokens: n.tokens, lastError: admin?.last_error ?? null },
      };
    });
  }

  async search(raw: SearchInput): Promise<SearchResult> {
    const q = SearchInput.parse(raw);
    // Outside the transaction: a slow embedding server must not hold a database connection.
    const vector = this.models.embedder ? await this.models.embedder.embed([q.query]).then((v) => v[0] ?? null, () => null) : null;
    const result = await this.in((sql) => search(sql, this.id, q, vector, this.models.embedder?.name ?? null));
    if (result.weak && words(q.query).length >= 2) await this.gap(q.query);
    return result;
  }

  /** A question the brain could not answer. Owners see them as things worth feeding. */
  async gap(question: string): Promise<void> {
    const text = oneLine(clean(question, 300));
    const key = sha(words(text).sort().join(' '));
    if (text) await this.in((sql) => sql.query(
      `insert into gaps (brain_id, id, key, question) values ($1, $2, $3, $4) on conflict (brain_id, key) do update set times = gaps.times + 1, last_at = now(), closed_at = null`, [this.id, newId('q'), key, text]));
  }

  open(idOrName: string): Promise<Opened> {
    const id = idOrName.trim().replace(/#\d+$/, '');
    return this.in(async (sql): Promise<Opened> => {
      if (/^s_[0-9a-f]+$/.test(id)) {
        const source = (await sourceRows(sql, this.id, 'id = $2', [id], 1))[0];
        if (!source) throw new BrainError('not_found', `There is no source ${id}.`);
        const text = (await sql.query<{ text: string }>('select text from sources where brain_id = $1 and id = $2', [this.id, id])).rows[0]!.text;
        const ids = (await sql.query<{ claim_id: string }>('select claim_id from evidence where brain_id = $1 and source_id = $2', [this.id, id])).rows.map((r) => r.claim_id);
        return { kind: 'source', source, text, claims: await loadClaims(sql, this.id, ids), changed: await changes(sql, this.id, [id]) };
      }
      if (/^c_[0-9a-f]+$/.test(id)) {
        const claim = (await loadClaims(sql, this.id, [id]))[0];
        if (!claim) throw new BrainError('not_found', `There is no claim ${id}.`);
        const older = (await sql.query<{ id: string }>(
          `with recursive back as (select id from claims where brain_id = $1 and replaced_by = $2 union select c.id from claims c join back b on c.brain_id = $1 and c.replaced_by = b.id) select id from back limit 50`, [this.id, id])).rows.map((r) => r.id);
        return { kind: 'claim', claim, history: await loadClaims(sql, this.id, older) };
      }
      if (/^k_[0-9a-f]+$/.test(id)) {
        const skill = (await listSkills(sql, this.id, this.caller.member.role === 'owner' ? ['approved', 'proposed', 'suspended'] : ['approved'])).find((s) => s.id === id);
        if (!skill) throw new BrainError('not_found', `There is no approved skill ${id}.`);
        return { kind: 'skill', skill };
      }
      const found = await lookup(sql, this.id, id);
      if (!found.length) throw new BrainError('not_found', `Nothing here is called "${oneLine(id, 100)}". Try search.`);
      if (found.length > 1) return { kind: 'several', entities: await toEntities(sql, this.id, found) };
      return { kind: 'entity', ...(await this.pageOf(sql, found[0]!)) };
    });
  }

  private async pageOf(sql: Sql, e: Known): Promise<{ entity: Entity; page: string; claims: Claim[] }> {
    const claims = await loadClaims(sql, this.id, await this.claimIds(sql, e.id));
    const entity = (await toEntities(sql, this.id, [e]))[0]!;
    return { entity, claims, page: entityPage(entity, claims) };
  }
  private async claimIds(sql: Sql, entity: string): Promise<string[]> {
    const { members } = await groups(sql, this.id);
    return (await sql.query<{ id: string }>(
      `select id from claims where brain_id = $1 and (subject = any($2::text[]) or object = any($2::text[])) order by (status = 'past'), trust desc, coalesce(valid_from, created_at) desc limit ${CLAIMS_ON_PAGE}`, [this.id, members(entity)])).rows.map((r) => r.id);
  }

  related(from: string, options: { to?: string | undefined; hops?: number } = {}): Promise<{ from: Entity[]; to: Entity[]; links: Link[] }> {
    return this.in(async (sql) => {
      const one = async (name: string) => {
        const found = await lookup(sql, this.id, name);
        if (!found.length) throw new BrainError('not_found', `Nothing here is called "${oneLine(name, 100)}".`);
        return found;
      };
      const a = await one(from);
      const b = options.to ? await one(options.to) : [];
      // A shared name is reported back rather than guessed at.
      const clear = a.length === 1 && b.length <= 1;
      return { from: await toEntities(sql, this.id, a), to: await toEntities(sql, this.id, b), links: clear ? await related(sql, this.id, a[0]!.id, { to: b[0]?.id, hops: options.hops ?? 1 }) : [] };
    });
  }

  entities(options: { type?: string | undefined; limit?: number } = {}): Promise<Entity[]> {
    return this.in(async (sql) => {
      const { rows } = await sql.query<{ id: string }>(
        `select e.id from entities e left join claims c on c.brain_id = e.brain_id and (c.subject = e.id or c.object = e.id)
          where e.brain_id = $1 and e.merged_into is null and ($2::text is null or e.type = $2) group by e.brain_id, e.id order by count(c.id) desc, e.name limit $3`, [this.id, options.type ?? null, Math.min(options.limit ?? 200, 1000)]);
      return toEntities(sql, this.id, await describe(sql, this.id, rows.map((r) => r.id)));
    });
  }

  /** The whole graph, thinned to its best-connected part, for drawing. */
  graph(limit = 80): Promise<{ nodes: { id: string; type: string; name: string; weight: number }[]; links: { from: string; to: string; relation: string }[] }> {
    return this.in(async (sql) => {
      const { root } = await groups(sql, this.id);
      const { rows } = await sql.query<{ subject: string; object: string; relation: string }>(`select subject, object, relation from claims where brain_id = $1 and object is not null and status <> 'past' limit 5000`, [this.id]);
      const weight = new Map<string, number>();
      const links = new Map<string, { from: string; to: string; relation: string }>();
      for (const r of rows) {
        const [from, to] = [root(r.subject), root(r.object)];
        if (from === to) continue;
        links.set([from, to, r.relation].join(), { from, to, relation: r.relation });
        for (const id of [from, to]) weight.set(id, (weight.get(id) ?? 0) + 1);
      }
      const top = new Set([...weight].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([id]) => id));
      return { nodes: (await describe(sql, this.id, [...top])).map((e) => ({ id: e.id, type: e.type, name: e.name, weight: weight.get(e.id)! })), links: [...links.values()].filter((l) => top.has(l.from) && top.has(l.to)) };
    });
  }

  sources(limit = 100): Promise<Source[]> { return this.in((sql) => sourceRows(sql, this.id, 'replaced_by is null', [], limit)); }
  skills(): Promise<Skill[]> { return this.in((sql) => listSkills(sql, this.id, ['approved'])); }

  // Feeding

  async feed(input: FeedInput): Promise<FeedResult> {
    need(this.caller, 'editor');
    return this.in(async (sql) => {
      const r = await feed(sql, { brainId: this.id, memberId: this.caller.member.id, domains: this.caller.brain.domains }, input);
      if (r.status === 'added' || r.status === 'updated') await this.note(sql, 'fed', [r.id]);
      return r;
    });
  }

  /** Which of these does the brain already have? Lets an agent skip fetching and sending them. */
  known(keys: string[]): Promise<string[]> {
    return this.in(async (sql) => {
      const some = keys.slice(0, 500);
      const own = some.map(sameKey);
      const have = (await sql.query<{ key: string }>('select key from sources where brain_id = $1 and key = any($2::text[]) and replaced_by is null', [this.id, own])).rows.map((r) => r.key);
      const erased = (await sql.query<{ key_hash: string }>('select key_hash from tombstones where brain_id = $1 and key_hash = any($2::text[])', [this.id, own.map(sha)])).rows.map((r) => r.key_hash);
      return some.filter((_, i) => have.includes(own[i]!) || erased.includes(sha(own[i]!)));
    });
  }

  rules(): Promise<Rule[]> {
    return this.in(async (sql) => {
      const { rows } = await sql.query<{ id: string; name: string; instructions: string; schedule: string; member_id: string; last_run_at: Date | null; paused: boolean }>('select id, name, instructions, schedule, member_id::text, last_run_at, paused from rules where brain_id = $1 order by created_at', [this.id]);
      return rows.map((r) => ({ id: r.id, name: r.name, instructions: r.instructions, schedule: r.schedule, owner: r.member_id, lastRunAt: r.last_run_at?.toISOString() ?? null, paused: r.paused }));
    });
  }
  /** Instructions an agent will act on with someone's mailbox open, so a rule belongs to whoever wrote it. */
  async addRule(raw: RuleInput): Promise<string> {
    need(this.caller, 'editor');
    const r = RuleInput.parse(raw);
    const id = newId('r');
    await this.in((sql) => sql.query('insert into rules (brain_id, id, member_id, name, instructions, schedule) values ($1, $2, $3, $4, $5, $6)', [this.id, id, this.caller.member.id, r.name, r.instructions, r.schedule]));
    return id;
  }
  async removeRule(id: string): Promise<void> {
    need(this.caller, 'editor');
    const { count } = await this.in((sql) => sql.query('delete from rules where brain_id = $1 and id = $2 and (member_id = $3 or $4) returning id', [this.id, id, this.caller.member.id, this.caller.member.role === 'owner']));
    if (!count) throw new BrainError('not_found', 'There is no such rule of yours.');
  }
  async ranRule(id: string): Promise<void> {
    const { count } = await this.in((sql) => sql.query('update rules set last_run_at = now() where brain_id = $1 and id = $2 and member_id = $3 returning id', [this.id, id, this.caller.member.id]));
    if (!count) throw new BrainError('not_found', 'There is no such rule of yours.');
  }
  gaps(): Promise<Gap[]> {
    return this.in(async (sql) => (await sql.query<{ id: string; question: string; times: number; last_at: Date }>('select id, question, times, last_at from gaps where brain_id = $1 and closed_at is null order by times desc, last_at desc limit 50', [this.id])).rows
      .map((r) => ({ id: r.id, question: r.question, times: r.times, lastAt: r.last_at.toISOString() })));
  }
  async closeGap(id: string): Promise<void> {
    need(this.caller, 'editor');
    await this.in((sql) => sql.query('update gaps set closed_at = now() where brain_id = $1 and id = $2', [this.id, id]));
  }

  // Putting right

  /**
   * Replace what a claim says, or strike it out. The correction becomes a source of its own, so the
   * brain can say who corrected it and when. An editor cannot overrule what an owner confirmed.
   */
  async correct(claimId: string, change: { text: string } | { wrong: true }, why = ''): Promise<{ claimId: string | null }> {
    need(this.caller, 'editor');
    return this.in(async (sql) => {
      const old = (await sql.query<{ subject: string; object: string | null; relation: string; text: string; status: string; trust: number }>('select subject, object, relation, text, status, trust from claims where brain_id = $1 and id = $2 for update', [this.id, claimId])).rows[0];
      if (!old) throw new BrainError('not_found', `There is no claim ${claimId}.`);
      if (old.status === 'past') throw new BrainError('conflict', 'This claim is already marked as no longer true.');
      const trust = this.caller.member.role === 'owner' ? TRUST.confirmed : TRUST.internal;
      if (old.trust > trust) throw new BrainError('forbidden', 'An owner confirmed this. Ask an owner to change it.');
      if ('wrong' in change) {
        await sql.query(`update claims set status = 'past', valid_until = now() where brain_id = $1 and id = $2`, [this.id, claimId]);
        await sql.query(`update claims set status = 'current', disputes = null where brain_id = $1 and disputes = $2`, [this.id, claimId]);
        await this.note(sql, 'struck_out', [claimId]);
        return { claimId: null };
      }
      const text = oneLine(clean(change.text, 400));
      if (!text) throw new BrainError('invalid', 'Say what is true instead.');
      const me = this.caller.member.name;
      const said = await feed(sql, { brainId: this.id, memberId: this.caller.member.id, domains: [] }, { key: `correction:${newId('n')}`, kind: 'note', title: `Correction by ${me}`, author: me, text: why.trim() ? `${text}\n\nWhy: ${why.trim()}` : text });
      // Already understood: it is one claim, about the same thing as the one it corrects.
      await sql.query('update sources set organised_at = now(), trust = $3 where brain_id = $1 and id = $2', [this.id, said.id, trust]);
      const id = newId('c');
      const names = (await describe(sql, this.id, [old.subject, ...(old.object ? [old.object] : [])])).flatMap((e) => [e.name, ...e.names]);
      const { vector, length } = toVector(wordPrefix(this.id), [text, ...names].join('\n'));
      await sql.query(`insert into claims (brain_id, id, subject, relation, object, text, valid_from, trust, terms, length) values ($1, $2, $3, $4, $5, $6, now(), $7, $8::tsvector, $9)`, [this.id, id, old.subject, old.relation, old.object, text, trust, vector, length]);
      await sql.query('insert into evidence (brain_id, claim_id, source_id, quote) values ($1, $2, $3, $4)', [this.id, id, said.id, text]);
      await sql.query(`update claims set status = 'past', valid_until = now(), replaced_by = $3 where brain_id = $1 and id = $2`, [this.id, claimId, id]);
      await this.note(sql, 'corrected', [claimId, id]);
      return { claimId: id };
    });
  }

  async erase(sourceId: string): Promise<{ sources: string[]; claims: string[]; skills: string[] }> {
    need(this.caller, 'editor');
    return this.in(async (sql) => {
      const mine = (await sql.query<{ fed_by: string | null }>('select fed_by::text from sources where brain_id = $1 and id = $2', [this.id, sourceId])).rows[0];
      if (mine && mine.fed_by !== this.caller.member.id) need(this.caller, 'owner');
      const gone = await erase(sql, this.id, sourceId);
      await this.note(sql, 'erased', gone.sources);
      return gone;
    });
  }

  // Deciding

  /** Everything waiting for an owner: possible duplicates, new kinds of thing, conflicts, skills. */
  review(): Promise<ReviewItem[]> {
    return this.in(async (sql) => {
      const { root } = await groups(sql, this.id);
      const items: ReviewItem[] = [];
      const merges = (await sql.query<{ id: string; a: string; b: string; reason: string }>(`select id, a, b, reason from merges where brain_id = $1 and status = 'proposed' order by created_at`, [this.id])).rows.filter((m) => root(m.a) !== root(m.b));
      const known = new Map((await describe(sql, this.id, merges.flatMap((m) => [m.a, m.b]))).map((e) => [e.id, e]));
      for (const m of merges) {
        const [a, b] = [known.get(root(m.a))!, known.get(root(m.b))!];
        items.push({ id: m.id, kind: 'merge', title: `Are "${a.name}" and "${b.name}" the same ${a.type}?`, detail: m.reason });
      }
      const disputes = (await sql.query<{ id: string; text: string; against: string }>(`select c.id, c.text, o.text as against from claims c join claims o on o.brain_id = c.brain_id and o.id = c.disputes where c.brain_id = $1 and c.status = 'disputed'`, [this.id])).rows;
      for (const d of disputes) items.push({ id: d.id, kind: 'conflict', title: d.text, detail: `This contradicts something better supported: "${d.against}" Approve to believe the new one, reject to keep the old one.` });
      const terms = (await sql.query<{ kind: string; name: string; about: string; wanted: number }>(`select kind, name, about, wanted from terms where brain_id = $1 and status = 'proposed' and wanted >= $2`, [this.id, TERM_WANTED])).rows;
      for (const t of terms) items.push({ id: `t_${t.kind}_${t.name}`, kind: 'term', title: `Add "${t.name}" as a kind of ${t.kind}?`, detail: `${t.about} Wanted ${t.wanted} times.` });
      for (const s of await listSkills(sql, this.id, ['proposed', 'suspended'])) items.push({ id: s.id, kind: 'skill', title: `${s.status === 'suspended' ? 'Bring back' : 'Teach'} the skill "${s.name}"?`, detail: s.reason ? `${s.reason}\n\n${s.body}` : s.body });
      return items;
    });
  }

  async decide(raw: Decision): Promise<void> {
    need(this.caller, 'owner');
    const { id, approve, note } = Decision.parse(raw);
    const me = this.caller.member.id;
    await this.in(async (sql) => {
      if (id.startsWith('m_')) {
        const m = (await sql.query<{ a: string; b: string }>(`update merges set status = $3, decided_by = $4, decided_at = now() where brain_id = $1 and id = $2 and status = 'proposed' returning a, b`, [this.id, id, approve ? 'approved' : 'rejected', me])).rows[0];
        if (!m) throw new BrainError('conflict', 'This was already decided.');
        if (approve) await merge(sql, this.id, m.a, m.b);
      } else if (id.startsWith('c_')) {
        const c = (await sql.query<{ disputes: string; at: Date }>(`select disputes, coalesce(valid_from, created_at) as at from claims where brain_id = $1 and id = $2 and status = 'disputed' for update`, [this.id, id])).rows[0];
        if (!c) throw new BrainError('conflict', 'This was already decided.');
        const [keep, close] = approve ? [id, c.disputes] : [c.disputes, id];
        await sql.query(`update claims set status = 'current', disputes = null, trust = $3 where brain_id = $1 and id = $2`, [this.id, keep, TRUST.confirmed]);
        await sql.query(`update claims set status = 'past', disputes = null, valid_until = $3, replaced_by = $4 where brain_id = $1 and id = $2`, [this.id, close, c.at, keep]);
      } else if (id.startsWith('t_')) {
        const [, of, name] = /^t_(entity|relation)_(.+)$/.exec(id) ?? [];
        const { count } = await sql.query(`update terms set status = $4 where brain_id = $1 and kind = $2 and name = $3 and status = 'proposed' returning name`, [this.id, of ?? '', name ?? '', approve ? 'active' : 'rejected']);
        if (!count) throw new BrainError('conflict', 'This was already decided.');
      } else if (id.startsWith('k_')) await decideSkill(sql, this.id, id, approve, me, note);
      else throw new BrainError('not_found', `There is nothing to decide called ${id}.`);
      await this.note(sql, approve ? 'approved' : 'rejected', [id]);
    });
  }

  /** Take a merge back. The pair is remembered as different and not raised again. */
  async separate(entityId: string): Promise<void> {
    need(this.caller, 'owner');
    await this.in(async (sql) => {
      const row = (await sql.query<{ merged_into: string }>('select merged_into from entities where brain_id = $1 and id = $2 and merged_into is not null for update', [this.id, entityId])).rows[0];
      if (!row) throw new BrainError('not_found', 'This entity is not merged into another.');
      await sql.query('update entities set merged_into = null where brain_id = $1 and id = $2', [this.id, entityId]);
      await sql.query(`update merges set status = 'undone', decided_by = $4, decided_at = now() where brain_id = $1 and ((a = $2 and b = $3) or (a = $3 and b = $2))`, [this.id, entityId, row.merged_into, this.caller.member.id]);
      await this.note(sql, 'separated', [entityId, row.merged_into]);
    });
  }
  merged(entityId: string): Promise<{ id: string; name: string }[]> {
    return this.in(async (sql) => (await sql.query<{ id: string; name: string }>('select id, name from entities where brain_id = $1 and merged_into = $2', [this.id, entityId])).rows);
  }

  terms(): Promise<Term[]> {
    return this.in(async (sql) => (await sql.query<Term>(
      `select t.name, t.kind as of, t.about, t.status, t.origin,
              (case when t.kind = 'entity' then (select count(*) from entities e where e.brain_id = t.brain_id and e.type = t.name) else (select count(*) from claims c where c.brain_id = t.brain_id and c.relation = t.name) end)::int as uses
         from terms t where t.brain_id = $1 order by t.kind, uses desc, t.name`, [this.id])).rows);
  }
  async addTerm(raw: TermInput): Promise<void> {
    need(this.caller, 'owner');
    const t = TermInput.parse(raw);
    await this.in((sql) => sql.query(
      `insert into terms (brain_id, kind, name, about, origin) values ($1, $2, $3, $4, 'owner') on conflict (brain_id, kind, name) do update set about = excluded.about, status = 'active'`, [this.id, t.of, t.name, t.about]));
  }
  async update(change: { name?: string; purpose?: string; domains?: string[] }): Promise<void> {
    need(this.caller, 'owner');
    const b = this.caller.brain;
    const next = BrainInput.parse({ slug: b.slug, name: change.name ?? b.name, purpose: change.purpose ?? b.purpose, domains: change.domains ?? b.domains });
    await this.db.admin.query('update brains set name = $2, purpose = $3, domains = $4 where id = $1', [this.id, next.name, next.purpose, next.domains]);
  }

  // Learning

  /** One round of upkeep: understand what is new, embed it, and unless told not to, look for skills. Cheap when nothing changed. */
  async tend(options: { skills?: boolean } = {}): Promise<TendResult> {
    need(this.caller, 'editor');
    const suspended = await this.in(async (sql) => { await expire(sql, this.id); return suspendStale(sql, this.id); });
    const organised = this.models.organiser ? await new OrganiseWorker(this.db, this.models.organiser, { monthlyTokenLimit: this.models.monthlyTokenLimit ?? null }).run(this.id) : null;
    const embedded = await this.embed();
    // Another worker has this brain: it will look for skills when it is done.
    const skillsProposed = organised && options.skills !== false ? await this.seekSkills() : 0;
    await this.db.admin.query('update brains set tended_at = now() where id = $1', [this.id]);
    return { organised, embedded, skillsProposed, skillsSuspended: suspended.length };
  }

  private async embed(): Promise<number> {
    const e = this.models.embedder;
    if (!e) return 0;
    let done = 0;
    for (const table of ['passages', 'claims'] as const) {
      for (;;) {
        // Rows embedded by another model count as not embedded, so changing the model just works.
        const { rows } = await this.in((sql) => sql.query<{ id: string; text: string }>(`select id, ${table === 'passages' ? `heading || E'\\n' || text` : 'text'} as text from ${table} where brain_id = $1 and embedding_model is distinct from $2 limit 64`, [this.id, e.name]));
        if (!rows.length) break;
        const vectors = await e.embed(rows.map((r) => r.text));
        await this.in((sql) => sql.query(`update ${table} t set embedding = v.e::vector, embedding_model = $4 from unnest($2::text[], $3::text[]) v(id, e) where t.brain_id = $1 and t.id = v.id`, [this.id, rows.map((r) => r.id), vectors.map((v) => `[${v.join(',')}]`), e.name]));
        done += rows.length;
      }
    }
    return done;
  }

  private async seekSkills(): Promise<number> {
    const model = this.models.organiser;
    const rows = model && await this.in((sql) => material(sql, this.id));
    if (!model || !rows) return 0;
    const have = await this.in((sql) => listSkills(sql, this.id, ['approved', 'proposed', 'suspended', 'rejected']));
    const { drafts, inputTokens, outputTokens } = await derive(model, rows, [...new Set(have.map((s) => s.name))]);
    return this.in(async (sql) => {
      await sql.query(
        `insert into model_usage (brain_id, month, calls, input_tokens, output_tokens) values ($1, date_trunc('month', now())::date, 1, $2, $3)
         on conflict (brain_id, month) do update set calls = model_usage.calls + 1, input_tokens = model_usage.input_tokens + excluded.input_tokens, output_tokens = model_usage.output_tokens + excluded.output_tokens`, [this.id, inputTokens, outputTokens]);
      let n = 0;
      for (const d of drafts) if (await propose(sql, this.id, d)) n++;
      await this.note(sql, 'skills_sought', []);
      return n;
    });
  }

  /** Every page and approved skill as files, for a repository, a wiki or another brain. */
  async export(): Promise<{ path: string; text: string }[]> {
    const now = new Date();
    const entities = await this.entities({ limit: 1000 });
    const files: { path: string; text: string }[] = [];
    for (const e of entities) {
      const claims = await this.in(async (sql) => loadClaims(sql, this.id, await this.claimIds(sql, e.id)));
      files.push({ path: `${e.type}/${e.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 60) || 'untitled'}-${e.id.slice(2, 8)}.md`, text: exportPage(e, claims, now) });
    }
    return files;
  }
}

async function sourceRows(sql: Sql, brainId: string, where: string, params: unknown[], limit: number): Promise<Source[]> {
  const { rows } = await sql.query<{ id: string; key: string; kind: Source['kind']; title: string; author: string | null; people: string[]; at: Date; url: string | null; trust: number; why: string; version: number; replaced_by: string | null; fed_by: string | null; fed_at: Date; organised: boolean }>(
    `select id, key, kind, title, author, people, at, url, trust, why, version, replaced_by, fed_by::text, fed_at, organised_at is not null as organised from sources where brain_id = $1 and ${where} order by at desc, id limit ${Number(limit)}`, [brainId, ...params]);
  return rows.map((r) => ({ id: r.id, key: r.key, kind: r.kind, title: r.title, author: r.author, people: r.people, at: r.at.toISOString(), url: r.url, trust: trustName(r.trust), why: r.why, version: r.version, replacedBy: r.replaced_by, fedBy: r.fed_by, fedAt: r.fed_at.toISOString(), organised: r.organised }));
}
