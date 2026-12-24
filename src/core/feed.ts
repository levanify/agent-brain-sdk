/** Taking things in and letting go of them. No model is involved: what is fed can be found at once. */
import { createHash, randomBytes } from 'node:crypto';
import { BrainError, FeedInput, MAX_SOURCE_CHARS, TRUST, type FeedResult } from '../types.js';
import type { Sql } from './db.js';
import { clean, oneLine, passages, toVector } from './text.js';

/** A message id is the same in everyone's mailbox, so two people feeding one email feed it once. Agents write it with or without its angle brackets. */
export const mailKey = (messageId: string): string => `mail:${messageId.trim().replace(/^<|>$/g, '')}`;
export const sameKey = (key: string): string => key.trim().replace(/^mail:(.+)$/i, (_, id: string) => mailKey(id));
export const newId = (prefix: string): string => `${prefix}_${randomBytes(8).toString('hex')}`;
export const sha = (text: string): string => createHash('sha256').update(text).digest('hex');
/** Keeps each brain's words apart inside the shared index. */
export const wordPrefix = (brainId: string): string => brainId.replaceAll('-', '').slice(0, 12);

/** The domain of the real address. A display name can say anything, so with `Name <address>` only the last bracket counts. */
export function domainOf(who: string | undefined): string | null {
  const address = who?.includes('<') ? who.slice(who.lastIndexOf('<') + 1) : who;
  return /^\s*[^\s@<>]+@([a-z0-9.-]+\.[a-z0-9-]+)\s*>?\s*$/i.exec(address ?? '')?.[1]?.toLowerCase() ?? null;
}

/**
 * Outside or inside, judged by the address it came from. When a brain knows its own domains, mail
 * without a readable address counts as outside: not knowing is no reason to trust.
 */
export function trustOf(input: { kind: string; author?: string | undefined; external: boolean }, domains: string[]): number {
  if (input.external || input.kind === 'web') return TRUST.external;
  if (!domains.length) return TRUST.internal;
  const from = domainOf(input.author);
  if (!from) return input.kind === 'email' ? TRUST.external : TRUST.internal;
  return domains.some((d) => from === d || from.endsWith(`.${d}`)) ? TRUST.internal : TRUST.external;
}

export async function feed(sql: Sql, ctx: { brainId: string; memberId: string | null; domains: string[] }, raw: FeedInput): Promise<FeedResult> {
  const input = FeedInput.parse(raw);
  input.key = sameKey(input.key);
  const text = clean(input.text, MAX_SOURCE_CHARS);
  if (!text) throw new BrainError('invalid', 'Nothing was left after cleaning the text.');
  const { brainId } = ctx;
  // One feed at a time per key, so two people feeding the same email at once feed it once.
  await sql.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [`${brainId}:${input.key}`]);
  if ((await sql.query('select 1 from tombstones where brain_id = $1 and key_hash = $2', [brainId, sha(input.key)])).count) return { id: '', status: 'erased' };

  const hash = sha(text);
  // The same file from two places is one source. Two emails never are: "Approved." may come from two people.
  const same = (await sql.query<{ id: string }>(
    `select id from sources where brain_id = $1 and replaced_by is null and text_hash = $2 and (key = $3 or (title = $4 and not (key like 'mail:%' and $3 like 'mail:%'))) order by (key = $3) desc limit 1`,
    [brainId, hash, input.key, input.title])).rows[0];
  if (same) return { id: same.id, status: 'unchanged' };

  const old = (await sql.query<{ id: string; version: number }>(`select id, version from sources where brain_id = $1 and key = $2 and replaced_by is null`, [brainId, input.key])).rows[0];
  const id = newId('s');
  const line = (s: string) => oneLine(clean(s, 300));
  const title = line(input.title);
  const people = [...new Set([input.author, ...input.people].flatMap((p) => (p ? [line(p)] : [])))];
  await sql.query(
    `insert into sources (brain_id, id, key, version, kind, title, author, people, at, url, text, text_hash, trust, why, fed_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
    [brainId, id, input.key, (old?.version ?? 0) + 1, input.kind, title, input.author ? line(input.author) : null, people, input.at ?? new Date(), input.url ?? null, text, hash, trustOf(input, ctx.domains), clean(input.why, 500), ctx.memberId]);
  if (old) {
    // The old version stays readable as history, but answers come from the new one.
    await sql.query('update sources set replaced_by = $3, terms = null, length = null where brain_id = $1 and id = $2', [brainId, old.id, id]);
    await sql.query('delete from passages where brain_id = $1 and source_id = $2', [brainId, old.id]);
  }
  const prefix = wordPrefix(brainId);
  const searched: string[] = [];
  for (const p of passages(text)) {
    // Title, headings and people are searched along with the words, so "Mei's email about cranes" finds it.
    searched.push([title, p.heading, people.join(' '), p.text].join('\n'));
    const { vector, length } = toVector(prefix, searched.at(-1)!);
    await sql.query('insert into passages (brain_id, source_id, n, id, heading, text, terms, length) values ($1, $2, $3, $4, $5, $6, $7::tsvector, $8)',
      [brainId, id, p.n, `${id}#${p.n}`, p.heading, p.text, vector, length]);
  }
  const whole = toVector(prefix, searched.join('\n'), Infinity);
  await sql.query('update sources set terms = $3::tsvector, length = $4 where brain_id = $1 and id = $2', [brainId, id, whole.vector, whole.length]);
  return { id, status: old ? 'updated' : 'added' };
}

/**
 * Remove a source and everything that rests on it alone: its text, every version, claims with no other
 * evidence, entities nothing speaks of any more. Skills built on it stop being served.
 */
export async function erase(sql: Sql, brainId: string, id: string): Promise<{ sources: string[]; claims: string[]; skills: string[] }> {
  const ids = (await sql.query<{ id: string; key: string }>(
    'select id, key from sources where brain_id = $1 and key = (select key from sources where brain_id = $1 and id = $2)', [brainId, id])).rows;
  if (!ids.length) throw new BrainError('not_found', `There is no source ${id}.`);
  const sources = ids.map((r) => r.id);
  await sql.query('insert into tombstones (brain_id, key_hash) values ($1, $2) on conflict do nothing', [brainId, sha(ids[0]!.key)]);
  const skills = (await sql.query<{ id: string }>(
    `update skills set status = 'suspended', reason = 'A source it was built on was erased.' where brain_id = $1 and sources && $2::text[] and status in ('proposed', 'approved') returning id`, [brainId, sources])).rows.map((r) => r.id);
  await sql.query('delete from sources where brain_id = $1 and id = any($2::text[])', [brainId, sources]);
  const claims = await dropUnsupported(sql, brainId);
  return { sources, claims, skills };
}

/** Claims with no evidence left, then entities with no claims left. */
export async function dropUnsupported(sql: Sql, brainId: string): Promise<string[]> {
  const gone = (await sql.query<{ id: string }>(
    `delete from claims c where brain_id = $1 and not exists (select 1 from evidence e where e.brain_id = c.brain_id and e.claim_id = c.id) returning id`, [brainId])).rows.map((r) => r.id);
  if (gone.length) {
    // What an erased claim had replaced or disputed stands on its own again.
    await sql.query(`update claims set status = 'current', valid_until = null, replaced_by = null where brain_id = $1 and replaced_by = any($2::text[])`, [brainId, gone]);
    await sql.query(`update claims set status = 'current', disputes = null where brain_id = $1 and disputes = any($2::text[])`, [brainId, gone]);
  }
  // Names learned from sources that are gone go too, unless the entity still has claims to hang them on.
  await sql.query(
    `delete from entities e where brain_id = $1
       and not exists (select 1 from claims c where c.brain_id = e.brain_id and (c.subject = e.id or c.object = e.id))
       and not exists (select 1 from entities m where m.brain_id = e.brain_id and m.merged_into = e.id)`, [brainId]);
  return gone;
}
