/** Fixture loader for already normalized, unique records. No upserts, labels or versions.
 * The actual investment records go through brain.feed. Only background uses this shortcut. */
import { FeedInput, type Db } from '../../src/index.js';
import { clean, passages, sha, toVector, wordNumber, wordPrefix } from '../../src/rules/text.js';
import { trustOf } from '../../src/rules/trust.js';

export const fixtureId = (key: string) => 's_' + sha(key).slice(0, 16);
export async function bulk(db: Db, brain: string, input: Iterable<FeedInput>, domains: string[] = []) {
  const prefix = wordPrefix(brain);
  let records = [],
    parts = [],
    count = 0;
  const flush = async (rows: object[], sections: object[]) =>
    db.inBrain(brain, async (sql) => {
      const payload = JSON.stringify(rows);
      await sql.query(
        `insert into sources (brain_id,id,key,kind,title,author,people,sent_to,copied_to,thread,at,text,text_hash,trust,terms,length)
      select $1,id,key,kind,title,author,people,recipients,cc,thread,at,body,hash,trust,strip(terms::tsvector),len
      from jsonb_to_recordset($2) x(id text,key text,kind text,title text,author text,people text[],recipients text[],cc text[],
      thread text,at timestamptz,body text,hash text,trust smallint,terms text,len int)`,
        [brain, payload],
      );
      await sql.query(
        `insert into source_words (brain_id,source_id,words,counts)
      select $1,id,words,decode(counts,'hex') from jsonb_to_recordset($2) x(id text,words int[],counts text)`,
        [brain, payload],
      );
      await sql.query(
        `insert into passages (brain_id,source_id,n,id,heading,text,terms,length)
      select $1,id,n,id||'#'||n,heading,body,terms::tsvector,len
      from jsonb_to_recordset($2) x(id text,n int,heading text,body text,terms text,len int)`,
        [brain, JSON.stringify(sections)],
      );
      await sql.query(
        `insert into attachments (brain_id,parent_id,child_id,name,brought)
      select $1,parent,id,title,true from jsonb_to_recordset($2) x(parent text,id text,title text) where parent is not null`,
        [brain, payload],
      );
    });
  for (const raw of input) {
    const d = FeedInput.parse(raw);
    const id = fixtureId(d.key),
      people = [...new Set([...(d.author ? [d.author] : []), ...d.to, ...d.cc, ...d.people])];
    const body = clean(d.text, Infinity),
      cut = passages(body);
    if (!cut.length || cut.length > 60) throw new Error('Bulk fixture requires 1 to 60 passages ' + d.key);
    const indexed = cut.map((p) => [d.title, '', p.heading, people.join(' '), p.text].join('\n'));
    const whole = toVector(prefix, indexed.join('\n'), Infinity);
    for (const p of cut) {
      const v = cut.length === 1 ? whole : toVector(prefix, indexed[p.n]!);
      parts.push({ id, n: p.n, heading: p.heading, body: p.text, terms: v.vector, len: v.length });
    }
    records.push({
      id,
      key: d.key,
      title: d.title,
      kind: d.kind,
      author: d.author,
      people,
      recipients: d.to,
      cc: d.cc,
      thread: d.thread[0] ? 'mail:' + d.thread[0] : undefined,
      at: d.at ?? new Date('2024-01-01'),
      body,
      hash: sha(body),
      parent: d.attachedTo && fixtureId(d.attachedTo),
      trust: trustOf(d, domains),
      terms: whole.vector,
      len: whole.length,
      words: [...whole.counts.keys()].map(wordNumber),
      counts: Buffer.from([...whole.counts.values()]).toString('hex'),
    });
    count++;
    if (records.length === 400 || parts.length >= 800) {
      await flush(records, parts);
      records = [];
      parts = [];
      if (count % 4000 === 0) console.error(count, 'loaded');
    }
  }
  if (records.length) await flush(records, parts);
  return count;
}
