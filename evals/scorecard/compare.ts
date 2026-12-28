import { readFile } from 'node:fs/promises';
import { againstReference, delta, pair, type Reference, type Run } from './metrics.js';

const [left, right, primary = 'all10'] = process.argv.slice(2);
if (!left || !right) throw new Error('compare.ts BASE.json CANDIDATE.json [metric]');
const before = JSON.parse(await readFile(left, 'utf8')) as Run | Reference;
const after = JSON.parse(await readFile(right, 'utf8')) as Run;
const pairs = 'ranks' in before ? againstReference(before, after) : pair(before, after);
console.log('Percent and percentage-point changes, paired 95% intervals. Lower weakPresent is better.');
console.table(Object.fromEntries([...new Set(pairs.flatMap(p => Object.keys(p.a)))].map(k => [k, delta(pairs, k)])));
const eligible = pairs.filter(p => Object.hasOwn(p.a, primary));
if (!eligible.length) throw new Error('Unknown or empty metric ' + primary);
console.log(primary + ' by question type');
console.table(Object.fromEntries([...Map.groupBy(eligible, p => p.kind)].map(([k, group]) => [k, delta(group, primary)])));
for (const p of eligible) if (p.a[primary] !== p.b[primary]) console.log(p.id, p.kind, p.a[primary], '→', p.b[primary]);
