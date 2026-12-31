/**
 * Load EnterpriseRAG-Bench (512,000 documents) into a brain on a Postgres server.
 *   tsx evals/enterprise/load.ts init <db>                      makes the brain and drops the indexes
 *   tsx evals/enterprise/load.ts shard <db> <docs.jsonl>        run several at once, one per file
 *   tsx evals/enterprise/load.ts finish <db>                    puts the indexes back
 * Feeding one by one would take hours, so this copies rows in bulk. Cleaning, cutting and word
 * handling are the brain's own functions, so the rows are the ones `feed` would write.
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createReadStream } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import type { Writable } from 'node:stream';
import { createBrain, openDb } from '../../src/index.js';
import { bench } from '../bench.js';
import { clean, oneLine, passages, sha, toVector, wordNumber, wordPrefix } from '../../src/rules/text.js';

const [step, url = '', file = ''] = process.argv.slice(2);
const state = new URL('brain.local.json', import.meta.url);
const KIND: Record<string, string> = { slack: 'chat', gmail: 'email', fireflies: 'meeting' };
/** Most emails and some other documents were published as program text, some of it twice over: a quoted list, with \\n for a new line. */
const unescape = (t: string) => t.replace(/\\([ntr'"\\])/g, (_, c: string) => ({ n: '\n', t: '\t', r: '' })[c] ?? c);
const readable = (t: string) => {
  if (/^\[['"][^]*['"]\]$/.test(t.trim())) t = [...t.matchAll(/'((?:[^'\\]|\\[^])*)'|"((?:[^"\\]|\\[^])*)"/g)].map((m) => unescape(m[1] ?? m[2]!)).join('\n\n');
  return t.split('\\n').length > t.split('\n').length ? unescape(t) : t;
};
/** Emails and meetings say when they happened. The rest do not, so they get the day they were loaded. */
const said = (text: string) => {
  const m = /^\W*date\s*:\s*(.{8,40})/im.exec(text.slice(0, 3000))?.[1];
  const iso = m && /\d{4}-\d\d-\d\d(T[\d:]+(Z|[+-]\d\d:\d\d))?/.exec(m)?.[0];
  const t = Date.parse(iso ?? m?.replace(/^\w+,\s*/, '').replace(/([+-]\d{4}).*$/, '$1') ?? '');
  return Number.isNaN(t) || t < Date.UTC(2015) || t > Date.UTC(2035) ? null : new Date(t).toISOString();
};
const db = await openDb(url);

if (step === 'init') {
  const made = await createBrain(db, bench, { name: 'Redwood Inference' });
  await writeFile(state, JSON.stringify(made));
  await db.admin.query('alter table passages drop constraint passages_brain_id_source_id_fkey');
  await db.admin.query('alter table source_words drop constraint source_words_brain_id_source_id_fkey');
  await db.admin.query('drop index sources_terms, passages_brain_id_source_id_n_idx');
} else if (step === 'shard') {
  const brain = (JSON.parse(await readFile(state, 'utf8')) as { brain: { id: string } }).brain.id;
  const prefix = wordPrefix(brain);
  const copy = (into: string) => {
    const p = spawn('docker', ['exec', '-i', 'agent-brain-bench', 'psql', '-q', url.replace(/@[^/]*/, '@localhost'), '-c', `copy ${into} from stdin`], { stdio: ['pipe', 'inherit', 'inherit'] });
    return { in: p.stdin, done: once(p, 'close').then(([code]) => { if (code) throw new Error(`Copying into ${into} failed. Nothing from this file was loaded.`); }) };
  };
  const sources = copy('sources (brain_id, id, key, kind, title, at, text, text_hash, trust, organised_at, terms, length)');
  const counted = copy('source_words (brain_id, source_id, words, counts)');
  const parts = copy('passages (brain_id, source_id, n, id, heading, text, terms, length)');
  const esc = (v: string | number) => String(v).replace(/[\\\n\t\r]/g, (c) => ({ '\\': '\\\\', '\n': '\\n', '\t': '\\t', '\r': '\\r' })[c]!);
  const put = async (to: Writable, row: (string | number)[]) => { if (!to.write(`${row.map(esc).join('\t')}\n`)) await once(to, 'drain'); };
  const now = new Date().toISOString();
  const seen = new Set<string>(); // the dataset repeats four ids
  for await (const line of createInterface({ input: createReadStream(file) })) {
    const d = JSON.parse(line) as { doc_id: string; source_type: string; title: string; content: string };
    const text = clean(readable(d.content ?? ''), 400_000);
    if (!text || seen.has(d.doc_id)) continue;
    seen.add(d.doc_id);
    const id = `s_${d.doc_id.slice(5)}`;
    const title = oneLine(clean(d.title ?? '', 300)) || d.source_type;
    const searched: string[] = [];
    for (const p of passages(text)) {
      searched.push([title, p.heading, '', p.text].join('\n'));
      const { vector, length } = toVector(prefix, searched.at(-1)!);
      await put(parts.in, [brain, id, p.n, `${id}#${p.n}`, p.heading, p.text, vector, length]);
    }
    const whole = toVector(prefix, searched.join('\n'), Infinity);
    await put(sources.in, [brain, id, `bench:${d.doc_id}`, KIND[d.source_type] ?? 'document', title, (KIND[d.source_type] && said(text)) || now, text, sha(text), 2, now, whole.vector, whole.length]);
    await put(counted.in, [brain, id, `{${[...whole.counts.keys()].map(wordNumber).join(',')}}`, `\\x${Buffer.from([...whole.counts.values()]).toString('hex')}`]);
  }
  sources.in.end(); parts.in.end(); counted.in.end();
  await Promise.all([sources.done, parts.done, counted.done]);
} else {
  await db.admin.query('create index sources_terms on sources using gin (terms)');
  await db.admin.query('create index passages_brain_id_source_id_n_idx on passages (brain_id, source_id, n)');
  await db.admin.query('vacuum analyze source_words'); await db.admin.query('vacuum analyze passages'); await db.admin.query('vacuum analyze sources');
}
await db.close();
