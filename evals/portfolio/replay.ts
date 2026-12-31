/** Re-evaluate existing answers only after verifying matching original texts in the same order. */
import { readFile, writeFile } from 'node:fs/promises';
import { sha } from '../../src/rules/text.js';
import { grade, type Trial } from './grade.js';
import { root } from './paths.js';
import { packet, validate } from './questions.js';

const previous = process.argv[2];
if (!previous || !/^[A-Za-z0-9_-]+$/.test(previous)) throw new Error('Specify prior run name');
const before = new URL('../' + previous + '/', root);
const get = async <T>(dir: URL, label: string): Promise<T> =>
  JSON.parse(await readFile(new URL(label + '.json', dir), 'utf8')) as T;
const current = await get<{ fingerprint: string; funds: string[] }>(root, 'manifest');
const opens = (t: Trial) => t.calls.filter(c => c.tool === 'open').map(c => c.result.replace(/\bs_[0-9a-f]{16}\b/g, 's_ID'));
for (const i of current.funds.keys()) {
  const label = 'scoped' + i;
  const t = await get<Trial>(root, label + '.trial');
  const old = await get<Trial>(before, label + '.trial');
  const a = await get<{ answer: unknown; promptHash: string; reader: string }>(before, label + '.answer');
  if (a.promptHash !== sha(packet(old)) || old.fingerprint !== current.fingerprint || t.fingerprint !== old.fingerprint ||
    t.fund !== old.fund || t.question !== old.question || JSON.stringify(opens(t)) !== JSON.stringify(opens(old)))
    throw new Error('Input or opened evidence changed for ' + label);
  const answer = validate(a.answer);
  const result = await grade(t, answer);
  await writeFile(new URL(label + '.answer.json', root),
    JSON.stringify({ answer, reader: a.reader + ' (replay)', promptHash: sha(packet(t)) }), { flag: 'wx', mode: 0o600 });
  console.log(label, result.available, result.grounded, result.exact);
}
