import { readFile } from 'node:fs/promises';
import { sha } from '../../src/rules/text.js';
import { root } from './paths.js';
import { grade, type Trial } from './grade.js';
import { packet } from './questions.js';
import type { Answer } from './questions.js';

const get = async <T>(name: string): Promise<T> => JSON.parse(await readFile(new URL(name + '.json', root), 'utf8')) as T;
const manifest = await get<{ funds: string[]; fingerprint: string; counts: object; attachments: number; loadMs: number }>(
  'manifest',
);
const reports = [];
for (const [i, fund] of manifest.funds.entries()) {
  const split = i < manifest.funds.length / 2 ? 'dev' : 'test';
  for (const mode of ['one', 'scoped']) {
    const label = mode + i;
    const t = await get<Trial>(label + '.trial');
    if (t.fund !== fund || t.mode !== mode || t.fingerprint !== manifest.fingerprint || t.calls.length > 6)
      throw new Error('Unmatched trial');
    const a =
      mode === 'scoped' ? await get<{ answer: Answer; reader: string; promptHash: string }>(label + '.answer') : undefined;
    if (a && a.promptHash !== sha(packet(t))) throw new Error('Evidence changed');
    const g = await grade(t, a?.answer);
    reports.push({
      fund,
      mode,
      split,
      available: g.available,
      reader: a?.reader,
      privacyLeak: g.privacyLeak,
      ...(a
        ? {
            grounded: g.grounded,
            exact: g.exact,
            fields: g.fields,
            invalid: g.invalid,
            missed: g.rows.filter((r) => !r.grounded).map((r) => r.group),
            answer: a.answer,
          }
        : {}),
      calls: t.calls.map((c) => ({ tool: c.tool, ms: c.ms, response: sha(c.result), chars: c.result.length })),
    });
  }
}
const { fingerprint, counts, attachments, loadMs } = manifest;
console.log(JSON.stringify({ fingerprint, counts, attachments, loadMs, reports }, null, 2));
