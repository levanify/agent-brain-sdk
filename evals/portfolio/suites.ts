import { readFile } from 'node:fs/promises';
import { ever, multi, scifact, harbour, type Suite } from '../scorecard/suites.js';
import { handoffs } from '../scorecard/handoffs.js';
import { Book, type Task } from '../synthesis/case.js';
import { portfolio } from '../synthesis/portfolio.js';

const read = (path: string) => readFile(path, 'utf8');
export const lines = async <T>(path: string) =>
  (await read(path))
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s) as T);
export async function suite(name: string, data: string): Promise<Suite & { tasks?: Task[] }> {
  switch (name) {
    case 'firm0':
    case 'firm1':
    case 'firm2':
    case 'firm3':
    case 'firm4':
      return JSON.parse(await read('evals/firm/runs/fixture' + name.slice(-1) + '.json')) as Suite;
    case 'handoffs':
      return handoffs('dev');
    case 'handoffs-test':
      return handoffs('test');
    case 'harbour':
      return harbour();
    case 'multi':
      return multi(data + '/multi', 'dev');
    case 'scifact':
      return scifact(data + '/beir/scifact', 'dev');
    case 'ever':
      return ever(data + '/ever', 'dev');
    case 'wix': {
      const articles = await lines<{ id: string; contents: string; url: string }>('evals/data/wix/wix_kb_corpus.jsonl');
      const questions = [];
      for (const kind of ['expertwritten', 'simulated']) {
        const qs = await lines<{ question: string; article_ids: string[] }>('evals/data/wix/wixqa_' + kind + '.jsonl');
        questions.push(...qs.map((q, i) => ({ id: kind + i, kind, query: q.question, gold: q.article_ids })));
      }
      return {
        docs: articles.map((d) => ({ key: d.id, title: d.contents.split('\n')[0]!.slice(0, 300) || d.url, text: d.contents })),
        questions,
      };
    }
    case 'org-small':
    case 'org-medium': {
      const path = 'evals/data/orgmem/' + name.slice(4);
      const docs = await lines<{ slot_id: string; source_type: string; text: string; timestamp: string; author: string }>(
        path + '.documents.jsonl',
      );
      const qs = await lines<{ id: string; category: string; text: string; evidence_artefact_ids: string[] }>(
        path + '.questions.jsonl',
      );
      return {
        docs: [...new Map(docs.map((d) => [d.slot_id, d])).values()].map((d) => ({
          key: d.slot_id,
          title: /^#+\s*(.+)/m.exec(d.text)?.[1]?.slice(0, 300) || d.source_type.replace('_', ' '),
          text: d.text,
          author: d.author || undefined,
          at: d.timestamp || undefined,
          kind: d.source_type.startsWith('meeting')
            ? 'meeting'
            : d.source_type === 'email_thread'
              ? 'email'
              : d.source_type === 'slack_thread'
                ? 'chat'
                : 'document',
        })),
        questions: qs.map((q) => ({ id: q.id, kind: q.category, query: q.text, gold: q.evidence_artefact_ids })),
      };
    }
    case 'enterprise-check': {
      type Article = { doc_id: string; title: string; source_type: string; content: string };
      type Q = { question_id: string; question_type: string; question: string; expected_doc_ids: string[] };
      const dir = data + '/enterprise/';
      const docs = [...(await lines<Article>(dir + 'pilot.jsonl')), ...(await lines<Article>(dir + 'refs.jsonl'))];
      const dev = new Set((JSON.parse(await read('evals/enterprise/split.json')) as { dev: string[] }).dev);
      const qs = (await lines<Q>(dir + 'questions.jsonl')).filter((q) => dev.has(q.question_id) && q.expected_doc_ids.length);
      return {
        docs: docs.map((d) => ({
          key: d.doc_id,
          title: d.title?.trim().slice(0, 300) || d.source_type,
          text: d.content.slice(0, 400000),
        })),
        questions: qs.map((q) => ({ id: q.question_id, kind: q.question_type, query: q.question, gold: q.expected_doc_ids })),
      };
    }
    case 'enron': {
      const p = 'evals/data/enron/vince.kaminski-1000/';
      const docs = await lines<{
        ids: string[];
        from: string;
        subject: string;
        date: string;
        body: string;
        to: string[];
        cc: string[];
      }>(p + 'mails.jsonl');
      const qs = JSON.parse(await read(p + 'questions.json')) as { id: number; question: string; message_ids: string[] }[];
      const key = new Map(docs.flatMap((d, i) => d.ids.map((id) => [id, String(i)] as const)));
      return {
        docs: docs.map((d, i) => ({
          key: String(i),
          title: d.subject.slice(0, 300) || 'No subject',
          kind: 'email',
          at: d.date,
          author: d.from || undefined,
          to: d.to,
          cc: d.cc,
          text: d.body.trim() || '(empty)',
        })),
        questions: qs.map((q) => ({
          id: String(q.id),
          kind: 'mail',
          query: q.question,
          gold: [...new Set(q.message_ids.map((id) => key.get(id)!))],
        })),
      };
    }
    default: {
      if (!/^hay[0-9]$|^meridian(-test)?$/.test(name)) throw new Error('Unknown suite ' + name);
      const book = name.startsWith('meridian')
        ? portfolio(name.endsWith('-test') ? 'test' : 'dev')
        : Book.parse(JSON.parse(await read(data + '/' + name + '.json')));
      return {
        docs: book.sources.map(({ id, title, ...d }) => ({ key: id, title: '[' + id + '] ' + title, ...d })),
        questions: book.tasks.map((t) => ({ id: t.id, kind: 'synthesis', query: t.question, gold: [] })),
        tasks: book.tasks,
      };
    }
  }
}
