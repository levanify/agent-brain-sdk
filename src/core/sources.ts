/** Reading back what was fed. */
import { trustName, type Attached, type DatedBy, type Source, type SourceId, type SourceKind, type Trust, type Outline } from '../types.js';
import { nameOf } from './audit.js';
import { written } from './dates.js';
import type { BrainSql } from './db.js';
import { sameKey } from './feed.js';
import { sha } from './text.js';

export interface SourceRow {
  read_warning: string | null; metadata: Source['metadata']; thread: string | null;
  id: SourceId; key: string; kind: SourceKind; title: string; author: string | null; people: string[]; sent_to: string[]; copied_to: string[]; at: Date; dated_by: DatedBy; url: string | null; trust: Trust; why: string; version: number;
  replaced_by: SourceId | null; fed_by: string | null; fed_by_name: string | null; fed_at: Date; organised: boolean;
  file_name: string | null; media_type: string | null; file_size: string | number | null; stored: boolean; unread: string | null; to_read: boolean; to_screen: boolean;
}
export const COLUMNS = `id, read_warning, metadata, thread, key, kind, title, author, people, sent_to, copied_to, at, dated_by, url, trust, why, version, replaced_by, fed_by, ${nameOf('fed_by')} as fed_by_name, fed_at, organised_at is not null as organised, file_name, media_type, file_size, stored, unread, to_read, to_screen`;
export const toSource = (r: SourceRow): Source => ({
  readWarning: r.read_warning, metadata: r.metadata, thread: r.thread, id: r.id, key: r.key, kind: r.kind, title: r.title, author: r.author, people: r.people, to: r.sent_to, cc: r.copied_to, at: r.dated_by === 'added' ? null : r.at.toISOString(), datedBy: r.dated_by, url: r.url, trust: trustName(r.trust), why: r.why, version: r.version,
  replacedBy: r.replaced_by, fedBy: r.fed_by, fedByName: r.fed_by_name, fedAt: r.fed_at.toISOString(), organised: r.organised,
  file: r.stored && r.file_name ? { name: r.file_name, type: r.media_type!, size: Number(r.file_size) } : null, unread: r.unread, waiting: r.to_screen ? 'screening' : r.to_read ? 'reading' : null,
});

export async function latestSources(sql: BrainSql, limit: number): Promise<Source[]> {
  return (await sql.query<SourceRow>(`select ${COLUMNS} from sources where brain_id = $1 and replaced_by is null and not to_screen order by at desc, id limit $2`, [sql.brainId, limit])).rows.map(toSource);
}

/** One source with its text, whether or not a newer version took its place. */
export async function readSource(sql: BrainSql, id: SourceId): Promise<{ source: Source; text: string } | null> {
  const row = (await sql.query<SourceRow & { text: string; previous_id: SourceId | null }>(`select ${COLUMNS}, text,
    (select p.id from sources p where p.brain_id = $1 and p.replaced_by = $2 and not p.to_screen limit 1) as previous_id from sources where brain_id = $1 and id = $2`, [sql.brainId, id])).rows[0];
  return row ? { source: { ...toSource(row), previousId: row.previous_id }, text: row.text } : null;
}

/** Which of these keys need not be fed: they are here, or were erased on purpose. */
export async function knownKeys(sql: BrainSql, keys: string[]): Promise<string[]> {
  const own = keys.map(sameKey);
  const have = new Set((await sql.query<{ key: string }>('select key from sources where brain_id = $1 and key = any($2::text[]) and replaced_by is null', [sql.brainId, own])).rows.map((r) => r.key));
  const erased = new Set((await sql.query<{ key_hash: string }>('select key_hash from tombstones where brain_id = $1 and key_hash = any($2::text[])', [sql.brainId, own.map(sha)])).rows.map((r) => r.key_hash));
  return keys.filter((key) => have.has(sameKey(key)) || erased.has(sha(sameKey(key))));
}

/** A line for each, oldest first. */
export async function attached(sql: BrainSql, ids: SourceId[]): Promise<Attached[]> {
  if (!ids.length) return [];
  const { rows } = await sql.query<{ id: SourceId; name: string | null; title: string; kind: SourceKind; unread: string | null; at: Date | null }>(
    `select id, coalesce(file_name, title) as name, title, kind, unread, ${written('s')} as at from sources s where brain_id = $1 and id = any($2::text[]) order by s.at, id`, [sql.brainId, ids]);
  return rows.map((r) => ({ ...r, name: r.name ?? r.title, at: r.at?.toISOString() ?? null }));
}
/** The sections of those of these that have at least so many parts. What a word search cannot find, someone who reads the headings can. */
export async function outlines(sql: BrainSql, ids: SourceId[], least: number): Promise<Outline[]> {
  const { rows } = await sql.query<{ id: SourceId; title: string; n: number; heading: string }>(
    'select s.id, s.title, p.n, p.heading from passages p join sources s on s.brain_id = p.brain_id and s.id = p.source_id where p.brain_id = $1 and p.source_id = any($2::text[]) order by s.id, p.n', [sql.brainId, ids]);
  return [...Map.groupBy(rows, (r) => r.id).values()].filter((all) => all.length >= least).map((all) => ({
    id: all[0]!.id, title: all[0]!.title, parts: all.length,
    sections: all.filter((r, i) => r.heading && r.heading !== all[i - 1]?.heading).map((r) => ({ n: r.n, name: r.heading.split(' > ').at(-1)! })),
  })).filter((o) => o.sections.length > 1);
}

/** The latest of these, a line for each. */
export async function latestOf(sql: BrainSql, ids: SourceId[], limit: number): Promise<Attached[]> {
  const { rows } = await sql.query<{ id: SourceId }>(`select id from sources s where brain_id = $1 and id = any($2::text[]) and replaced_by is null order by ${written('s')} desc nulls last, id limit $3`, [sql.brainId, ids, limit]);
  return (await attached(sql, rows.map((r) => r.id))).reverse();
}
const MOST_AROUND = 200;
/** What a source brought along, what it came with, and the rest of its conversation. */
export async function around(sql: BrainSql, id: SourceId): Promise<{ inside: Attached[]; cameWith: Attached[]; conversation: Attached[] }> {
  const ids = async (query: string) => attached(sql, (await sql.query<{ id: SourceId }>(`${query} limit ${MOST_AROUND}`, [sql.brainId, id])).rows.map((r) => r.id));
  return {
    inside: await ids('select a.child_id as id from attachments a join sources s on s.brain_id = a.brain_id and s.id = a.child_id where a.brain_id = $1 and a.parent_id = $2 and s.replaced_by is null and not s.to_screen'),
    cameWith: await ids('select a.parent_id as id from attachments a join sources s on s.brain_id = a.brain_id and s.id = a.parent_id where a.brain_id = $1 and a.child_id = $2 and s.replaced_by is null and not s.to_screen'),
    conversation: await ids('select id from sources where brain_id = $1 and id <> $2 and replaced_by is null and not to_screen and thread = (select thread from sources where brain_id = $1 and id = $2) order by at'),
  };
}
