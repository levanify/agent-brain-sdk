/**
 * 72 short stories that are easy to get wrong, each in a brain of its own: is every fact kept once, on the right people,
 * and does an old one give way to a new one? Checked by code, so nothing but the organiser costs tokens.
 *   tsx evals/stress/run.ts <organiser> [runs] [only ids that start with, ...]     like claude/claude-haiku-5-5
 * A small model does not do the same twice. To judge a change, run what failed 5 times or more with the old code and with the new.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { createBrain } from '../../src/core/access.js';
import { Brain } from '../../src/core/brain.js';
import { openDb } from '../../src/core/db.js';
import { organiserFrom, type Organiser } from '../../src/core/models.js';
import { each } from '../agent.js';
import { bench } from '../bench.js';
import { S as facts } from './facts.js';
import { S as headers } from './headers.js';
import { S as long } from './long.js';
import type { Entity, Fact, Scn, State } from './types.js';

const [spec = '', runs = '1', only = ''] = process.argv.slice(2);
const model = organiserFrom(spec);
if (!model) throw new Error('Name an organiser, like claude/claude-haiku-5-5.');
/** Here the text does not tell, so asking the owner is the right thing to do. Elsewhere it shows that the brain was unsure. */
const MAY_ASK = new Set(['P03', 'P12', 'P18', 'E15']);
const db = await openDb('memory:');
const used = { calls: 0, tokensIn: 0, tokensOut: 0 };

async function tell(story: Scn): Promise<string> {
  const caller = await createBrain(db, bench, { name: story.id, domains: ['acme.example'], facts: true });
  const script: unknown[] = [];
  const organiser: Organiser = { ...model!, name: model!.name, complete: async (input) => {
    if (script.length) return { json: script.shift(), inputTokens: 0, outputTokens: 0 };
    const r = await model!.complete(input);
    used.calls++; used.tokensIn += r.inputTokens; used.tokensOut += r.outputTokens;
    return r;
  } };
  const brain = new Brain(db, { organiser, embedder: null }, caller);
  if (story.seed) {
    const { names, claims } = story.seed;
    await brain.feed({ key: 'doc:seed', kind: 'document', title: 'Register', text: claims.map((c) => c.text).join('\n'), at: '2025-06-01' });
    script.push({
      entities: names.map((name, i) => ({ ref: `E${i}`, known: null, type: name.startsWith('Project') ? 'project' : 'person', name, also: [], email: null, renamed: false, not: [] })),
      claims: claims.map((c, i) => ({ ref: `C${i}`, source: 'S1', subject: `E${c.who}`, relation: 'measured', object: null, also_about: [], text: c.text, quote: c.text, date: null, from: null, until: null, replaces: [], same_as: null })),
      new_terms: [], written: [],
    });
    await brain.tend({ skills: false });
  }
  let n = 0;
  for (const round of story.rounds) {
    for (const m of round) await brain.feed({ key: m.key ?? `mail:${++n}`, kind: m.kind ?? 'email', title: m.title ?? 'Note', author: m.from, to: m.to ?? [], cc: m.cc ?? [], text: m.text, at: m.at, external: m.external ?? false });
    await brain.tend({ skills: false });
  }
  const { pending } = await brain.overview();
  if (pending) return `not organised: ${pending}`;
  const state = await db.inBrain(caller.brain.id, async (sql): Promise<State> => ({
    ents: (await sql.query<Entity>(`select e.id, e.type, e.name, coalesce(array_agg(n.name) filter (where n.key not like '@%'), '{}') as also, coalesce(array_agg(n.name) filter (where n.key like '@%'), '{}') as mails
      from entities e left join names n on n.brain_id = e.brain_id and n.entity_id = e.id where e.brain_id = $1 and e.merged_into is null group by e.brain_id, e.id, e.type, e.name`, [sql.brainId])).rows,
    claims: (await sql.query<Fact>(`select c.id, c.text, c.status, s.name as s, (select string_agg(o.name, ' + ' order by l.place) from claim_entities l join entities o on o.brain_id = l.brain_id and o.id = l.entity_id where l.brain_id = c.brain_id and l.claim_id = c.id and l.place > 0) as o,
      (select count(*)::int from evidence v where v.brain_id = c.brain_id and v.claim_id = c.id) as ev from claims c join entities s on s.brain_id = c.brain_id and s.id = c.subject where c.brain_id = $1`, [sql.brainId])).rows,
    asks: [],
  }));
  state.asks = (await brain.review()).map((r) => `${r.kind}: ${JSON.stringify(r)}`);
  return story.check(state);
}

const stories = [...facts, ...headers, ...long].filter((s) => !only || only.split(',').some((o) => s.id.startsWith(o)));
const told: { id: string; what: string; verdict: string; right: boolean }[] = [];
const t = Date.now();
await each(stories.flatMap((s) => Array.from({ length: Number(runs) }, () => s)), 6, async (s) => {
  const verdict = await tell(s).catch((e: Error) => `stopped: ${e.message.slice(0, 200)}`);
  told.push({ id: s.id, what: s.what, verdict, right: verdict === 'ok' || (MAY_ASK.has(s.id) && verdict.startsWith('asked')) });
});
told.sort((a, b) => a.id.localeCompare(b.id));
await mkdir(new URL('../results/', import.meta.url), { recursive: true });
await writeFile(new URL('../results/stress.json', import.meta.url), JSON.stringify(told, null, 1));
for (const x of told) if (!x.right) console.log(`${x.id} ${x.what}\n   ${x.verdict.slice(0, 400)}`);
const right = told.filter((x) => x.right).length;
console.log(JSON.stringify({ stories: stories.length, right, of: told.length, percent: Math.round((right / told.length) * 1000) / 10, seconds: Math.round((Date.now() - t) / 1000), ...used }));
await db.close();
