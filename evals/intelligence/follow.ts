/** A reproducible English reader for the chat benchmark. No question IDs, categories,
 * annotations or raw fixture access. These are evidence leads, never entity merges. */
import { headers, type ReadTool } from '../portfolio/mcp.js';

const group = (title: string) => title.slice(11);
const date = (title: string) => title.slice(0, 10);
const stop = new Set(('a an the this on about for of to from is in did before they their after group colleague task how which ' +
  'long then within responsible time system project completed complete completing delivered take next other independent ' +
  'another started work start person that it and them').split(' '));
const terms = (s: string) => new Set(s.toLowerCase().match(/[a-z0-9]+/g)?.filter(t => !stop.has(t)));

export function speaker(query: string, originals: Map<string, string>) {
  const asked = terms(query);
  const freq = new Map<string, number>();
  const turns = [...originals].flatMap(([title, text]) =>
    [...text.matchAll(/^\[[\d:T. Z+-]+\] ([^:\n]{1,200}): (.+)$/gm)].map(([, name, body]) => {
      const overlap = [...terms(body!)].filter(t => asked.has(t));
      for (const t of overlap) freq.set(t, (freq.get(t) ?? 0) + 1);
      return { title, name: name!, body: body!, overlap };
    }));
  // Weight distinctive terms, self-reports and repeated evidence within one conversation.
  const candidates = new Map<string, { name: string; score: number; days: Map<string, number> }>();
  for (const { title, name, body, overlap } of turns) {
    const key = JSON.stringify([group(title), name]);
    const c = candidates.get(key) ?? { name, score: 0, days: new Map<string, number>() };
    const weight = overlap.reduce((s, t) => s + Math.log((turns.length + 1) / (freq.get(t)! + 1)), 0);
    const score = (weight * (/\b(i|my|me)\b/i.test(body) ? 1.35 : 1)) ** 2;
    c.score += score;
    c.days.set(title, (c.days.get(title) ?? 0) + score);
    candidates.set(key, c);
  }
  const [lead, second] = [...candidates.values()].sort((a, b) => b.score - a.score);
  if (!lead?.score || lead.score === second?.score) return;
  return { by: lead.name, anchor: [...lead.days].sort((a, b) => b[1] - a[1])[0]![0] };
}

/** Group consecutive active days of a conversation. Other groups can be active in parallel. */
export function stretches(titles: string[], active: Set<string>) {
  const runs: string[][] = [];
  for (const days of Map.groupBy(titles.toSorted(), group).values()) {
    let run: string[] | undefined;
    for (const t of days) {
      if (!active.has(t)) { run = undefined; continue; }
      if (!run) { run = []; runs.push(run); }
      run.push(t);
    }
  }
  return runs.sort((a, b) => a[0]!.localeCompare(b[0]!));
}

// A new process or assignment can be a topic of discussion. Follow a person's
// timeline only when the question asks about taking up subsequent work.
export const asksForStart = (query: string) =>
  /\b(start(?:s|ing|ed)?|begin(?:s|ning)?|began|tak(?:e|es|ing) on|took on|undertake|undertook)\b/i.test(query);

export function reader(read: ReadTool, titles: Map<string, string>) {
  const ids = new Map([...titles].map(([id, title]) => [title, id]));
  return async (query: string, direct: string[], guarded: string[]) => {
    const fallback = { first: guarded, trace: guarded };
    if (!/\b(next|another|new)\b/i.test(query) || !/\b(task|assignment|work)\b/i.test(query)) return fallback;
    const opened = new Map<string, string>();
    for (const t of direct.slice(0, 3)) opened.set(t, await read('open', { id: ids.get(t)! }));
    const lead = speaker(query, opened);
    if (!lead) return fallback;
    const { by, anchor } = lead;
    // Include the lead-in in case the strongest passage came midway through the assignment.
    const after = new Date(Date.parse(date(anchor)) - 14 * 86400000).toISOString().slice(0, 10);
    const active = new Set<string>();
    let snapshot: string | undefined;
    for (let page = 1; ; page++) {
      const batch = await headers(read, { by, after, order: 'oldest', limit: 50, page, snapshot });
      snapshot ??= batch.snapshot;
      for (const item of batch.sources) {
        if (ids.get(item.title) !== item.sourceId) throw new Error('Unrecognized source');
        active.add(item.title);
      }
      if (page === batch.pages) break;
      if (page >= 8) return fallback;
    }
    const runs = stretches([...ids.keys()], active);
    const current = runs.find(v => v.includes(anchor));
    if (!current) return fallback;
    const cross = /\b(other|another|different)\b/i.test(query);
    const end = current.at(-1)!;
    const later = runs.filter(v => date(v[0]!) > date(end) && (group(v[0]!) !== group(anchor)) === cross);
    const ordered = current.toSorted((a, b) => Math.abs(current.indexOf(a) - current.indexOf(anchor)) -
      Math.abs(current.indexOf(b) - current.indexOf(anchor)));
    const select = (next?: string[]) => next
      ? [...new Set([...direct.slice(0, 10), ...next.slice(0, 8), ...ordered.slice(0, 10), ...guarded])].slice(0, guarded.length)
      : guarded;
    const sustained = later.find(v => v.length >= 3);
    return { first: select(later[0]), trace: select(sustained),
      lead: { by, anchor, end, next: sustained?.[0] } };
  };
}
