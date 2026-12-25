/** Reading back what was fed. */
import { trustName, type Source, type SourceId, type SourceKind, type Trust } from '../types.js';
import { nameOf } from './audit.js';
import type { BrainSql } from './db.js';
import { sameKey } from './feed.js';
import { sha } from './text.js';

interface SourceRow {
  id: SourceId; key: string; kind: SourceKind; title: string; author: string | null; people: string[]; sent_to: string[]; copied_to: string[]; at: Date; url: string | null; trust: Trust; why: string; version: number;
  replaced_by: SourceId | null; fed_by: string | null; fed_by_name: string | null; fed_at: Date; organised: boolean;
}
const COLUMNS = `id, key, kind, title, author, people, sent_to, copied_to, at, url, trust, why, version, replaced_by, fed_by, ${nameOf('fed_by')} as fed_by_name, fed_at, organised_at is not null as organised`;
const toSource = (r: SourceRow): Source => ({
  id: r.id, key: r.key, kind: r.kind, title: r.title, author: r.author, people: r.people, to: r.sent_to, cc: r.copied_to, at: r.at.toISOString(), url: r.url, trust: trustName(r.trust), why: r.why, version: r.version,
  replacedBy: r.replaced_by, fedBy: r.fed_by, fedByName: r.fed_by_name, fedAt: r.fed_at.toISOString(), organised: r.organised,
});

export async function latestSources(sql: BrainSql, limit: number): Promise<Source[]> {
  return (await sql.query<SourceRow>(`select ${COLUMNS} from sources where brain_id = $1 and replaced_by is null order by at desc, id limit $2`, [sql.brainId, limit])).rows.map(toSource);
}

/** One source with its text, whether or not a newer version took its place. */
export async function readSource(sql: BrainSql, id: SourceId): Promise<{ source: Source; text: string } | null> {
  const row = (await sql.query<SourceRow & { text: string }>(`select ${COLUMNS}, text from sources where brain_id = $1 and id = $2`, [sql.brainId, id])).rows[0];
  return row ? { source: toSource(row), text: row.text } : null;
}

/** Which of these keys need not be fed: they are here, or were erased on purpose. */
export async function knownKeys(sql: BrainSql, keys: string[]): Promise<string[]> {
  const own = keys.map(sameKey);
  const have = new Set((await sql.query<{ key: string }>('select key from sources where brain_id = $1 and key = any($2::text[]) and replaced_by is null', [sql.brainId, own])).rows.map((r) => r.key));
  const erased = new Set((await sql.query<{ key_hash: string }>('select key_hash from tombstones where brain_id = $1 and key_hash = any($2::text[])', [sql.brainId, own.map(sha)])).rows.map((r) => r.key_hash));
  return keys.filter((key) => have.has(sameKey(key)) || erased.has(sha(sameKey(key))));
}
