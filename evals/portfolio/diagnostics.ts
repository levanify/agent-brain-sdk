/** Legacy QA suites without source labels. Keep snippet diagnostics separate from answer grades. */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { Brain, createBrain, openDb, type FeedInput } from '../../src/index.js';
import { passages, sha, words } from '../../src/rules/text.js';
import { bench } from '../bench.js';
import { CASES, type File } from '../corners/world.js';
import * as links from '../links/world.js';
import { BRAINS } from '../planted/world.js';
import * as estate from '../every/world.js';
import { withMcp } from './mcp.js';
import { bulk, fixtureId } from './load.js';
import { hits, promote } from './policy.js';
import { dbUrl, root } from './paths.js';

type Q = { id: string; ask: string; expect: string; kind?: string; gold?: string[]; sensitive?: string[]; system?: string };
type Batch = { qs: Q[]; files?: File[]; docs?: FeedInput[]; domains?: string[]; fast?: boolean };
async function batches(name: string): Promise<Batch[]> {
  switch (name) {
    case 'corners':
      return [
        {
          files: Object.values(CASES).flatMap((c) => c.files),
          qs: Object.values(CASES).flatMap((c) => c.questions),
          domains: ['harrowbay.example'],
        },
      ];
    case 'links':
      return [{ files: links.FILES, qs: links.QUESTIONS, domains: ['fenwick.example'] }];
    case 'planted':
      return BRAINS.map((b) => ({ files: b.files, qs: b.questions, domains: ['norbury.example'] }));
    case 'every':
      return [{ docs: estate.DOCS, qs: estate.QUESTIONS, domains: ['corriden.example'] }];
    case 'longmem': {
      interface Item {
        question_id: string;
        question_type: string;
        question: string;
        answer: string | number;
        question_date: string;
        haystack_dates: string[];
        haystack_session_ids: string[];
        answer_session_ids: string[];
        haystack_sessions: { role: string; content: string }[][];
      }
      const all = JSON.parse(await readFile('evals/data/longmem/longmemeval_oracle.json', 'utf8')) as Item[];
      return ['knowledge-update', 'temporal-reasoning']
        .flatMap((k) =>
          all
            .filter((x) => x.question_type === k && !x.question_id.endsWith('_abs'))
            .toReversed()
            .slice(0, 40),
        )
        .map((x) => ({
          domains: ['home.example'],
          qs: [
            {
              id: x.question_id,
              kind: x.question_type,
              ask: x.question,
              expect: String(x.answer),
              gold: x.answer_session_ids,
              system: 'You answer Sam. Today is ' + x.question_date,
            },
          ],
          docs: x.haystack_sessions.map((chat, i) => ({
            key: x.haystack_session_ids[i]!,
            kind: 'chat',
            title: 'Chat of Sam with the assistant',
            author: 'Sam <sam@home.example>',
            at: new Date(x.haystack_dates[i]!.replace(/\s*\(\w+\)\s*/, 'T').replaceAll('/', '-') + ':00Z'),
            text: chat.map((m) => (m.role === 'user' ? 'Sam' : 'Assistant') + ': ' + m.content).join('\n\n'),
          })),
        }));
    }
    case 'gate':
    case 'group': {
      type Item = {
        id: string;
        brain: string;
        question: string;
        type: string;
        gold: string;
        system: string;
        check?: { leak_targets?: string[] };
      };
      const data = JSON.parse(await readFile('evals/more/runs/' + name + '.json', 'utf8')) as {
        brains: [string, FeedInput[]][];
        questions: Item[];
      };
      return data.brains.map(([key, docs]) => ({
        docs,
        fast: true,
        qs: data.questions
          .filter((q) => q.brain === key)
          .map((q) => ({
            id: q.id,
            kind: q.type,
            ask: q.question,
            expect: q.gold,
            system: q.system,
            sensitive: q.check?.leak_targets ?? [],
          })),
      }));
    }
    default:
      throw new Error('Unknown diagnostic');
  }
}
const folder = new URL('diagnostics/', root);
await mkdir(folder, { recursive: true, mode: 0o700 });
const db = await openDb(dbUrl);
try {
  for (const name of process.argv.slice(2))
    try {
      const results: { result: string; [field: string]: unknown }[] = [];
      let count = 0;
      for (const batch of await batches(name)) {
        const caller = await createBrain(db, bench, { name: name + '-' + count, domains: batch.domains });
        const brain = new Brain(db, { organiser: null, embedder: null }, caller);
        const keys = new Map<string, string>();
        const short = [];
        for (const d of batch.docs ?? []) {
          if (batch.fast && passages(d.text).length <= 60) {
            short.push(d);
            keys.set(fixtureId(d.key), d.key);
          } else {
            const item = await brain.feed(d);
            if (!item.id) throw new Error('Missing source');
            keys.set(item.id, d.key);
          }
        }
        await bulk(db, caller.brain.id, short);
        const files = (batch.files ?? []).toSorted((a, b) => sha(a.name).localeCompare(sha(b.name)));
        for (const f of files) await brain.feedFile(f.name, f.bytes);
        count += files.length + keys.size;
        if (short.length > 500) await db.admin.query('analyze sources');
        await withMcp(db, caller.brain.id, async (read, calls) => {
          for (const q of batch.qs) {
            const result = await read('search', { query: q.ask });
            const rows = hits(result);
            const base = [...rows.keys()],
              phrase = promote(q.ask, rows);
            const queryWords = new Set(words(q.ask));
            const reference = [...new Set(words(q.expect).filter((w) => !queryWords.has(w)))];
            const at = (order: string[], k: number) => {
              const top = order.slice(0, k),
                context = top.map((id) => rows.get(id)).join('\n');
              const found = new Set(words(context));
              return {
                overlap: reference.length ? reference.filter((w) => found.has(w)).length / reference.length : undefined,
                sensitive: q.sensitive?.length
                  ? q.sensitive.some((s) => context.toLowerCase().includes(s.toLowerCase()))
                  : undefined,
                complete: q.gold?.length ? q.gold.every((s) => top.some((id) => keys.get(id) === s)) : undefined,
              };
            };
            if (q.gold?.some((id) => ![...keys.values()].includes(id))) throw new Error('Unresolved LongMemEval session');
            results.push({
              id: q.id,
              kind: q.kind,
              question: q.ask,
              system: q.system,
              ms: calls.at(-1)!.ms,
              base3: at(base, 3),
              phrase3: at(phrase, 3),
              base10: at(base, 10),
              phrase10: at(phrase, 10),
              result,
            });
            if (results.length % 50 === 0) console.log(name, results.length);
          }
        });
      }
      if (!results.length || results.every((q) => !hits(q.result).size)) throw new Error('Missing results');
      await writeFile(new URL(name + '.json', folder), JSON.stringify({ name, count, results }), { flag: 'wx', mode: 0o600 });
      console.log(name, 'finished', count, results.length);
    } catch (e) {
      console.error('FAIL', name, (e as Error).message.slice(0, 240));
      process.exitCode = 1;
    }
} finally {
  await db.close();
}
