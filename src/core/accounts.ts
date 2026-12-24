/**
 * Brains, the people who belong to them, and the keys their agents use. A key opens one brain as one
 * person, so whatever is fed, corrected or approved carries a name. Only a hash of a key is kept.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { BrainError, BrainInput, type Brain, type Role } from '../types.js';
import type { Db, Sql } from './db.js';
import { sha } from './text.js';
import { SEED_TERMS } from './schema.js';

export interface Member { id: string; name: string; role: Role }
/** Who is asking, and about which brain. Everything past the front door takes one of these. */
export interface Caller { brain: Brain; member: Member }

interface BrainRow { id: string; slug: string; name: string; purpose: string; domains: string[]; created_at: Date }
const toBrain = (r: BrainRow): Brain => ({ id: r.id, slug: r.slug, name: r.name, purpose: r.purpose, domains: r.domains, createdAt: r.created_at.toISOString() });
const BRAIN = 'b.id, b.slug, b.name, b.purpose, b.domains, b.created_at';

/** The brain, its first words and its owner are made together, or not at all: a brain without an owner could never be opened. */
export async function createBrain(db: Db, raw: BrainInput, ownerName: string): Promise<{ brain: Brain; member: Member; key: string }> {
  const input = BrainInput.parse(raw);
  return db.adminTx(async (sql) => {
    const { rows } = await sql.query<BrainRow>(
      `insert into brains as b (id, slug, name, purpose, domains) values ($1, $2, $3, $4, $5) on conflict (slug) do nothing returning ${BRAIN}`,
      [randomUUID(), input.slug, input.name, input.purpose, input.domains]);
    if (!rows[0]) throw new BrainError('conflict', `There is already a brain called "${input.slug}".`);
    const brain = toBrain(rows[0]);
    await sql.query(
      `insert into terms (brain_id, kind, name, about, origin) select $1, * , 'seed' from unnest($2::text[], $3::text[], $4::text[])`,
      [brain.id, SEED_TERMS.map((t) => t.of), SEED_TERMS.map((t) => t.name), SEED_TERMS.map((t) => t.about)]);
    return { brain, ...await insertMember(sql, brain.id, ownerName, 'owner') };
  });
}

export const addMember = (db: Db, brainId: string, name: string, role: Role): Promise<{ member: Member; key: string }> => db.adminTx((sql) => insertMember(sql, brainId, name, role));

async function insertMember(sql: Sql, brainId: string, name: string, role: Role): Promise<{ member: Member; key: string }> {
  const member: Member = { id: randomUUID(), name: name.trim().slice(0, 100), role };
  if (!member.name) throw new BrainError('invalid', 'A member needs a name.');
  await sql.query('insert into members (id, brain_id, name, role) values ($1, $2, $3, $4)', [member.id, brainId, member.name, role]);
  return { member, key: await insertKey(sql, member.id, 'first key') };
}

export const addKey = (db: Db, memberId: string, label: string): Promise<string> => insertKey(db.admin, memberId, label);

/** The key is shown once and cannot be read back. */
async function insertKey(sql: Sql, memberId: string, label: string): Promise<string> {
  const key = `ab_${randomBytes(32).toString('base64url')}`;
  await sql.query('insert into keys (hash, member_id, label) values ($1, $2, $3)', [sha(key), memberId, label.trim().slice(0, 100) || 'key']);
  return key;
}

/** Closes every key they hold. What they fed stays, still under their name. */
export async function removeMember(db: Db, brainId: string, memberId: string): Promise<void> {
  await db.adminTx(async (sql) => {
    // Two owners removing each other at once must not leave the brain without one.
    await sql.query('select 1 from brains where id = $1 for update', [brainId]);
    const owners = await sql.query<{ id: string }>(`select id from members where brain_id = $1 and role = 'owner' and removed_at is null`, [brainId]);
    if (owners.rows.length === 1 && owners.rows[0]!.id === memberId) throw new BrainError('conflict', 'A brain needs at least one owner. Add another first.');
    const { count } = await sql.query('update members set removed_at = now() where id = $1 and brain_id = $2 and removed_at is null returning id', [memberId, brainId]);
    if (!count) throw new BrainError('not_found', 'There is no such member.');
    await sql.query('delete from keys where member_id = $1', [memberId]);
  });
}

export async function listMembers(db: Db, brainId: string): Promise<(Member & { lastSeenAt: string | null })[]> {
  const { rows } = await db.admin.query<{ id: string; name: string; role: Role; seen: Date | null }>(
    `select m.id, m.name, m.role, max(k.last_used_at) as seen from members m left join keys k on k.member_id = m.id
      where m.brain_id = $1 and m.removed_at is null group by m.id order by min(m.created_at)`, [brainId]);
  return rows.map((r) => ({ id: r.id, name: r.name, role: r.role, lastSeenAt: r.seen?.toISOString() ?? null }));
}

export async function authenticate(db: Db, key: string | undefined): Promise<Caller> {
  const row = key && (await db.admin.query<BrainRow & { hash: string; member_id: string; member_name: string; role: Role; stale: boolean }>(
    `select ${BRAIN}, k.hash, m.id as member_id, m.name as member_name, m.role, (k.last_used_at is null or k.last_used_at < now() - interval '5 minutes') as stale
       from keys k join members m on m.id = k.member_id join brains b on b.id = m.brain_id where k.hash = $1 and m.removed_at is null`, [sha(key)])).rows[0];
  if (!row) throw new BrainError('unauthorized', 'This key is not valid. Ask an owner of the brain for a new one.');
  if (row.stale) await db.admin.query('update keys set last_used_at = now() where hash = $1', [row.hash]);
  return { brain: toBrain(row), member: { id: row.member_id, name: row.member_name, role: row.role } };
}

/** For the CLI and embedded use, where whoever can open the database already owns it. */
export async function callerFor(db: Db, slug: string): Promise<Caller> {
  const row = (await db.admin.query<BrainRow & { member_id: string; member_name: string }>(
    `select ${BRAIN}, m.id as member_id, m.name as member_name from brains b join members m on m.brain_id = b.id and m.role = 'owner' and m.removed_at is null
      where b.slug = $1 order by m.created_at limit 1`, [slug])).rows[0];
  if (!row) throw new BrainError('not_found', `There is no brain called "${slug}".`);
  return { brain: toBrain(row), member: { id: row.member_id, name: row.member_name, role: 'owner' } };
}
