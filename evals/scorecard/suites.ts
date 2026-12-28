import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { readFileAs, type FeedInput } from '../../src/index.js';

export type Split = 'dev' | 'test';
export interface Question { id: string; kind: string; query: string; gold: string[]; group?: string }
export interface Suite { docs: FeedInput[]; questions: Question[] }
export const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const read = (file: string | URL) => readFile(file, 'utf8');
const lines = async (file: string) => (await read(file)).trim().split(/\r?\n/);
const ordered = (qs: Question[]) => qs.sort((a, b) => hash(a.id).localeCompare(hash(b.id)));

export async function multi(folder: string, split: Split): Promise<Suite> {
  type Article = { title: string; source: string; published_at: string; url: string; body: string };
  type Item = { query: string; question_type: string; evidence_list: { url: string }[] };
  const articles = JSON.parse(await read(folder + '/corpus.json')) as Article[];
  const items = JSON.parse(await read(folder + '/MultiHopRAG.json')) as Item[];
  if (articles.length !== 609 || items.length !== 2556) throw new Error('Unexpected MultiHop-RAG release');
  const keys = new Map(articles.map((a, i) => [a.url, 'news-' + i]));
  const docs = articles.map(a => ({ key: keys.get(a.url)!, title: a.title, at: a.published_at,
    text: [a.title, a.source, a.published_at, a.body].join('\n') }));
  const all = items.map(({ query, question_type: kind, evidence_list }) => ({
    id: hash(query).slice(0, 16), kind, query, gold: [...new Set(evidence_list.map(e => keys.get(e.url)!))],
  }));
  const questions = [...Map.groupBy(all, q => q.kind).values()].flatMap(group =>
    split === 'dev' ? ordered(group).slice(0, 40) : ordered(group).slice(40));
  return { docs, questions };
}

export async function scifact(folder: string, split: Split): Promise<Suite> {
  const docs = (await lines(folder + '/corpus.jsonl')).map(line => {
    const { _id: key, title, text } = JSON.parse(line) as { _id: string; title: string; text: string };
    return { key, title: title.slice(0, 300), text: title + '\n' + text };
  });
  const queries = new Map((await lines(folder + '/queries.jsonl')).map(line => {
    const { _id: key, text } = JSON.parse(line) as { _id: string; text: string };
    return [key, text];
  }));
  const gold = new Map<string, Set<string>>();
  for (const line of (await lines(folder + '/qrels/' + (split === 'dev' ? 'train' : 'test') + '.tsv')).slice(1)) {
    const [id, doc, score] = line.split('\t');
    if (!doc || !id || Number(score) !== 1) throw new Error('Expected binary SciFact qrels');
    if (!gold.has(id)) gold.set(id, new Set());
    gold.get(id)!.add(doc);
  }
  if (docs.length !== 5183 || gold.size !== (split === 'dev' ? 809 : 300)) throw new Error('Unexpected SciFact release');
  const all = ordered([...gold].map(([id, ids]) => ({ id, kind: 'claim', query: queries.get(id)!, gold: [...ids] })));
  return { docs, questions: split === 'dev' ? all.slice(0, 120) : all };
}

export async function harbour(): Promise<Suite> {
  const dir = new URL('../corpus/', import.meta.url);
  const docs = await Promise.all((await readdir(dir)).sort().map(async f =>
    ({ ...await readFileAs(f, await readFile(new URL(f, dir))), key: f.slice(0, 2) })));
  const items = JSON.parse(await read(new URL('../questions.json', import.meta.url))) as { id: string; kind: string; ask: string; source: string[] }[];
  return { docs, questions: items.map(({ id, kind, ask, source }) => ({ id, kind, query: ask, gold: source })) };
}

/** Each group-day is one source. A reference names context, possibly several messages. */
export async function ever(folder: string, split: Split, topic = split === 'dev' ? '01' : '02'): Promise<Suite> {
  type Message = { speaker: string; time: string; dialogue: string };
  type Day = { date: string; dialogues: Record<string, Message[] | null> };
  type Item = { id: string; Q: string; R: { date: string; group: string }[] };
  if (!/^0[1-4]$/.test(topic)) throw new Error('Unknown topic');
  const base = folder + '/' + topic + '/';
  const days = JSON.parse(await read(base + 'dialogue.json')) as Day[];
  const items = JSON.parse(await read(base + 'qa_' + topic + '.json')) as Item[];
  const docs: FeedInput[] = [];
  for (const day of days) for (const [group, messages] of Object.entries(day.dialogues)) {
    if (!messages?.length) continue;
    const key = day.date + '/' + group;
    docs.push({ key, title: key, at: day.date, kind: 'chat',
      text: messages.map(m => '[' + m.time + '] ' + m.speaker + ': ' + m.dialogue).join('\n\n') });
  }
  const questions = items.filter(q => q.id.startsWith('F_')).map(q => ({
    id: q.id, kind: q.id.split('_').slice(0, 2).join('_'), query: q.Q,
    gold: [...new Set(q.R.map(r => r.date + '/' + r.group))],
  }));
  if (questions.some(q => !q.gold.length)) throw new Error('Expected reference context');
  return { docs, questions };
}

/** Cheap adapter check on a deliberately easier corpus. Never use as a release metric. */
export function smoke(suite: Suite): Suite {
  const questions = [...Map.groupBy(suite.questions, q => q.kind).values()].flatMap(group => ordered(group).slice(0, 4));
  const selected = new Set(questions.flatMap(q => q.gold));
  for (const doc of [...suite.docs].sort((a, b) => hash(a.key).localeCompare(hash(b.key)))) {
    if (selected.size >= 80) break;
    selected.add(doc.key);
  }
  return { docs: suite.docs.filter(d => selected.has(d.key)), questions };
}
