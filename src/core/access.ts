/**
 * Which brains there are, and who may open each. Who somebody is comes from outside (`People` of
 * `@agent-access/client`). A brain keeps only whom it is shared with, as texts that are compared and
 * never read, and `callerOf` alone decides what they come to.
 */
import { AccessRefused, roleFrom, type AgentIdentity, type Identity, type Share } from '@agent-access/client/effect';
import { Database } from '@agent-kit/database/effect';
import { Effect, Result, Schema } from 'effect';
import { Forbidden, Invalid, NotFound, readAs } from '../errors.js';
import { BrainInput, RANK, Role, type Brain, type Member, type SourceId, type Switches } from '../types.js';
import { oneLine, sha } from '../rules/text.js';
import type { Acting } from './report.js';
import { newSecret, newUuid } from './random.js';
import { SEED_TERMS } from '../schema.js';

/** Who is asking, and about which brain. Everything past the front door takes one of these. */
export interface Caller { brain: Brain; member: Member; /** The agent that acts for them, for the list of what agents did. */ acting?: Acting | undefined }
export type Who = Identity | AgentIdentity;

interface BrainRow { id: string; organization: string | null; name: string; purpose: string; domains: string[]; created_at: Date }
const toBrain = (r: BrainRow): Brain => ({ id: r.id, organization: r.organization, name: r.name, purpose: r.purpose, domains: r.domains, createdAt: r.created_at.toISOString() });
const BRAIN = 'b.id, b.organization, b.name, b.purpose, b.domains, b.created_at';
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

const isRole = Schema.is(Role);

/** What the shares that name this person give them. Null for nothing. */
function callerOf(row: BrainRow & { shares: Share[] }, who: Who): Caller | null {
  const role = roleFrom(row.shares, who, { sharePublicly: false });
  if (!isRole(role)) return null;
  const { id, name } = who.person;
  // An agent reads mail written by strangers, so it never decides, whoever it acts for.
  const most = !('agent' in who) ? 'owner' : who.scopes.includes('write') ? 'editor' : 'viewer';
  return { brain: toBrain(row), member: { id, name: oneLine(name, 100), role: RANK[role] > RANK[most] ? most : role, agent: 'agent' in who ? oneLine(who.agent.name, 100) : null },
    acting: 'agent' in who ? { organization: who.organization, person: { id }, agent: { id: who.agent.id } } : undefined };
}

/** Every brain this person may open, by name. */
export const listBrains = Effect.fn('access.listBrains')(function* (who: Who, only: string | null = null) {
  const db = yield* Database;
  const rows = yield* db.all<BrainRow & { shares: Share[] }>(
    `select ${BRAIN}, json_agg(json_build_object('principal', s.principal, 'role', s.role)) as shares from brains b join shares s on s.brain_id = b.id
      where s.principal = any($1::text[]) and ($2::uuid is null or b.id = $2) group by b.id order by lower(b.name), b.id`, [who.principals, only]);
  return rows.flatMap((row) => callerOf(row, who) ?? []);
});

/** One that is not shared with them is answered like one that does not exist. */
export const openBrain = Effect.fn('access.openBrain')(function* (who: Who, id: string) {
  const [found] = UUID.test(id) ? (yield* listBrains(who, id)) : [];
  if (!found) return yield* new NotFound({ message: 'There is no such brain, or it is not shared with you.' });
  return found;
});

/** A brain of an organisation stays with it when its owner leaves. One without can never be shared. */
export const createBrain = Effect.fn('access.createBrain')(function* (who: Who, raw: BrainInput) {
  const db = yield* Database;
  const input = yield* Effect.fromResult(readAs(BrainInput)(raw));
  if ('agent' in who) return yield* new Forbidden({ message: 'An agent cannot make a brain. Ask its person to make one in the dashboard.' });
  const organization = yield* Effect.fromResult(homeOf(who, input.organization));
  const owner: Share = { principal: organization === null ? `person:${who.person.id}` : `member:${organization}:${who.person.id}`, role: 'owner' };
  return yield* db.transaction(Effect.gen(function* () {
    const row = (yield* db.one<BrainRow>(
      `insert into brains as b (id, organization, name, purpose, domains, facts, labels) values ($1, $2, $3, $4, $5, $6, $7) returning ${BRAIN}`,
      [yield* newUuid, organization, input.name, input.purpose, input.domains, input.facts, input.labels ?? null]))!;
    yield* db.run('insert into shares (brain_id, principal, role) values ($1, $2, $3)', [row.id, owner.principal, owner.role]);
    yield* db.run(
      `insert into terms (brain_id, kind, name, about, origin) select $1, * , 'seed' from unnest($2::text[], $3::text[], $4::text[])`,
      [row.id, SEED_TERMS.map((t) => t.of), SEED_TERMS.map((t) => t.name), SEED_TERMS.map((t) => t.about)]);
    return callerOf({ ...row, shares: [owner] }, who)!;
  }));
});

function homeOf({ organizations }: Identity, asked: string | undefined): Result.Result<string | null, Invalid | Forbidden> {
  if (asked === undefined && organizations.length > 1) return Result.fail(new Invalid({ message: `Say for which organisation: ${organizations.map((o) => `${o.id} (${o.name})`).join(', ')}.` }));
  if (asked !== undefined && !organizations.some((o) => o.id === asked)) return Result.fail(new Forbidden({ message: 'You are not in that organisation.' }));
  return Result.succeed(asked ?? organizations[0]?.id ?? null);
}

export const deleteBrain = Effect.fn('access.deleteBrain')(function* (id: string) {
  const db = yield* Database;
  yield* db.run('delete from brains where id = $1', [id]);
});

export const sharesOf = Effect.fn('access.sharesOf')(function* (brainId: string) {
  const db = yield* Database;
  return yield* db.all<Share>('select principal, role from shares where brain_id = $1', [brainId]);
});
export const share = Effect.fn('access.share')(function* (brainId: string, { principal, role: said }: Share) {
  const db = yield* Database;
  const role = yield* Effect.fromResult(readAs(Role)(said));
  yield* keepingAnOwner(brainId, db.run('insert into shares (brain_id, principal, role) values ($1, $2, $3) on conflict (brain_id, principal) do update set role = excluded.role', [brainId, principal, role]));
});
export const unshare = Effect.fn('access.unshare')(function* (brainId: string, principal: Share['principal']) {
  const db = yield* Database;
  yield* keepingAnOwner(brainId, db.run('delete from shares where brain_id = $1 and principal = $2', [brainId, principal]));
});

/** Two owners who remove each other at once must not leave the brain without one. */
const keepingAnOwner = Effect.fn('access.keepingAnOwner')(function* <A, E, R>(brainId: string, change: Effect.Effect<A, E, R>) {
  const db = yield* Database;
  yield* db.transaction(Effect.gen(function* () {
    yield* db.run('select 1 from brains where id = $1 for update', [brainId]);
    yield* change;
    if (!(yield* sharesOf(brainId)).some((s) => s.role === 'owner')) return yield* new AccessRefused({ code: 'conflict', message: 'Somebody has to own it. Make another person owner first.' });
  }));
});

/** What a link lets whoever holds it do, for a few minutes: fetch one original, or feed files as the one who asked for the link. */
export type Errand = { fetch: SourceId } | { feed: true };
const LINK_MINUTES = 15;
export const linkFor = Effect.fn('access.linkFor')(function* (caller: Caller, errand: Errand) {
  const db = yield* Database;
  const token = yield* newSecret;
  yield* db.run('delete from tickets where expires_at < now()');
  yield* db.run(`insert into tickets (hash, brain_id, what, expires_at) values ($1, $2, $3::jsonb, now() + interval '${LINK_MINUTES} minutes')`, [sha(token), caller.brain.id, JSON.stringify({ member: caller.member, acting: caller.acting, errand })]);
  return token;
});
export const openLink = Effect.fn('access.openLink')(function* (token: string) {
  const db = yield* Database;
  const row = yield* db.one<BrainRow & { what: { member: Member; acting?: Acting; errand: Errand } }>(`select ${BRAIN}, t.what from tickets t join brains b on b.id = t.brain_id where t.hash = $1 and t.expires_at > now()`, [sha(token)]);
  if (!row) return yield* new NotFound({ message: `This link is not valid, or is older than ${LINK_MINUTES} minutes. Ask for a new one.` });
  const caller: Caller = { brain: toBrain(row), member: row.what.member, acting: row.what.acting };
  return { caller, errand: row.what.errand };
});

/** For upkeep in the background, which nobody asked for. The colon keeps its id apart from everybody's. */
export const systemCaller = Effect.fn('access.systemCaller')(function* (id: string) {
  const db = yield* Database;
  const row = yield* db.one<BrainRow>(`select ${BRAIN} from brains b where b.id = $1`, [id]);
  if (!row) return yield* new NotFound({ message: 'This brain was deleted.' });
  const caller: Caller = { brain: toBrain(row), member: { id: 'system:upkeep', name: 'Agent Brain', role: 'editor', agent: null } };
  return caller;
});

/** Whether facts and labels are made here. `labels` is null while nobody has decided. */
export const switchesOf = Effect.fn('access.switchesOf')(function* (brainId: string) {
  const db = yield* Database;
  return (yield* db.one<{ facts: boolean; labels: boolean | null }>('select facts, labels from brains where id = $1', [brainId])) ?? { facts: false, labels: false };
});
/** A failure of what was just switched off, or on again, holds up nothing any more. */
export const turn = Effect.fn('access.turn')(function* (brainId: string, { facts, labels }: Switches) {
  const db = yield* Database;
  yield* db.run('update brains set facts = coalesce($2, facts), labels = coalesce($3, labels), failures = 0, retry_at = null, last_error = null where id = $1', [brainId, facts ?? null, labels ?? null]);
});
