/** Post-study working paper. Only recorded open responses and the public prompts are used. */
import { equal, ok } from 'node:assert/strict';
import { check, directory, get } from './store.js';
import type { Question } from './contract.js';
import type { Trial } from './grade.js';
import type { Message } from './strategies.js';
import { ledger } from './reader.js';

const [label, run] = process.argv.slice(2);
const dir = directory(check(label)),
  folder = new URL(check(run) + '/', dir);
const { prompts, fingerprint } = await get<{ prompts: Question[]; fingerprint: string }>(dir, 'questions');
const receipts = await get<{ request: [string, { id?: string }]; reply: Message }[]>(folder, 'receipts');
const opened = new Map(receipts.filter((r) => r.request[0] === 'open').map((r) => [r.request[1].id!, r.reply.text]));
const trials = await get<Trial[]>(folder, 'focus');
const tables = new Map<string, Map<string, { text: string; id: string }>>();
for (const q of prompts.filter((t) => t.fields.includes('signalControl'))) {
  const path = trials.find((t) => t.id === q.id && t.budget === 100)!;
  for (const step of path.trace) {
    if (!step.id) continue;
    const text = opened.get(step.id)!;
    const issuer = /^From: (\w+)@aster\.example$/m.exec(text)?.[1];
    const name = /(\w+) FY(\d{4}) \| /.exec(text);
    ok(issuer && name && name[1] === q.scope[0]!.mandate);
    const group = name[1] + '/' + name[2];
    if (!tables.has(group)) tables.set(group, new Map());
    const row = tables.get(group)!;
    ok(!row.has(issuer));
    row.set(issuer, { text, id: step.id });
  }
}
equal(tables.size, 50);
const books = [...tables]
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([name, bodies]) => {
    for (const origin of ['committee', 'risk', 'custody', 'controller']) ok(bodies.has(origin));
    const { declines, records } = ledger(name, new Map([...bodies].map(([k, r]) => [k, r.text])));
    equal(declines.length + records.length, 6);
    return {
      name,
      sources: Object.fromEntries([...bodies].map(([k, r]) => [k, r.id])),
      declines,
      records: records.map((r) => ({
        ref: r.ref,
        policy: r.policy,
        lead: r.lead,
        legal: r.legal,
        cost: r.cost,
        target: r.target,
        vote: r.when,
        notice: r.delivered,
        prior: r.prior,
        status: r.status,
        preliminary: r.initial,
        paid: r.status === 'settled' ? r.paid : null,
      })),
    };
  });
console.log(JSON.stringify({ fingerprint, unit: 'USD millions', books }, null, 2));
