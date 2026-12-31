/** How things are written on the pages: dates, numbers, sizes, and the marked parts of an original. */
import type { DatedBy, FileResult, Overview, Role } from '../src/types.js';

export const day = (iso: string | null | undefined): string => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : 'date unknown');
const LIKELY: Partial<Record<DatedBy, string>> = { name: ' (by its file name)', file: ' (last saved)', mail: ' (the day of its email)' };
/** Where a date comes from that is only likely. */
export const likely = (by: DatedBy): string => LIKELY[by] ?? '';
export const number = (n: number): string => n.toLocaleString('en-GB');
export const plural = (n: number, one: string, many = `${one}s`): string => `${number(n)} ${n === 1 ? one : many}`;
export const spaced = (words: string): string => words.replaceAll('_', ' ');
export const size = (n: number): string => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} kB` : `${(n / 1e6).toFixed(1)} MB`);
export const upper = (words: string): string => words.replace(/^./, (x) => x.toUpperCase());
/** What there is to say, with commas between. */
export const listed = (...parts: readonly (string | false | null | undefined | 0)[]): string => parts.filter(Boolean).join(', ');

/** For its colour. */
export const kind = (type: string): string => (['person', 'organisation', 'project'].includes(type) ? type : 'thing');

const ROLES: readonly Role[] = ['viewer', 'editor', 'owner'];
/** The server decides too. This only leaves out what they could not do anyway. */
export const may = (me: Overview, role: Role): boolean => ROLES.indexOf(me.me.role) >= ROLES.indexOf(role);

/** What became of a file: all of it but its name. */
export const became = (r: FileResult): string => `: ${r.status === 'left_out' ? `left out. ${r.reason}` : spaced(r.status)}${r.unread ? `, not read: ${r.unread}` : ''}`;

/** The original in pieces: those that claims rest on are marked. */
export function marked(text: string, quotes: readonly string[]): { text: string; mark: boolean }[] {
  const spots = quotes.flatMap((q) => {
    const m = new RegExp(q.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)).join(String.raw`\s+`), 'i').exec(text);
    return m ? [{ from: m.index, to: m.index + m[0].length }] : [];
  }).sort((a, b) => a.from - b.from);
  const out: { text: string; mark: boolean }[] = [];
  let at = 0;
  for (const { from, to } of spots) {
    if (to <= at) continue;
    const start = Math.max(from, at);
    out.push({ text: text.slice(at, start), mark: false }, { text: text.slice(start, to), mark: true });
    at = to;
  }
  return [...out, { text: text.slice(at), mark: false }];
}
