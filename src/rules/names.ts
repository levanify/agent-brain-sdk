/** Whether two names mean the same thing, and what a name or an address says about who it is. */
import type { EntityRef } from '../types.js';

const LEGAL = /\s+(?:pte|pty|sdn|bhd|ltd|limited|inc|incorporated|llc|llp|corp|corporation|gmbh|plc|sa|ag|bv|co)$/;
const HONORIFIC = /^(?:mr|mrs|ms|miss|dr|prof|professor|sir|the)\s+/;

/** An address that belongs to a desk, not to a person. */
export const DESK = /^(?:info|contact|enquir(?:y|ies)|inquir(?:y|ies)|sales|marketing|support|help|helpdesk|service|admin|office|reception|hello|team|accounts?|billing|finance|legal|compliance|hr|jobs|careers|press|media|pr|ir|investors?|investor[._-]?relations|research|events?|news(?:letter)?|notifications?|alerts?|(?:no|do[._-]?not)[._-]?reply|mail|postmaster|webmaster)@/i;

/** The form names are compared in: no case, accents, punctuation, titles or legal endings. */
export function nameKey(name: string): string {
  let key = name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/&/g, ' and ').replace(/['’.]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  for (let before = ''; before !== key;) { before = key; key = key.replace(LEGAL, ''); }
  return key.replace(HONORIFIC, '') || key;
}
/** Words that say what someone is in one text, not who: "the Company", "Customer B", "us". In the next text they are somebody else. */
const PART = new Set(('company group firm business organisation organization corporation entity parent subsidiary borrower lender bank fund issuer seller buyer purchaser vendor supplier customer client '
  + 'investor shareholder founder owner partner manager management board team target expert analyst adviser advisor consultant contact party clinic hospital school agency department office tenant landlord lessor lessee licensor licensee guarantor contractor subcontractor employer employee insurer insured trustee building premises property site we us our they them you i me it a an the').split(' '));
export const isPart = (key: string): boolean => key.split(' ').every((w) => PART.has(w) || w.length === 1 || /^\d+$/.test(w));
/** An address that spells a name out, as a pattern for Postgres: rumi.tan@, tan_rumi@ and rumitan2@ are Rumi Tan. Many mails carry nothing but the address. */
export function spelling(name: string): string | null {
  const own = nameKey(name).split(' ').filter((w) => w.length > 1);
  const [first, last] = [own[0], own.at(-1)];
  if (own.length < 2 || !own.every((w) => /^[a-z0-9]+$/.test(w))) return null;
  const spelt = (a: string, b: string) => `${a}([._-]+[a-z0-9]+)*[._-]+${b}|${a}${b}`;
  return `(^|[^a-z0-9._+-])(${spelt(first!, last!)}|${spelt(last!, first!)})[0-9]*@`;
}
export const mailNameKey = (address: string): string => `@${address.trim().toLowerCase()}`;
export const mailOf = (who: string): string | null => /<\s*([^\s<>@]+@[^\s<>@]+)\s*>\s*$/.exec(who)?.[1]?.toLowerCase() ?? (/^\s*([^\s<>@]+@[^\s<>@]+)\s*$/.exec(who)?.[1]?.toLowerCase() ?? null);

/** Do two names plausibly mean the same thing? One contains the other's words, or is its initials. A letter stands for one word, and not for one already matched. */
export function namesAgree(a: string, b: string): boolean {
  const [x, y] = [nameKey(a).split(' '), nameKey(b).split(' ')].sort((p, q) => p.length - q.length) as [string[], string[]];
  const left = [...y];
  const take = (fits: (v: string) => boolean): boolean => { const i = left.findIndex(fits); if (i >= 0) left.splice(i, 1); return i >= 0; };
  const rest = x.filter((w) => !take((v) => v === w));
  if (rest.every((w) => take((v) => (w.length === 1 && v.startsWith(w)) || (v.length === 1 && w.startsWith(v))))) {
    // "George W. Bush" is not George Washington: the W speaks for the surname of the one, and nothing for that of the other.
    return !(y.at(-1)!.length > 1 && left.includes(y.at(-1)!) && rest.some((w) => w.length > 1));
  }
  return x.length === 1 && x[0]!.length > 1 && x[0] === y.map((w) => w[0]).join('');
}

/** One slip of the keyboard apart: a letter more, less or other, or two swapped, in one word of a name that is otherwise the same. */
export function nearlySame(a: string, b: string): boolean {
  const [x, y] = [nameKey(a).split(' '), nameKey(b).split(' ')];
  const odd = x.flatMap((w, i) => (w === y[i] ? [] : [i]));
  if (x.length !== y.length || odd.length !== 1) return false;
  const [v, w] = [x[odd[0]!]!, y[odd[0]!]!].sort((p, q) => p.length - q.length) as [string, string];
  if (v.length < 4 || w.length - v.length > 1 || /\d/.test(v + w)) return false;
  let i = 0;
  while (i < v.length && v[i] === w[i]) i++;
  return v.slice(i + (v.length === w.length ? 1 : 0)) === w.slice(i + 1) || (v.length === w.length && v[i] === w[i + 1] && v[i + 1] === w[i] && v.slice(i + 2) === w.slice(i + 2));
}

/** First names that are short for one another and do not begin alike. */
const SHORT = ['bob bobby rob robert', 'bill billy will william', 'dick rick richard', 'jim jimmy james', 'jack john', 'ted ned ed eddie edward', 'peggy meg maggie margaret', 'liz beth betty lisa elizabeth', 'tony anthony antonio',
  'mick mike michael', 'chuck charlie charles', 'hank harry henry', 'sasha alex alexander alexandra', 'tom tommy thomas', 'joe joseph', 'pepe jose', 'paco frank francisco francis', 'larry lawrence laurence', 'drew andrew',
  'becky rebecca', 'bella isabella', 'gene eugene', 'kit chris christopher', 'nate nathan jonathan', 'sam samantha samuel', 'kate katie kathy katherine catherine kathryn'].map((l) => l.split(' '));
/** "Kate O'Brien" and "Katherine O'Brien", "Gianluca" and "Gian Luca": likely one person, and not sure enough to join them. */
export function maybeSame(a: string, b: string): boolean {
  const [x, y] = [nameKey(a), nameKey(b)];
  if (x !== y && x.replaceAll(' ', '') === y.replaceAll(' ', '')) return true;
  const [v, w] = [x.split(' '), y.split(' ')];
  const [p, q] = [v.filter((t) => !w.includes(t)), w.filter((t) => !v.includes(t))];
  if (v.length < 2 || v.length !== w.length || p.length !== 1 || q.length !== 1) return false;
  return (p[0]!.length > 2 && q[0]!.length > 2 && p[0]!.slice(0, 3) === q[0]!.slice(0, 3)) || SHORT.some((l) => l.includes(p[0]!) && l.includes(q[0]!));
}

/** A name of one word says too little about who a person is. In scripts written without spaces a whole name is one word. */
export const isWhole = (name: string): boolean => { const key = nameKey(name); return key.includes(' ') || /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]{2,}$/u.test(key); };
export interface Known extends EntityRef { names: string[]; mails: string[] }

/**
 * Find or make the entity a text speaks of. `mayRename` says whether this source has the standing to
 * give a known entity a name nothing like the ones it has.
 */
/** What these names are looked up by. What is not a person is also found when its name is written as one word: "Harrow Bay" at harrowbay.example. */
export const nameKeys = (names: string[], person = true): string[] => [...new Set(names.map(nameKey).filter((k) => k && !isPart(k)).flatMap((k) => (person ? [k] : [k, joined(k)])))];
export const joined = (key: string): string => key.replaceAll(' ', '');

/** The address in these headers that stands beside exactly one of these names. With several, `said` tells which. */
export function addressOf(names: string[], people: string[], said: string | null): string | null {
  const keys = nameKeys(names).filter(isWhole).flatMap(turned);
  const all = [...new Set(people.flatMap((p) => (keys.includes(nameKey(p.replace(/<[^>]*>\s*$/, ''))) ? mailOf(p) ?? [] : [])))];
  return said && all.includes(said) ? said : all.length === 1 ? all[0]! : null;
}
export const agreeWith = (name: string, k: Known): boolean => [k.name, ...k.names].some((m) => namesAgree(name, m));

/** A name with its last word first, or its first word last: "Tan, David" and "David Tan". */
export const turned = (key: string): string[] => { const w = key.split(' '); return [...new Set([key, [...w.slice(1), w[0]!].join(' '), [w.at(-1)!, ...w.slice(0, -1)].join(' ')])]; };

/** One name is the beginning of the other, as "Kestrel" is of "Kestrel Robotics", or its end after a word that says what it is, as in "Project Lantern". */
export function startsAlike(a: string, b: string): boolean {
  const [x, y] = [nameKey(a).replace(/^project /, ''), nameKey(b).replace(/^project /, '')].sort((p, q) => p.length - q.length) as [string, string];
  const beginnings = y.split(' ').map((_, i, all) => all.slice(0, i + 1).join(''));
  return x.length > 1 && !isPart(x) && beginnings.includes(joined(x));
}
