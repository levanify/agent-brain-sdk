/** Compare two complete sets of answer marks, or replay scores from results.json. */
import { readFile } from 'node:fs/promises';
import { delta } from '../scorecard/metrics.js';

interface Item { question_id: string; question_type: string; answer_facts: string[] }
interface Mark { question_id: string; aligned: boolean; facts: boolean[] }
const [file, part, left, right] = process.argv.slice(2);
if (!file || (part !== 'dev' && part !== 'test') || !left || !right)
  throw new Error('compare.ts questions.jsonl dev|test BEFORE AFTER (marks JSONL files or names in results.json)');
const jsonl = async <T>(path: string) => (await readFile(path, 'utf8')).trim().split('\n').map(line => JSON.parse(line) as T);
const ids = (JSON.parse(await readFile(new URL('split.json', import.meta.url), 'utf8')) as Record<string, string[]>)[part]!;
const questions = new Map((await jsonl<Item>(file)).map(q => [q.question_id, q]));
async function scores(path: string) {
  const values = new Map<string, number>();
  if (path.endsWith('.jsonl')) {
    for (const m of await jsonl<Mark>(path)) {
      const id = m.question_id;
      if (values.has(id) || !Array.isArray(m.facts) || m.facts.length !== questions.get(id)?.answer_facts.length ||
        m.facts.some(f => typeof f !== 'boolean') || typeof m.aligned !== 'boolean') throw new Error('Invalid mark for ' + id);
      values.set(id, m.aligned ? (m.facts.length ? m.facts.filter(Boolean).length / m.facts.length : 1) : 0);
    }
  } else {
    const saved = JSON.parse(await readFile(new URL('results.json', import.meta.url), 'utf8')) as Record<string, Record<string, Record<string, number>>>;
    const archive = saved[part === 'dev' ? 'tuning' : 'heldOut']!;
    if (!Object.hasOwn(archive, path)) throw new Error('Choose from ' + Object.keys(archive).join(', '));
    for (const [id, score] of Object.entries(archive[path]!)) values.set(id, score);
  }
  if (ids.length !== values.size || ids.some(id => !Number.isFinite(values.get(id)))) throw new Error('Expected the full ' + part + ' split in ' + path);
  return values;
}
const a = await scores(left), b = await scores(right);
const pairs = ids.map(id => ({ id, group: id, kind: questions.get(id)!.question_type, a: { score: a.get(id)! }, b: { score: b.get(id)! } }));
console.table({ total: delta(pairs, 'score'), ...Object.fromEntries([...Map.groupBy(pairs, p => p.kind)].map(([k, group]) => [k, delta(group, 'score')])) });
for (const p of pairs) if (p.a.score !== p.b.score) console.log(p.id, p.kind, p.a.score, '→', p.b.score);
