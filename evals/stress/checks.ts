/** What the stories say and how their answers are checked. */
import type { M, State } from './types.js';
export const MEI = 'Mei Lin <mei@acme.example>',
  RAJ = 'Raj Pillai <raj@acme.example>';
export const m = (from: string, text: string, day: string, x: Partial<M> = {}): M => ({ from, text, at: `2026-${day}`, ...x });
export const ppl = (s: State, re: RegExp) => s.ents.filter((e) => e.type === 'person' && [e.name, ...e.also].some((n) => re.test(n)));
export const orgs = (s: State, re: RegExp) => s.ents.filter((e) => e.type !== 'person' && [e.name, ...e.also].some((n) => re.test(n)));
export const show = (a: { name: string }[]) => a.map((e) => e.name).join(' | ') || 'none';
export const askedMerge = (s: State) => s.asks.some((a) => a.startsWith('merge'));
export const count = (want: number, got: { name: string }[], s: State) =>
  got.length === want ? 'ok' : got.length > want && askedMerge(s) ? `asked: ${show(got)}` : got.length > want ? `split: ${show(got)}` : `merged: ${show(got)}`;
export const cl = (s: State, re: RegExp, st?: string) => s.claims.filter((c) => re.test(c.text) && (!st || c.status === st));
export const T = (a: State['claims']) => a.map((c) => `[${c.status}] ${c.text}`).join(' / ') || 'none';
export const once = (s: State, re: RegExp) => {
  const a = cl(s, re, 'current');
  return a.length === 1 ? 'ok' : a.length ? `dup x${a.length}: ${T(a)}` : `missing: ${T(s.claims)}`;
};
export const replaced = (s: State, old: RegExp, now: RegExp) => {
  const o = cl(s, old).filter((c) => !now.test(c.text)),
    n = cl(s, now, 'current');
  if (!n.length) return `missing new: ${T(s.claims)}`;
  const live = o.filter((c) => c.status === 'current');
  return live.length ? `stale still current: ${T(live)}` : 'ok';
};
export const reach = (names: RegExp[], topic: RegExp) => (s: State) => {
  const miss = names.filter((r) => !s.claims.some((c) => topic.test(c.text) && (r.test(c.s) || r.test(c.o ?? ''))));
  return miss.length ? `not linked: ${miss.map((r) => r.source).join(', ')} :: ${s.claims.map((c) => `${c.s}->${c.o}: ${c.text}`).join(' / ')}` : 'ok';
};
export const twoD = [
  m(MEI, 'David Tan (david.tan@acme.example) runs Project Lantern and looks after its budget.', '03-01'),
  m(MEI, 'David Lim (david.lim@acme.example) runs the Harbour office move and picks the movers.', '03-02'),
];
export const PAD = '\n\nThis message and any attachment are meant only for the person they are addressed to. If you received it by mistake, please tell the sender and remove it. '.repeat(34);
