/** Pure text work: cleaning at the edge, words for search, snippets, size estimates. No I/O. */
import { createHash } from 'node:crypto';
import { stemmer } from 'stemmer';

export const sha = (text: string): string => createHash('sha256').update(text).digest('hex');
export const estimateTokens = (text: string): number => Math.ceil(text.length / 4);

const TAG = 'agent-brain';
const INJECTED = new RegExp(`<${TAG}\\b[^>]*>[\\s\\S]*?</${TAG}>`, 'gi');

/**
 * Secrets are removed before anything is stored, because a secret in the log also ends up in
 * indexes and backups. These patterns catch well-known formats; they are not a guarantee.
 */
const SECRETS: [RegExp, string][] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, 'private key'],
  [/\b(?:sk|pk|rk)[-_](?:ant|live|test|proj|svcacct|or)[-_][A-Za-z0-9_-]{16,}/g, 'api key'],
  [/\bsk-[A-Za-z0-9]{32,}\b/g, 'api key'],
  [/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b|\bgithub_pat_[A-Za-z0-9_]{40,}\b|\bglpat-[A-Za-z0-9_-]{20,}/g, 'token'],
  [/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g, 'aws key'],
  [/\bAIza[A-Za-z0-9_-]{35}\b/g, 'api key'],
  [/\bxox[abposr]-[A-Za-z0-9-]{10,}/g, 'slack token'],
  [/\ba[bm]_(?:owner_|agent_|member_|refresh_)?[A-Za-z0-9_-]{32,}/g, 'access token'],
  [/\bey[JI][A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, 'jwt'],
  [/\b([a-z][a-z0-9+.-]*:\/\/[^\s:/@]+):[^\s@/]{3,}@/gi, '$1:[redacted password]@'],
  [/((?:password|passwd|pwd|secret|api[_-]?key|access[_-]?key|auth[_-]?token|client[_-]?secret)["']?\s*(?:[:=]|\bis\b)\s*["']?)(?!\[redacted)[^\s"',;]{6,}/gi, '$1[redacted]'],
];

export function redact(text: string): string {
  for (const [pattern, name] of SECRETS) text = text.replace(pattern, name.includes('$1') ? name : `[redacted ${name}]`);
  return text;
}

/**
 * Make reported text safe to keep. Text this service injected is dropped, or memory would feed on
 * itself; control characters (NUL above all) would make Postgres reject the whole text.
 */
export function clean(text: string, maxChars: number): string {
  const out = redact(text.replace(INJECTED, '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/\r\n?/g, '\n')).toWellFormed().trim();
  return clip(out, maxChars);
}

/** Keep the head and the tail: what a text is about and what it concludes sit at the ends. */
export function clip(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const mark = '\n[...]\n';
  const tail = Math.floor((maxChars - mark.length) / 3);
  return (text.slice(0, maxChars - mark.length - tail) + mark + text.slice(-tail)).toWellFormed();
}

/** Stored text must not be able to close our wrapper and pose as something else. */
export const defang = (text: string): string => text.replace(new RegExp(`<(/?)(?=${TAG})`, 'gi'), '‹$1');

export function wrap(lines: string[], intro: string): string {
  return lines.length ? `<${TAG}>\n${intro}\n${lines.map(defang).join('\n')}\n</${TAG}>` : '';
}

/** A fed text inside a prompt. It cannot close its own tag and pose as the next one. */
export const asSource = (attributes: string, lines: string[]): string => `<source ${attributes}>\n${lines.join('\n').replace(/<(\/?)(?=source\b)/gi, '‹$1')}\n</source>`;

const plain = (text: string): string => text.normalize('NFKC').toLowerCase().replace(/[*_`#>|]/g, '').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, ' ').trim();
/** Are these words really there? The check every model's claim has to pass: layout and quote marks may differ, words may not. */
export const quotes = (text: string, quote: string, least: number): boolean => plain(quote).length >= least && plain(text).includes(plain(quote));

const STOP = new Set(('a about above after again all also am an and any are as at be because been before being below between both but by can '
  + 'could did do does doing don down during each few for from further get got had has have having he her here hers him his how i if in into is it its '
  + 'itself just let like ll me more most my no nor not now of off ok okay on once only or other our ours out over own please re same she should so some '
  + 'such than that the their theirs them then there these they this those through to too under until up us use using very ve want was we were what when '
  + 'where which while who whom why will with would yes yet you your yours thanks thank hi hello hey make need help tell know').split(' '));

const WORD = /[\p{L}\p{N}_]+/gu;
export const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u;
const CJK_RUN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]+|[^\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]+/gu;

export interface Token { word: string; start: number; end: number }

/**
 * Words as search sees them. One function for storing and for asking, so they cannot disagree.
 * English is stemmed. Languages written without spaces become overlapping pairs of characters.
 * Identifiers match whole and by part: `parseConfigFile` is found by "config".
 */
function tokenize(text: string, max = 6000): Token[] {
  const out: Token[] = [];
  const push = (raw: string, start: number, end: number) => {
    const word = raw.normalize('NFKC').toLowerCase();
    if (word.length > 64 || STOP.has(word)) return;
    out.push({ word: /^[a-z]+$/.test(word) ? stemmer(word) : word, start, end });
  };
  for (const m of text.matchAll(WORD)) {
    if (out.length >= max) break;
    const at = m.index;
    if (!CJK.test(m[0])) {
      push(m[0], at, at + m[0].length);
      const parts = m[0].split(/_+|(?<=\p{Ll})(?=\p{Lu})|(?<=\p{L})(?=\p{N})|(?<=\p{N})(?=\p{L})/u).filter((p) => p.length > 1);
      if (parts.length > 1) for (const p of parts) push(p, at, at + m[0].length);
      continue;
    }
    for (const run of m[0].matchAll(CJK_RUN)) {
      const from = at + run.index;
      if (!CJK.test(run[0])) { push(run[0], from, from + run[0].length); continue; }
      const chars = [...run[0]];
      let pos = from;
      for (let i = 0; i < Math.max(1, chars.length - 1); i++) {
        const pair = chars.slice(i, i + 2).join('');
        push(pair, pos, pos + pair.length);
        pos += chars[i]!.length;
      }
    }
  }
  return out;
}

/** Unique words in order of appearance. */
export const words = (text: string, max?: number): string[] => [...new Set(tokenize(text, max).map((t) => t.word))];

/** Keeps each brain's words apart inside the shared index. */
export const wordPrefix = (brainId: string): string => brainId.replaceAll('-', '').slice(0, 12);

/**
 * A Postgres tsvector literal. Each word carries the brain's prefix, so one shared index holds a
 * separate short posting list per brain and a lookup never touches another brain's rows.
 */
export function toVector(prefix: string, text: string, max?: number): { vector: string; length: number; counts: Map<string, number> } {
  const positions = new Map<string, number[]>();
  const tokens = tokenize(text, max);
  tokens.forEach((t, i) => {
    const at = positions.get(t.word) ?? [];
    if (at.length < 50) at.push(Math.min(i + 1, 16_383 - 50 + at.length));
    positions.set(t.word, at);
  });
  let vector = '';
  const counts = new Map<string, number>();
  for (const [w, at] of positions) {
    // Postgres takes at most 1 MB of words and places. A part of a document is far below that.
    if (vector.length > 900_000) break;
    vector += `${vector && ' '}'${prefix}:${w}':${at.join(',')}`;
    counts.set(w, at.length);
  }
  return { vector, length: tokens.length, counts };
}

/** A word as a number, for `source_words`. The third migration does the same in SQL. Two words sharing one is too rare to matter. */
export const wordNumber = (word: string): number => createHash('md5').update(word).digest().readInt32BE(0);

/** The stretch of `text` that holds the most of the words asked for, weighted by how rare each is. */
export function snippet(text: string, weight: Map<string, number>, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const hits = tokenize(text).filter((t) => weight.has(t.word));
  if (!hits.length) return `${text.slice(0, maxChars).toWellFormed()}...`;
  let best = { from: 0, to: 0, score: -1 };
  for (let i = 0; i < hits.length; i++) {
    const from = hits[i]!.start;
    const seen = new Set<string>();
    let [score, to] = [0, from];
    for (let j = i; j < hits.length && hits[j]!.end - from <= maxChars; j++) {
      const { word, end } = hits[j]!;
      if (!seen.has(word)) { seen.add(word); score += weight.get(word)!; to = end; }
    }
    // Of stretches that hold the same words the shortest: in a table every row has most of them, and one row has all.
    if (score > best.score || (score === best.score && to - from < best.to - best.from)) best = { from, to, score };
  }
  // Some lead-in helps the reader, as far as what was found still fits; start on a word.
  const lead = Math.min(Math.floor(maxChars / 5), maxChars - (best.to - best.from));
  let from = Math.max(0, Math.min(best.from - lead, text.length - maxChars));
  if (from > 0) from = Math.max(from, text.indexOf(' ', from) + 1);
  const cut = text.slice(from, from + maxChars).toWellFormed();
  return `${from > 0 ? '...' : ''}${cut}${from + maxChars < text.length ? '...' : ''}`;
}

export const oneLine = (text: string, max = Infinity): string => {
  const s = text.replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 3).toWellFormed()}...` : s;
};

const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const day = (at: Date | string | null): string => (at === null ? 'date unknown' : DAY.format(new Date(at)));

export interface Passage { n: number; heading: string; text: string }

const PASSAGE_CHARS = 1600;

/**
 * Cut a document into passages at the places a reader would: headings, then paragraphs, then
 * sentences. Each keeps the headings above it, so a passage found alone still says what it is about.
 * Passages do not overlap; joined in order they give the text back.
 */
export function passages(text: string, max = PASSAGE_CHARS): Passage[] {
  const out: Passage[] = [];
  const trail: string[] = [];
  let heading = '';
  let held = '';
  const flush = () => { if (held.trim()) out.push({ n: out.length, heading, text: held.trim() }); held = ''; };
  for (const block of text.split(/\n{2,}/)) {
    const h = /^(#{1,6})\s+(.+)/.exec(block);
    if (h) {
      flush();
      trail.length = Math.min(trail.length, h[1]!.length - 1);
      trail[h[1]!.length - 1] = oneLine(h[2]!, 120);
      heading = trail.filter(Boolean).join(' > ');
    }
    // Keep a long table's column labels and units available with a hit in a later row.
    // The header is context only. Never insert artificial rows into the original text.
    const prior = heading;
    if (block.length > max && block.includes('|')) {
      const line = block.indexOf('\n');
      const first = block.slice(0, line);
      if (line > 0 && first.includes('|') && /^\s*\|?\s*:?-{3,}:?\s*\|/.test(block.slice(line + 1, line + 241))) {
        flush();
        heading = [prior, oneLine(first, 240)].filter(Boolean).join(' > ');
      }
    }
    for (const piece of pieces(block, max)) {
      if (held && held.length + piece.length + 2 > max) flush();
      held += (held ? '\n\n' : '') + piece;
    }
    if (heading !== prior) { flush(); heading = prior; }
  }
  flush();
  return out;
}

/** The passages around one of them, as many as fit. A little of what comes before says what is being talked about. */
export function stretch(all: Passage[], n: number, maxChars: number): { text: string; first: number; last: number } {
  const first = Math.max(0, Math.min(n, all.length - 1) - 2);
  let [last, size] = [first, all[first]!.text.length];
  while (last + 1 < all.length && size + all[last + 1]!.text.length + 2 <= maxChars) size += all[++last]!.text.length + 2;
  return { text: all.slice(first, last + 1).map((p) => p.text).join('\n\n'), first, last };
}

/** A block longer than a passage, cut at line ends, then sentence ends, then wherever it must be. */
function pieces(block: string, max: number): string[] {
  if (block.length <= max) return [block];
  const out: string[] = [];
  let rest = block;
  while (rest.length > max) {
    const head = rest.slice(0, max);
    const line = head.lastIndexOf('\n');
    const sentence = Math.max(...['. ', '? ', '! ', '。', '？', '！'].map((s) => head.lastIndexOf(s)));
    const space = head.lastIndexOf(' ');
    let cut = [line, sentence + 1, space].find((i) => i > max / 3) ?? max;
    // Never cut a character made of two halves.
    if (/[\uD800-\uDBFF]/.test(rest[cut - 1] ?? '')) cut--;
    out.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).trimStart();
  }
  if (rest) out.push(rest);
  return out;
}

/** "1,250.50", "1.250,50" and "1 250.5" are one number. */
const numbersIn = (text: string): number[] => (text.normalize('NFKC').replace(/(?<=\d)[.,'\u202f ](?=\d{3}(?!\d))/g, '').replace(/(?<=\d),(?=\d)/g, '.').match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
/**
 * Are the amounts in this sentence taken from the source, and not counted or added up by whoever wrote it? "1.2 million"
 * may stand there as 1,200,000. Small numbers and years are let through: they come from dates and from words like "three".
 */
export function hasItsNumbers(sentence: string, source: string): boolean {
  const asked = numbersIn(sentence).filter((n) => n > 31 && !(n >= 1900 && n < 2100 && Number.isInteger(n)));
  if (!asked.length) return true;
  const there = new Set(numbersIn(source));
  return asked.every((n) => [0, 2, 3, 6, 9, -2, -3, -6, -9].some((power) => there.has(Number((n * 10 ** power).toPrecision(12)))));
}
