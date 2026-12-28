/** Scoring only, after candidate lists are saved. No reference enters follow.ts. */
import { readFile, writeFile } from 'node:fs/promises';
import { ever, hash } from '../scorecard/suites.js';
import { asksForStart } from './follow.js';
import { compare, runSchema } from './pair.js';

const [folder, label] = process.argv.slice(2);
if (!folder || !label || !/^[\w-]+$/.test(label)) throw new Error('Use events.ts DATA/ever LABEL after audit.ts');
const root = new URL('runs/' + label + '/', import.meta.url);
const get = async (name: string): Promise<unknown> => JSON.parse(await readFile(new URL(name + '.json', root), 'utf8'));
const cost = await get('cost') as { topic: string };
const guarded = runSchema.parse(await get('guarded'));
const trace = runSchema.parse(await get('trace'));
const input = await ever(folder, trace.split, cost.topic);
if (hash(input) !== trace.fingerprint) throw new Error('Different input');
const answers = JSON.parse(await readFile(folder + '/' + cost.topic + '/qa_' + cost.topic + '.json', 'utf8')) as { id: string; A: string }[];
const rows = await get('private') as {
  id: string; direct: string[]; adjacent: string[]; first: string[]; trace: string[]; lead?: { anchor: string; next?: string; end: string };
}[];
const bounds = process.argv[4] === '--bounds' ? await get('bounds') as {
  cost: { opens: number; ms: number; chars: number }; estimates: { id: string; dates?: { end: string; next: string } }[];
} : undefined;
const guards = ['any10', 'recall10', 'all10', 'all25'];
const paired = (next: unknown) => compare(guarded, next, 'recall25', guards);
// Replay the narrower intent check against exactly the same MCP responses.
const first = paired(await get('first')), broad = paired(trace);
const targeted = { ...trace, variant: 'targeted', rows: trace.rows.map((r, i) => {
  if (guarded.rows[i]?.id !== r.id) throw new Error('Inconsistent row order');
  return asksForStart(input.questions[i]!.query) ? r : guarded.rows[i];
}) };
const result = paired(targeted);
if (rows.length !== input.questions.length || rows.length !== trace.rows.length) throw new Error('Incomplete run');
const cases = input.questions.flatMap(({ id, query, kind, gold }, i) => {
  const r = rows[i]!;
  if (r.id !== id || trace.rows[i]!.id !== hash(id) ||
    r.direct.slice(0, 10).some((t, j) => r.trace[j] !== t || r.first[j] !== t)) throw new Error('Invalid ranking');
  if (kind !== 'F_MH' || !/\b(?:colleague|person responsible|responsible person|responsible for)\b/i.test(query)) return [];
  const answer = answers.find(a => a.id === id)!.A;
  const dates = [...answer.matchAll(/[A-Z][a-z]+ \d{1,2}, \d{4}/g)].map(m => new Date(m[0] + ' UTC').toISOString().slice(0, 10));
  const measurable = dates.length === 2 && dates.every(date => gold.some(t => t.startsWith(date + '/')));
  const baseline = [...new Set([...r.direct.slice(0, 10), ...r.adjacent, ...r.direct])].slice(0, r.direct.length);
  const hit = (list: string[], n: number) => measurable && list.some(t => gold.includes(t) && t.startsWith(dates[n]! + '/'));
  const both = (list: string[]) => hit(list, 0) && hit(list, 1);
  const eligible = asksForStart(query);
  const estimate = bounds?.estimates[i];
  if (bounds && estimate?.id !== hash(id)) throw new Error('Missing boundary estimate');
  const raw = eligible && !!r.lead?.next && hit([r.lead.end], 0) && hit([r.lead.next], 1);
  const revised = eligible && !!estimate?.dates && hit([estimate.dates.end], 0) && hit([estimate.dates.next], 1);
  const selected = eligible ? r.trace : baseline;
  return [{ measurable, guarded: both(baseline), first: both(r.first), targeted: both(selected),
    anchor: eligible && !!r.lead && gold.includes(r.lead.anchor), later: hit(selected, 1),
    exactPair: raw, revised, recovered: !raw && revised, lost: raw && !revised }];
});
const counts = Object.fromEntries((['measurable', 'guarded', 'first', 'targeted', 'anchor', 'later', 'exactPair'] as const)
  .map(key => [key, cases.filter(q => q[key]).length]));
const cues = bounds && { cost: bounds.cost, exactPair: cases.filter(c => c.revised).length,
  recovered: cases.filter(c => c.recovered).length, lost: cases.filter(c => c.lost).length };
await writeFile(new URL('targeted.json', root), JSON.stringify(targeted, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ cost, cues, indirect: { n: cases.length, ...counts }, first, broad, targeted: result }, null, 2));
if (result.verdict === 'regression') process.exitCode = 1;
