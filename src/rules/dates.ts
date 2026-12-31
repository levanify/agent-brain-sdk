/**
 * When something was written, as it says itself. A fact is as old as its source, so a wrong day here makes an old fact
 * look new. A day that can be read two ways, or that nothing shows, is no day: "unknown" is better than a guess.
 */
import type { DatedBy } from '../types.js';
import { quotes } from './text.js';

/** The day a source was written, for reading: `at` always holds one to sort by, which for some is only the day it was fed. */
export const written = (table: string): string => `case when ${table}.dated_by <> 'added' then ${table}.at end`;
/** The days that a source shows itself, or that whoever fed it gave. The others are only likely. */
export const isSure = (by: DatedBy): boolean => by === 'given' || by === 'text';

const MONTH = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
const DAYS = [/\b(?<y>\d{4})-(?<n>\d{2})-(?<d>\d{2})\b/, new RegExp(`\\b(?<d>\\d{1,2})(?:st|nd|rd|th)?\\s+(?<m>${MONTH}),?\\s+(?<y>\\d{4})`, 'i'), new RegExp(`\\b(?<m>${MONTH})\\s+(?<d>\\d{1,2})(?:st|nd|rd|th)?,?\\s+(?<y>\\d{4})`, 'i')];
/** A date that can be read only one way. "02/03/2026" is two days, so it is none. */
export function dayIn(text: string): Date | null {
  for (const form of DAYS) {
    const g = form.exec(text)?.groups;
    const ms = g ? Date.parse(g.n ? `${g.y}-${g.n}-${g.d}` : `${g.d} ${g.m!.slice(0, 3)} ${g.y} UTC`) : NaN;
    if (!Number.isNaN(ms)) return new Date(ms);
  }
  return null;
}
/** The same, with the hour if there is one. Without a zone it is no other day on a server that stands elsewhere. */
export function momentIn(text: string): Date | null {
  const day = dayIn(/^\d{4}-\d{2}-\d{2}/.exec(text)?.[0] ?? text);
  const ms = Date.parse(/(?:Z|[+-]\d{2}:?\d{2}|UTC|GMT)$/.test(text) ? text : `${text} UTC`);
  return day && !Number.isNaN(ms) ? new Date(ms) : day;
}

const TOP_LINES = 15;
/** The date of a letter or a note: a line near the top that is a date and nothing else, or says that it is the date. */
export function dateAtTop(text: string, now: Date): Date | null {
  const lines = text.slice(0, 4000).split('\n').map((l) => l.replace(/[*_#>|]/g, '').trim()).filter(Boolean).slice(0, TOP_LINES);
  for (const line of lines) {
    const said = /^(?:date|dated|datum|fecha|data|日期)\s*[:：]\s*(.{6,40})$/i.exec(line)?.[1] ?? (line.length <= 40 ? line : '');
    const day = dayIn(said);
    // "12 March 2023", "Sunday, 12 March 2023" and "Singapore, 12 March 2023", but not "Due 12 March 2023".
    if (day && (said !== line || /^(?:\p{L}+,\s*)?[\d\p{L}]+[\s.,-]+[\d\p{L}]+[\s.,-]+\d+$/u.test(line)) && soFar(day, now)) return day;
  }
  return null;
}
export function dateInName(name: string, now: Date): Date | null {
  const n = /(?<!\d)((?:19|20)\d\d)([-_. ]?)(0[1-9]|1[0-2])\2(0[1-9]|[12]\d|3[01])(?!\d)/.exec(name);
  const day = n ? dayIn(`${n[1]}-${n[3]}-${n[4]}`) : dayIn(name.replace(/[_-]+/g, ' '));
  return day && soFar(day, now) ? day : null;
}
/** Nothing here was written tomorrow. A day more, for those east of us. */
export const soFar = (day: Date, until: Date): boolean => day.getTime() <= until.getTime() + 86_400_000 && day.getUTCFullYear() >= 1970;

const LANGUAGES = ['en', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'sv', 'pl', 'id', 'vi'];
const MONTHS = Array.from({ length: 12 }, (_, m) => [...new Set(LANGUAGES.flatMap((l) => (['long', 'short'] as const).flatMap((month) => [{ month, timeZone: 'UTC' }, { month, day: 'numeric' as const, timeZone: 'UTC' }].map((how) =>
  new Intl.DateTimeFormat(l, how).formatToParts(new Date(Date.UTC(2020, m, 15))).find((p) => p.type === 'month')!.value))))]
  .map((n) => n.toLowerCase().replace(/\.$/, '')).filter((n) => /^\p{L}{3}/u.test(n)));
/**
 * Do these words name this day? The check of a day a model gives. Either order of day and month will do: which one is
 * meant is for the model to say. Without a year in the words, `year` is the one they are known to be from.
 */
export function saysDay(text: string, at: Date, year?: number): boolean {
  const [y, m, d] = [at.getUTCFullYear(), at.getUTCMonth() + 1, at.getUTCDate()];
  const [yy, mm, dd, name] = [`(?:${y}|'?${String(y).slice(2)})`, `0?${m}`, `0?${d}`, `(?:${MONTHS[m - 1]!.join('|')})\\.?`];
  const [a, b, c, gap] = ['(?<![\\d./-])', '(?![\\d])', '[-/. ]\\s?', '[\\s,.-]{0,3}'];
  const ordinal = `${dd}(?:st|nd|rd|th|\\.|º)?`;
  const [before, after] = [`${ordinal}[\\s-]*(?:of |de |day of )?${name}`, `${name}[\\s-]*${ordinal}`];
  const forms = [
    `${a}${y}${c}${mm}${c}${dd}${b}`, `${a}${dd}${c}${mm}${c}${yy}${b}`, `${a}${mm}${c}${dd}${c}${yy}${b}`, `${y}\\s*年\\s*${mm}\\s*月\\s*${dd}\\s*日`,
    `${a}${before}${gap}(?:de |del )?${yy}${b}`, `(?<!\\p{L})${after}${b}${gap}${yy}${b}`,
    ...(d === 1 ? [`(?<!\\p{L})${name}${gap}(?:de )?${y}${b}`, `${a}${mm}/${y}${b}`, `${a}${y}-0?${m}(?![-\\d])`] : []),
    ...(year === y ? [`${a}${before}(?!\\p{L})`, `(?<!\\p{L})${after}${b}`, `${mm}\\s*月\\s*${dd}\\s*日`, `${a}(?:${dd}[/.]${mm}|${mm}[/.]${dd})(?![\\d/.]\\d|\\d)`] : []),
  ];
  return new RegExp(forms.join('|'), 'iu').test(text.normalize('NFKC'));
}

/** The day a model says a text was written, if the text shows it, it can be, and nobody gave a surer one. */
export function dayShown(w: { date: string; quote: string }, text: string, source: { dated_by: DatedBy; fed_at: Date }): Date | null {
  const at = /^\d{4}-\d{2}-\d{2}$/.test(w.date) ? new Date(w.date) : null;
  return at && !Number.isNaN(at.getTime()) && !isSure(source.dated_by) && soFar(at, source.fed_at) && quotes(text, w.quote, 4) && saysDay(w.quote, at) ? at : null;
}

/** The moment that a text or a number stands for. Never the present one: that comes from the clock of whoever asks. */
export const momentOf = (said: string | number | Date): Date => new Date(said);
