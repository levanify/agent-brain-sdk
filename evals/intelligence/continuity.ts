/** Controlled transfer test. One personnel register, changing accounts, identical display names.
 * The register is authoritative by construction. The tiny event vocabulary is a fixture control. */
import assert from 'node:assert/strict';
import { Brain, createBrain, openDb } from '../../src/index.js';
import { bench } from '../bench.js';
import { benchmarkDatabase } from '../database.js';
import { headers, withMcp, type ReadTool } from '../portfolio/mcp.js';

const cutoff = '2025-03-01T10:00:00Z';
const register = 'roster@firm.example';
type Mode = 'original' | 'aliases' | 'dated';
type Entry = { label: string; from: string; until: string };

async function next(read: ReadTool, staff: string, mode: Mode) {
  const roster = await headers(read, { from: register, metadata: { staff } });
  if (roster.pages !== 1) throw new Error('Unexpected roster pagination');
  const entries: Entry[] = [];
  for (const item of roster.sources) {
    const m = /^Handle (\S+) valid (\S+) until (\S+)$/m.exec(await read('open', { id: item.sourceId }));
    if (!m) throw new Error('Bad register entry');
    entries.push({ label: m[1]!, from: m[2]!, until: m[3]! });
  }
  const start = cutoff.slice(0, 10);
  const events = [];
  for (const { label, from, until } of entries) {
    if (mode === 'original' && (from > start || until <= start)) continue;
    const bounded = mode === 'dated';
    const after = bounded && from > start ? from : start;
    if (bounded && until <= after) continue;
    const scope = { by: label, order: 'oldest', kind: ['chat', 'meeting'], after, ...(bounded ? { before: until } : {}), limit: 2 };
    let snapshot: string | undefined;
    for (let page = 1; ; page++) {
      const batch = await headers(read, { ...scope, page, snapshot });
      snapshot ??= batch.snapshot;
      for (const item of batch.sources) {
        const body = await read('open', { id: item.sourceId });
        for (const [, at, actor, task] of body.matchAll(/^\[([\dT:Z-]+)\] (\S+): I started (\w+)\.$/gm))
          if (actor === label && at! > cutoff) events.push({ at: at!, task, sourceId: item.sourceId });
      }
      if (page === batch.pages) break;
    }
  }
  return events.sort((a, b) => a.at.localeCompare(b.at))[0];
}

const db = await openDb(await benchmarkDatabase());
try {
  const brain = new Brain(db, { organiser: null, embedder: null }, await createBrain(db, bench, { name: 'Transitions' }));
  const cases = ['same day', 'renamed', 'reassigned', 'not yet assigned', 'one-off', 'handoff only', 'gap', 'month later'];
  const questions: { kind: string; staff: string; id: string | undefined }[] = [];
  for (const [i, kind] of cases.entries()) {
    const staff = 'P' + i, old = 'alex.' + i, current = 'az.' + i;
    for (const [label, from, until] of [[old, '2025-02-01', '2025-03-03'], [current, '2025-03-06', '2026-01-01']] as const)
      await brain.feed({ key: 'roster-' + label, title: 'Alex Lee', kind: 'email', metadata: { staff }, author: register,
        at: '2025-02-01', text: 'Handle ' + label + ' valid ' + from + ' until ' + until });
    let count = 0;
    const send = async (day: string, body: string) => {
      const key = staff + '-' + count++;
      const text = body.split('\n').map(s => '[' + day + 'T' + s.replace(' ', ':00Z] ')).join('\n\n');
      const result = await brain.feed({ key, kind: count % 2 ? 'meeting' : 'chat', title: 'Operations', text, at: day });
      return result.id!;
    };
    await send('2025-03-01', '09:00 ' + old + ': I started Prior.\n10:00 ' + old + ': I completed review.');
    await send('2025-03-01', '10:05 ' + old + ': I plan to start Orange.\n10:06 ' + old + 'x: I started Orange.');
    await send('2025-03-02', '10:00 lead: Asked ' + old + ' to start Orange.');
    if (kind === 'reassigned' || kind === 'gap') await send('2025-03-03', '12:00 ' + old + ': I started Impostor.');
    if (kind === 'not yet assigned') await send('2025-03-05', '09:00 ' + current + ': I started PriorOwner.');
    if (kind === 'handoff only') await send('2025-03-09', '09:00 ' + current + ': Handed to Pat.\n10:00 pat: I started Orange.');
    const none = kind === 'gap' || kind === 'handoff only';
    const day = kind === 'same day' ? '2025-03-01' : kind === 'month later' ? '2025-04-06' : '2025-03-06';
    const actor = kind === 'same day' ? old : current;
    if (!none && kind !== 'one-off') await send('2025-06-10', '11:00 ' + current + ': I started Later.');
    const id = none ? undefined : await send(day, '11:00 ' + actor + ': I started Green.');
    questions.push({ kind, staff, id });
  }
  await withMcp(db, brain.caller.brain.id, async (read, calls) => {
    const results = [];
    for (const mode of ['original', 'aliases', 'dated'] as const) {
      const start = calls.length;
      const missed: string[] = [], wrong: string[] = [];
      for (const q of questions) {
        const event = await next(read, q.staff, mode);
        if (event?.sourceId !== q.id) (event ? wrong : missed).push(q.kind);
      }
      results.push({ mode, n: questions.length, exact: questions.length - missed.length - wrong.length,
        missed, wrong, calls: calls.length - start });
    }
    console.log(JSON.stringify(results, null, 2));
    assert.equal(results.at(-1)!.exact, questions.length);
  });
} finally { await db.close(); }
