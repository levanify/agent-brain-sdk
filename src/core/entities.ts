/**
 * Who is who. Rules decide what rules can: an address identifies a person, an exact name identifies a
 * thing. A model's opinion is taken only where the names agree with it. Two people who share a name are
 * never joined on that alone. Anything doubtful becomes a question for an owner, and every merge can be undone.
 */
import type { EntityRef } from '../types.js';
import type { Sql } from './db.js';
import { newId } from './feed.js';

const LEGAL = /\s+(?:pte|pty|sdn|bhd|ltd|limited|inc|incorporated|llc|llp|corp|corporation|gmbh|plc|sa|ag|bv|co)$/;
const HONORIFIC = /^(?:mr|mrs|ms|miss|dr|prof|professor|sir|the)\s+/;

/** The form names are compared in: no case, accents, punctuation, titles or legal endings. */
export function nameKey(name: string): string {
  let key = name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/&/g, ' and ').replace(/['’.]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  for (let before = ''; before !== key;) { before = key; key = key.replace(LEGAL, ''); }
  return key.replace(HONORIFIC, '') || key;
}
export const mailNameKey = (address: string): string => `@${address.trim().toLowerCase()}`;
export const mailOf = (who: string): string | null => /<\s*([^\s<>@]+@[^\s<>@]+)\s*>\s*$/.exec(who)?.[1]?.toLowerCase() ?? (/^\s*([^\s<>@]+@[^\s<>@]+)\s*$/.exec(who)?.[1]?.toLowerCase() ?? null);

/** Do two names plausibly mean the same thing? One contains the other's words, or is its initials. */
export function namesAgree(a: string, b: string): boolean {
  const [x, y] = [nameKey(a).split(' '), nameKey(b).split(' ')].sort((p, q) => p.length - q.length) as [string[], string[]];
  if (x.every((w) => y.includes(w) || (w.length === 1 && y.some((v) => v.startsWith(w))))) return true;
  return x.length === 1 && x[0]!.length > 1 && x[0] === y.map((w) => w[0]).join('');
}

/** Merged entities point at the one that stands for them. Everything reads through this map. */
export async function groups(sql: Sql, brainId: string): Promise<{ root(id: string): string; members(id: string): string[] }> {
  const { rows } = await sql.query<{ id: string; merged_into: string }>('select id, merged_into from entities where brain_id = $1 and merged_into is not null', [brainId]);
  const parent = new Map(rows.map((r) => [r.id, r.merged_into]));
  const root = (id: string) => { while (parent.has(id)) id = parent.get(id)!; return id; };
  const under = new Map<string, string[]>();
  for (const id of parent.keys()) under.set(root(id), [...(under.get(root(id)) ?? []), id]);
  return { root, members: (id) => [root(id), ...(under.get(root(id)) ?? [])] };
}

export interface Known extends EntityRef { names: string[]; mails: string[] }

/** Entities the text may be about: named in it, or sharing a word with it. The closest come first. */
export async function mentioned(sql: Sql, brainId: string, text: string, people: string[], limit: number): Promise<Known[]> {
  const flat = ` ${nameKey(text)} `;
  const mails = people.flatMap((p) => mailOf(p) ?? []).map(mailNameKey);
  const { rows } = await sql.query<{ entity_id: string; key: string }>(
    `select entity_id, key from names where brain_id = $1 and (key = any($2::text[]) or position(' ' || key || ' ' in $3) > 0 or (key not like '@%' and string_to_array(key, ' ') && $4::text[]))`,
    [brainId, mails, flat, [...new Set(flat.split(' '))].filter((w) => w.length > 3)]);
  const { root } = await groups(sql, brainId);
  const score = new Map<string, number>();
  for (const r of rows) {
    const id = root(r.entity_id);
    score.set(id, Math.max(score.get(id) ?? 0, r.key.startsWith('@') ? 3 : flat.includes(` ${r.key} `) ? 2 : 1));
  }
  return describe(sql, brainId, [...score].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([id]) => id));
}

export async function describe(sql: Sql, brainId: string, ids: string[]): Promise<Known[]> {
  if (!ids.length) return [];
  const { root, members } = await groups(sql, brainId);
  const all = [...new Set(ids.flatMap(members))];
  const rows = (await sql.query<EntityRef>('select id, type, name from entities where brain_id = $1 and id = any($2::text[])', [brainId, all])).rows;
  const names = (await sql.query<{ entity_id: string; key: string; name: string }>('select entity_id, key, name from names where brain_id = $1 and entity_id = any($2::text[]) order by name', [brainId, all])).rows;
  const byId = new Map(rows.map((r) => [r.id, r]));
  return [...new Set(ids.map(root))].flatMap((id) => {
    const e = byId.get(id);
    if (!e) return [];
    const own = names.filter((n) => root(n.entity_id) === id);
    return [{ ...e, names: [...new Set(own.filter((n) => !n.key.startsWith('@')).map((n) => n.name))].filter((n) => n !== e.name), mails: own.filter((n) => n.key.startsWith('@')).map((n) => n.name) }];
  });
}

export interface Seen { type: string; name: string; also: string[]; mail: string | null; known: Known | null; renamed: boolean }

/**
 * Find or make the entity a text speaks of. `mayRename` says whether this source has the standing to
 * give a known entity a name nothing like the ones it has.
 */
export async function resolve(sql: Sql, brainId: string, seen: Seen, sourceId: string, mayRename: (id: string) => Promise<boolean>): Promise<string> {
  const keys = [...new Set([seen.name, ...seen.also].map(nameKey).filter(Boolean))];
  const own = [seen.name, ...seen.also];
  const doubts: { id: string; reason: string }[] = [];
  let id: string | null = null;

  if (seen.mail) id = (await byKeys(sql, brainId, [mailNameKey(seen.mail)]))[0]?.id ?? null;
  const strangers = (k: Known) => seen.type === 'person' && !!seen.mail && k.mails.length > 0 && !k.mails.includes(seen.mail);

  if (!id && seen.known) {
    const k = seen.known;
    if (strangers(k)) doubts.push({ id: k.id, reason: `Same name, different address: ${k.mails.join(', ')} and ${seen.mail}.` });
    else if (own.some((n) => [k.name, ...k.names].some((m) => namesAgree(n, m)))) {
      const fresh = keys.filter((key) => ![k.name, ...k.names].some((m) => namesAgree(key, m)));
      if (!fresh.length || await mayRename(k.id)) id = k.id;
      else doubts.push({ id: k.id, reason: `A source from outside says "${k.name}" is also called "${seen.name}".` });
    } else if (await mayRename(k.id)) id = k.id;
    else doubts.push({ id: k.id, reason: `The organiser thinks "${seen.name}" is "${k.name}", but the names do not agree.` });
  }
  if (!id && !doubts.length) {
    const same = (await byKeys(sql, brainId, keys)).filter((k) => k.type === seen.type);
    const open = same.filter((k) => !strangers(k));
    for (const k of same.filter(strangers)) doubts.push({ id: k.id, reason: `Same name, different address: ${k.mails.join(', ')} and ${seen.mail}.` });
    // One match by exact full name. A first name alone, or two candidates, is not enough to go on.
    if (open.length === 1 && !doubts.length && (seen.type !== 'person' || keys.some((k) => k.includes(' ')))) id = open[0]!.id;
    else for (const k of open) doubts.push({ id: k.id, reason: `Both are called "${seen.name}".` });
  }
  if (!id) {
    id = newId('e');
    await sql.query('insert into entities (brain_id, id, type, name) values ($1, $2, $3, $4)', [brainId, id, seen.type, seen.name]);
  } else if (seen.renamed) await sql.query('update entities set name = $3 where brain_id = $1 and id = $2', [brainId, id, seen.name]);

  const names = [...own.map((n) => [nameKey(n), n]), ...(seen.mail ? [[mailNameKey(seen.mail), seen.mail]] : [])].filter(([k]) => k);
  for (const [key, name] of names) await sql.query('insert into names (brain_id, entity_id, key, name, source_id) values ($1, $2, $3, $4, $5) on conflict do nothing', [brainId, id, key, name, sourceId]);
  for (const d of doubts) if (d.id !== id) await suggestMerge(sql, brainId, id, d.id, d.reason);
  return id;
}

async function byKeys(sql: Sql, brainId: string, keys: string[]): Promise<Known[]> {
  const { rows } = await sql.query<{ entity_id: string }>('select distinct entity_id from names where brain_id = $1 and key = any($2::text[])', [brainId, keys]);
  return describe(sql, brainId, rows.map((r) => r.entity_id));
}

/** Ask once. A pair an owner has already decided on is never raised again. */
export async function suggestMerge(sql: Sql, brainId: string, x: string, y: string, reason: string): Promise<void> {
  const [a, b] = [x, y].sort() as [string, string];
  await sql.query('insert into merges (brain_id, id, a, b, reason) values ($1, $2, $3, $4, $5) on conflict (brain_id, a, b) do nothing', [brainId, newId('m'), a, b, reason]);
}

/** Join two entities under the one more is known about. Nothing moves, so undoing is one pointer. */
export async function merge(sql: Sql, brainId: string, x: string, y: string): Promise<{ kept: string; joined: string } | null> {
  const { root, members } = await groups(sql, brainId);
  const [a, b] = [root(x), root(y)];
  if (a === b) return null;
  const known = async (id: string) => (await sql.query('select 1 from claims where brain_id = $1 and (subject = any($2::text[]) or object = any($2::text[]))', [brainId, members(id)])).count;
  const [kept, joined] = (await known(a)) >= (await known(b)) ? [a, b] : [b, a];
  await sql.query('update entities set merged_into = $3 where brain_id = $1 and id = $2', [brainId, joined, kept]);
  return { kept, joined };
}
