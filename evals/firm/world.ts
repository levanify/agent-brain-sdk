/**
 * The building blocks of a made-up investment firm. Facts are settled here, in code, before a word is
 * written. A document is either laid out by code (`text`) or written by a model from a brief that lists
 * exactly what it must say (`brief`), so the right answer to every question is known beforehand.
 */
import { createHash } from 'node:crypto';
import type { SourceKind } from '../../src/index.js';

export interface Person { name: string; mail: string; role: string }
export const who = (p: Person): string => `${p.name} <${p.mail}>`;

export interface Brief {
  /** What kind of text it is, and how its writer writes. */
  form: string;
  words: number;
  /** Every fact it must state. Figures appear in the text exactly as here, and no others do. */
  say: string[];
}
export interface Doc {
  id: string; story: string; kind: SourceKind; title: string; author: string; people: string[];
  /** ISO, to the minute. */
  at: string;
  text?: string; brief?: Brief;
  /** An earlier email this one carries below, as mail programs do. */
  quotes?: string;
  noise?: boolean;
}

export type Type =
  /** One document says it. */
  | 'lookup'
  /** It changed; the last word counts. */
  | 'latest'
  /** It changed; what held at an earlier date is asked. */
  | 'past'
  /** Documents disagree, and the reader has to know which one to go by, and why. */
  | 'conflict'
  /** Several documents, or several deals, have to be put together. */
  | 'across'
  /** Who said it matters more than what was said. */
  | 'source'
  /** Nobody wrote it down, but it follows from papers that never mention each other. */
  | 'insight'
  /** Nobody wrote it down and nothing tells. The right answer says so. */
  | 'absent';
export interface Question {
  id: string; story: string; type: Type; by: string; ask: string;
  /** Each has to be in a full answer. */
  facts: string[];
  /** What a reader who went by the wrong document would say. */
  wrong: string[];
  /** The documents that together hold the answer. */
  docs: string[];
}

const digest = (seed: string): number => createHash('sha256').update(seed).digest().readUInt32BE(0);
/** Chance that is the same on every run. */
export const pick = <T>(seed: string, from: readonly T[]): T => from[digest(seed) % from.length]!;
export const between = (seed: string, low: number, high: number, digits = 0): number => Number((low + (digest(seed) / 2 ** 32) * (high - low)).toFixed(digits));

export const addDays = (date: string, days: number): string => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
/** The next day someone would be at work. */
export const workday = (date: string): string => { const d = new Date(`${date}T00:00:00Z`).getUTCDay(); return d === 6 ? addDays(date, 2) : d === 0 ? addDays(date, 1) : date; };
export const day = (date: string): string => new Date(`${date.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const month = (date: string): string => new Date(`${date.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
export const usd = (millions: number): string => `${millions < 0 ? '-' : ''}US$${n1(Math.abs(millions))}m`;
export const n1 = (n: number): string => (n === 0 ? 0 : n).toLocaleString('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const table = (rows: (string | number)[][]): string => rows.map((r, i) => `| ${r.join(' | ')} |${i ? '' : `\n|${r.map(() => '---').join('|')}|`}`).join('\n');

type Meta = Partial<Pick<Doc, 'quotes' | 'people' | 'noise'>>;
type Body = string | Brief;

/** Everything one storyline adds. */
export class Story {
  constructor(private readonly world: World, readonly id: string) {}
  private add(slug: string, kind: SourceKind, date: string, title: string, author: string, body: Body, meta: Meta = {}): string {
    const id = `${this.id}/${slug}`;
    if (this.world.docs.some((d) => d.id === id)) throw new Error(`Two documents are called ${id}.`);
    const when = workday(date);
    let at = `${when}T${String(between(`${id}h`, 8, 18)).padStart(2, '0')}:${String(between(`${id}m`, 0, 59)).padStart(2, '0')}:00Z`;
    // An answer comes after what it answers.
    const quoted = this.world.docs.find((d) => d.id === meta.quotes);
    if (quoted && quoted.at >= at) at = new Date(Date.parse(quoted.at) + 47 * 60_000).toISOString().replace('.000', '');
    this.world.docs.push({ id, story: this.id, kind, title, author, people: [], at, ...(typeof body === 'string' ? { text: body } : { brief: body }), ...meta });
    return id;
  }
  mail(slug: string, date: string, from: Person, to: Person[], title: string, body: Body, meta: Meta = {}): string {
    return this.add(slug, 'email', date, title, who(from), body, { ...meta, people: [who(from), ...to.map(who)] });
  }
  /** A report, a file, a memo. */
  file(slug: string, date: string, from: Person, title: string, body: Body, meta: Meta = {}): string { return this.add(slug, 'document', date, title, who(from), body, meta); }
  meeting(slug: string, date: string, by: Person, others: Person[], title: string, body: Body): string { return this.add(slug, 'meeting', date, title, who(by), body, { people: [who(by), ...others.map(who)] }); }
  chat(slug: string, date: string, people: Person[], title: string, body: Body): string { return this.add(slug, 'chat', date, title, who(people[0]!), body, { people: people.map(who) }); }
  ask(type: Type, slug: string, by: Person, ask: string, facts: string[], docs: string[], wrong: string[] = []): void {
    this.world.questions.push({ id: `${this.id}/${slug}`, story: this.id, type, by: who(by), ask, facts, wrong, docs });
  }
}
export class World {
  readonly docs: Doc[] = [];
  readonly questions: Question[] = [];
  /** Names that must not turn up in a text whose brief does not mention them. */
  readonly names: string[] = [];
  story(id: string, ...names: string[]): Story { this.names.push(...names); return new Story(this, id); }
  /** What is asked has to be there, and written before the day it is asked. */
  check(): void {
    const ids = new Set(this.docs.map((d) => d.id));
    for (const q of this.questions) for (const d of q.docs) if (!ids.has(d)) throw new Error(`${q.id} rests on ${d}, which does not exist.`);
    if (new Set(this.questions.map((q) => q.id)).size !== this.questions.length) throw new Error('Two questions share an id.');
    for (const d of this.docs) {
      const quoted = d.quotes ? this.docs.find((o) => o.id === d.quotes) : null;
      if (quoted === undefined || (quoted && quoted.at >= d.at)) throw new Error(`${d.id} quotes ${d.quotes}, which is not an earlier mail.`);
      if (d.at > `${TODAY}T23:59:59Z`) throw new Error(`${d.id} is from the future.`);
    }
  }
}
/** The day all questions are asked. */
export const TODAY = '2026-11-30';
