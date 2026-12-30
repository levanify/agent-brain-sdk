/**
 * Which brains there are, and who may open each. Who somebody is comes from outside (`People` of
 * `@agent-access/client`). A brain keeps only whom it is shared with, as texts that are compared and
 * never read, and `callerOf` alone decides what they come to.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { AccessError, roleFrom, type AgentIdentity, type Identity, type Principal, type Share } from '@agent-access/client';
import { BrainError, BrainInput, RANK, Role, type Brain, type SourceId, type Switches } from '../types.js';
import type { Db, Sql } from './db.js';
import { oneLine, sha } from './text.js';
import type { Acting } from './report.js';
import { SEED_TERMS } from './schema.js';

/** Someone as this brain sees them now. `agent` is the name of the agent that acts for them, if one does. */
export interface Member { id: string; name: string; role: Role; agent: string | null }
/** Who is asking, and about which brain. Everything past the front door takes one of these. */
export interface Caller { brain: Brain; member: Member; /** The agent that acts for them, for the list of what agents did. */ acting?: Acting | undefined }
export type Who = Identity | AgentIdentity;

interface BrainRow { id: string; organization: string | null; name: string; purpose: string; domains: string[]; created_at: Date }
const toBrain = (r: BrainRow): Brain => ({ id: r.id, organization: r.organization, name: r.name, purpose: r.purpose, domains: r.domains, createdAt: r.created_at.toISOString() });
const BRAIN = 'b.id, b.organization, b.name, b.purpose, b.domains, b.created_at';
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** What the shares that name this person give them. Null for nothing. */
function callerOf(row: BrainRow & { shares: Share[] }, who: Who): Caller | null {
  const role = Role.nullable().parse(roleFrom(row.shares, who, { sharePublicly: false }));
  if (!role) return null;
  const { id, name } = who.person;
  // An agent reads mail written by strangers, so it never decides, whoever it acts for.
  const most = !('agent' in who) ? 'owner' : who.scopes.includes('write') ? 'editor' : 'viewer';
  return { brain: toBrain(row), member: { id, name: oneLine(name, 100), role: RANK[role] > RANK[most] ? most : role, agent: 'agent' in who ? oneLine(who.agent.name, 100) : null },
    acting: 'agent' in who ? { organization: who.organization, person: { id }, agent: { id: who.agent.id } } : undefined };
}

/** Every brain this person may open, by name. */
export async function listBrains(db: Db, who: Who, only: string | null = null): Promise<Caller[]> {
  const { rows } = await db.admin.query<BrainRow & { shares: Share[] }>(
    `select ${BRAIN}, json_agg(json_build_object('principal', s.principal, 'role', s.role)) as shares from brains b join shares s on s.brain_id = b.id
      where s.principal = any($1::text[]) and ($2::uuid is null or b.id = $2) group by b.id order by lower(b.name), b.id`, [who.principals, only]);
  return rows.flatMap((row) => callerOf(row, who) ?? []);
}

/** One that is not shared with them is answered like one that does not exist. */
export async function openBrain(db: Db, who: Who, id: string): Promise<Caller> {
  const [found] = UUID.test(id) ? await listBrains(db, who, id) : [];
  if (!found) throw new BrainError('not_found', 'There is no such brain, or it is not shared with you.');
  return found;
}

/** A brain of an organisation stays with it when its owner leaves. One without can never be shared. */
export async function createBrain(db: Db, who: Who, raw: BrainInput): Promise<Caller> {
  const input = BrainInput.parse(raw);
  if ('agent' in who) throw new BrainError('forbidden', 'An agent cannot make a brain. Ask its person to make one in the dashboard.');
  const organization = homeOf(who, input.organization);
  const owner: Share = { principal: organization === null ? `person:${who.person.id}` : `member:${organization}:${who.person.id}`, role: 'owner' };
  return db.adminTx(async (sql) => {
    const row = (await sql.query<BrainRow>(
      `insert into brains as b (id, organization, name, purpose, domains, facts, labels) values ($1, $2, $3, $4, $5, $6, $7) returning ${BRAIN}`,
      [randomUUID(), organization, input.name, input.purpose, input.domains, input.facts, input.labels ?? null])).rows[0]!;
    await sql.query('insert into shares (brain_id, principal, role) values ($1, $2, $3)', [row.id, owner.principal, owner.role]);
    await sql.query(
      `insert into terms (brain_id, kind, name, about, origin) select $1, * , 'seed' from unnest($2::text[], $3::text[], $4::text[])`,
      [row.id, SEED_TERMS.map((t) => t.of), SEED_TERMS.map((t) => t.name), SEED_TERMS.map((t) => t.about)]);
    return callerOf({ ...row, shares: [owner] }, who)!;
  });
}

function homeOf({ organizations }: Identity, asked: string | undefined): string | null {
  if (asked === undefined && organizations.length > 1) throw new BrainError('invalid', `Say for which organisation: ${organizations.map((o) => `${o.id} (${o.name})`).join(', ')}.`);
  if (asked !== undefined && !organizations.some((o) => o.id === asked)) throw new BrainError('forbidden', 'You are not in that organisation.');
  return asked ?? organizations[0]?.id ?? null;
}

export const deleteBrain = (db: Db, id: string): Promise<unknown> => db.admin.query('delete from brains where id = $1', [id]);

export const sharesOf = async (sql: Sql, brainId: string): Promise<Share[]> => (await sql.query<Share>('select principal, role from shares where brain_id = $1', [brainId])).rows;
export const share = (db: Db, brainId: string, { principal, role }: Share): Promise<void> => keepingAnOwner(db, brainId, (sql) =>
  sql.query('insert into shares (brain_id, principal, role) values ($1, $2, $3) on conflict (brain_id, principal) do update set role = excluded.role', [brainId, principal, Role.parse(role)]));
export const unshare = (db: Db, brainId: string, principal: Principal): Promise<void> => keepingAnOwner(db, brainId, (sql) =>
  sql.query('delete from shares where brain_id = $1 and principal = $2', [brainId, principal]));

/** Two owners who remove each other at once must not leave the brain without one. */
const keepingAnOwner = (db: Db, brainId: string, change: (sql: Sql) => Promise<unknown>): Promise<void> => db.adminTx(async (sql) => {
  await sql.query('select 1 from brains where id = $1 for update', [brainId]);
  await change(sql);
  if (!(await sharesOf(sql, brainId)).some((s) => s.role === 'owner')) throw new AccessError('conflict', 'Somebody has to own it. Make another person owner first.');
});

/** What a link lets whoever holds it do, for a few minutes: fetch one original, or feed files as the one who asked for the link. */
export type Errand = { fetch: SourceId } | { feed: true };
const LINK_MINUTES = 15;
export async function linkFor(db: Db, caller: Caller, errand: Errand): Promise<string> {
  const token = randomBytes(24).toString('base64url');
  await db.admin.query('delete from tickets where expires_at < now()');
  await db.admin.query(`insert into tickets (hash, brain_id, what, expires_at) values ($1, $2, $3::jsonb, now() + interval '${LINK_MINUTES} minutes')`, [sha(token), caller.brain.id, JSON.stringify({ member: caller.member, acting: caller.acting, errand })]);
  return token;
}
export async function openLink(db: Db, token: string): Promise<{ caller: Caller; errand: Errand }> {
  const row = (await db.admin.query<BrainRow & { what: { member: Member; acting?: Acting; errand: Errand } }>(`select ${BRAIN}, t.what from tickets t join brains b on b.id = t.brain_id where t.hash = $1 and t.expires_at > now()`, [sha(token)])).rows[0];
  if (!row) throw new BrainError('not_found', `This link is not valid, or is older than ${LINK_MINUTES} minutes. Ask for a new one.`);
  return { caller: { brain: toBrain(row), member: row.what.member, acting: row.what.acting }, errand: row.what.errand };
}

/** For upkeep in the background, which nobody asked for. The colon keeps its id apart from everybody's. */
export async function systemCaller(db: Db, id: string): Promise<Caller> {
  const row = (await db.admin.query<BrainRow>(`select ${BRAIN} from brains b where b.id = $1`, [id])).rows[0];
  if (!row) throw new BrainError('not_found', 'This brain was deleted.');
  return { brain: toBrain(row), member: { id: 'system:upkeep', name: 'Agent Brain', role: 'editor', agent: null } };
}

/** Whether facts and labels are made here. `labels` is null while nobody has decided. */
export const switchesOf = async (sql: Sql, brainId: string): Promise<{ facts: boolean; labels: boolean | null }> =>
  (await sql.query<{ facts: boolean; labels: boolean | null }>('select facts, labels from brains where id = $1', [brainId])).rows[0] ?? { facts: false, labels: false };
/** A failure of what was just switched off, or on again, holds up nothing any more. */
export const turn = (sql: Sql, brainId: string, { facts, labels }: Switches): Promise<unknown> =>
  sql.query('update brains set facts = coalesce($2, facts), labels = coalesce($3, labels), failures = 0, retry_at = null, last_error = null where id = $1', [brainId, facts ?? null, labels ?? null]);
