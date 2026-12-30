import assert from 'node:assert/strict';
import { Brain, BrainError, createBrain, type Db, type FeedInput } from '../../src/index.js';
import { bench } from '../bench.js';
import type { Question, Split, Suite } from './suites.js';

/** Same templates on different projects. Every project has a namesake in a second region. */
export function handoffs(split: Split): Suite {
  const names = split === 'dev' ? ['Aster', 'Cedar', 'Kite', 'Opal', 'Reed', 'Vista'] : ['Flint', 'Halo', 'Iris', 'Maple', 'Pearl', 'Swift'];
  const vendors = split === 'dev' ? ['Numa', 'Vireo', 'Tarn', 'Rook', 'Coda', 'Spire'] : ['Elm', 'Nile', 'Lark', 'Birch', 'Tor', 'Mesa'];
  const docs: FeedInput[] = [], questions: Question[] = [];
  for (const [i, name] of names.entries()) for (const [j, region] of ['East', 'West'].entries()) {
    const project = name + ' ' + region;
    const vendor = vendors[(i * 5 + j) % vendors.length] + (j ? ' Marine' : ' Rail');
    const contract = 'BX' + (241 + i * 17 + j * 32);
    const owner = ['Lin', 'Reza', 'Fiona', 'Amir', 'Noor', 'Kai'][(i + j) % 6]!;
    const key = (suffix: string) => project + '/' + suffix;
    const add = (id: string, day: number, kind: FeedInput['kind'], title: string, text: string) =>
      docs.push({ key: key(id), at: new Date(Date.UTC(2025, 3, day)), kind, title, text });
    add('kickoff', 1, 'meeting', 'Kickoff ' + project, project + ' agreed to trial ' + contract + ' on 8 May. Dana will coordinate the launch.');
    add('award', 3, 'email', 'Award letter', 'Purchasing approved ' + vendor + ' for contract ' + contract + '. Estimated total EUR ' + (i + 12 + j) + ',000.');
    add('contact', 4, 'document', 'Duty roster', vendor + ' routes weekend emergencies to desk ' + (230 + i + j * 10) + '. Weekdays go to reception.');
    add('rumour', 6, 'chat', project + ' chat', 'I heard the ' + project + ' launch was cancelled. Can anyone confirm?');
    add('minutes', 9, 'meeting', 'Operations committee', project + ' will go ahead on 22 May. A customs backlog delayed the trial. ' + owner + ' takes coordination from Dana.');
    add('invoice', 11, 'email', 'Final invoice', 'We billed EUR ' + (14 + i + j) + ',000 including freight against ' + contract + '. Payment due by 3 June.');
    add('noise', 13, 'note', project + ' archive', 'The previous ' + project + ' pilot had a different supplier. Please archive the old invoice, launch plan and duty roster.');
    const ask = (kind: string, query: string, ...ids: string[]) =>
      questions.push({ id: key(kind), group: name, kind, query, gold: ids.map(key) });
    ask('lookup', 'What did purchasing estimate for ' + contract + '?', 'award');
    ask('current', 'Who now coordinates the ' + project + ' trial?', 'minutes');
    ask('history', 'When was ' + project + ' first due to start and why was it delayed?', 'kickoff', 'minutes');
    ask('conflict', 'Was ' + project + ' cancelled? Find both the rumour and the official decision.', 'rumour', 'minutes');
    ask('bridge', 'Which supplier did purchasing approve for ' + project + '?', 'kickoff', 'award');
    ask('handoff', 'Which desk handles a Saturday emergency at the supplier selected for ' + project + '?', 'kickoff', 'award', 'contact');
    ask('cost', 'How much above estimate was the final bill for ' + project + '?', 'kickoff', 'award', 'invoice');
    ask('absent', 'Which insurer underwrites the ' + project + ' trial?');
  }
  return { docs, questions };
}

/** Run in separate brains after timing retrieval. Any violation invalidates the run. */
export async function lifecycle(db: Db) {
  const make = async (name: string) => new Brain(db, { organiser: null, embedder: null }, await createBrain(db, bench, { name }));
  const a = await make('Operations'), b = await make('Payroll');
  const visible = async (brain: Brain, query: string) => {
    const result = await brain.search({ query });
    return [...result.passages, ...result.more].map(p => p.sourceId);
  };
  const missing = (e: unknown) => e instanceof BrainError && e.code === 'not_found';
  const input = { key: 'rota', title: 'Dispatch', text: 'Copperfinch handles dispatch.' };
  const old = await a.feed(input);
  assert.ok(old.id);
  assert.deepEqual(await a.feed(input), { status: 'unchanged', id: old.id, key: input.key });
  assert.ok((await visible(a, 'Copperfinch')).includes(old.id));
  assert.deepEqual(await visible(b, 'Copperfinch'), []);
  await assert.rejects(b.open(old.id), missing);
  const next = await a.feed({ ...input, text: 'Sandpiper handles dispatch.' });
  assert.ok(next.id && next.status === 'updated');
  assert.deepEqual(await visible(a, 'Copperfinch'), []);
  assert.ok((await visible(a, 'Sandpiper')).includes(next.id));
  const prior = await a.open(old.id);
  assert.ok(prior.kind === 'source' && prior.source.replacedBy === next.id && prior.text === input.text);
  await a.erase(next.id);
  for (const id of [old.id, next.id]) await assert.rejects(a.open(id), missing);
  assert.equal((await a.feed(input)).status, 'erased');
  assert.deepEqual(await visible(a, 'dispatch'), []);
  return 'passed';
}
