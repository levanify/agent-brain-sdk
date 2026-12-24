/**
 * Who said which words of an email. A reply carries the mail it answers and a forward carries someone
 * else's, so the sender's address vouches only for the words the sender wrote. The rest is worth what
 * its own writer is worth, and is as old as the day it was written.
 */
import type { Trust } from '../types.js';
import { nameKey } from './entities.js';
import { trustOf } from './feed.js';
import { quotes } from './text.js';

export interface Mail { kind: string; text: string; author: string | null; people: string[]; at: Date; trust: Trust }
export interface Part { text: string; author: string | null; trust: Trust; at: Date | null; own: boolean }

/** The whole text, by who wrote it, the sender first. Anything but an email is all its author's. */
export function partsOf(mail: Mail, domains: string[]): Part[] {
  const own: Part = { text: mail.text, author: mail.author, trust: mail.trust, at: mail.at, own: true };
  if (mail.kind !== 'email') return [own];
  own.text = '';
  const lines = mail.text.split('\n').map((line): Line => {
    const marks = /^\s*(?:>\s?)+/.exec(line)?.[0] ?? '';
    return { depth: marks.split('>').length - 1, text: line.slice(marks.length) };
  });
  const parts = [own];
  /** Who writes at each depth of ">". */
  const writers: (Part | undefined)[] = [own];
  // Whoever quotes a mail could have changed it, so nothing quoted is worth more than what it stands in.
  const quoted = (depth: number, header: Header | null): Part => {
    const around = writers.slice(0, depth + 1).findLast((w) => w !== undefined)!;
    const author = header && (mail.people.find((p) => !header.author.includes('@') && nameKey(p.replace(/<.*/, '')) === nameKey(header.author)) ?? header.author);
    const theirs = trustOf({ kind: 'email', author: author ?? undefined, external: false }, domains);
    const part: Part = { text: '', author, trust: theirs < around.trust ? theirs : around.trust, at: header?.at && header.at <= mail.at ? header.at : null, own: false };
    parts.push(part);
    return part;
  };
  for (let i = 0; i < lines.length; i++) {
    const { depth, text } = lines[i]!;
    const header = headerAt(lines, i);
    if (header) {
      i += header.lines - 1;
      const below = lines.slice(i + 1).find((l) => l.text.trim())?.depth ?? depth;
      const at = Math.max(depth, below);
      const part = quoted(at, header);
      writers.length = Math.min(writers.length, at);
      writers[at] = part;
    } else (writers[depth] ??= quoted(depth, null)).text += `${text}\n`;
  }
  return parts;
}

/** The part a quote is from: the best trusted that holds it, or the least when it runs across several. */
export function saidIn(parts: Part[], quote: string): Part {
  const byTrust = [...parts].sort((a, b) => b.trust - a.trust || Number(b.own) - Number(a.own));
  return byTrust.find((p) => quotes(p.text, quote, 1)) ?? byTrust.at(-1)!;
}

interface Line { depth: number; text: string }
interface Header { author: string; at: Date | null; lines: number }

const ADDRESS = /[^\s<>()[\]:;,"']+@[^\s<>()[\]:;,"']+/;
const FROM = /^(?:from|von|de|da|van|från|fra|发件人|寄件者|寄件人|差出人)\s*[:：]\s*(\S.*)$/i;
const LABEL = /^\p{L}[\p{L} -]{0,20}\s*[:：]/u;

/** Does a mail someone else wrote begin here? "On <date>, <name> wrote:", or a block of From, Sent, To, Subject. */
function headerAt(lines: Line[], i: number): Header | null {
  const depth = lines[i]!.depth;
  const line = (n: number) => { const l = lines[i + n]; return l?.depth === depth ? l.text.replace(/[*_]/g, '').trim() : ''; };
  const from = FROM.exec(line(0))?.[1];
  if (from) {
    let n = 1;
    while (LABEL.test(line(n))) n++;
    return n >= 3 ? { author: from, at: dayIn(Array.from({ length: n - 1 }, (_, k) => line(k + 1)).join('\n')), lines: n } : null;
  }
  // Mail programs wrap this line, so it may take up to three. The shortest reading that fits is the header.
  let joined = '';
  for (let n = 0; n < 3 && line(n); n++) {
    joined += `${joined && ' '}${line(n)}`;
    if (!/[:：]$/.test(joined)) continue;
    const address = ADDRESS.exec(joined)?.[0];
    const wrote = /^on\b.*\d.*\bwrote:$/i.test(joined);
    // In a language this does not know: an address and a date, ending in a colon, with marked lines below.
    const next = lines.slice(i + n + 1).find((l) => l.text.trim());
    if (!wrote && !(address && /\d{4}|\d:\d\d/.test(joined) && next && next.depth > depth)) return null;
    return { author: address ? `<${address}>` : joined.replace(/\s*wrote:$/i, '').replace(/^.*(?:\d(?:\s*[ap]m)?|[ap]m)\b[,\s]*/i, ''), at: dayIn(joined), lines: n + 1 };
  }
  return null;
}

const MONTH = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
const DAYS = [/\b(?<y>\d{4})-(?<n>\d{2})-(?<d>\d{2})\b/, new RegExp(`\\b(?<d>\\d{1,2})(?:st|nd|rd|th)?\\s+(?<m>${MONTH}),?\\s+(?<y>\\d{4})`, 'i'), new RegExp(`\\b(?<m>${MONTH})\\s+(?<d>\\d{1,2})(?:st|nd|rd|th)?,?\\s+(?<y>\\d{4})`, 'i')];
/** A date that can be read only one way. "02/03/2026" is two days, so it is none. */
function dayIn(text: string): Date | null {
  for (const form of DAYS) {
    const g = form.exec(text)?.groups;
    const ms = g ? Date.parse(g.n ? `${g.y}-${g.n}-${g.d}` : `${g.d} ${g.m!.slice(0, 3)} ${g.y} UTC`) : NaN;
    if (!Number.isNaN(ms)) return new Date(ms);
  }
  return null;
}
