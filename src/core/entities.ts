/**
 * Who is who. Rules decide what rules can: an address and a name that agree identify a person, an exact name
 * identifies a thing. A model's opinion is taken only where the names agree with it. Two people who share a name are
 * never joined on that alone. Anything doubtful becomes a question for an owner, and every merge can be undone.
 */
import { newId } from '../ids.js';
import { BrainError, type EntityId, type EntityRef, type SourceId } from '../types.js';
import type { BrainSql } from './db.js';
import { words } from './text.js';

const LEGAL = /\s+(?:pte|pty|sdn|bhd|ltd|limited|inc|incorporated|llc|llp|corp|corporation|gmbh|plc|sa|ag|bv|co)$/;
const HONORIFIC = /^(?:mr|mrs|ms|miss|dr|prof|professor|sir|the)\s+/;

/** An address that belongs to a desk, not to a person. */
const DESK = /^(?:info|contact|enquir(?:y|ies)|inquir(?:y|ies)|sales|marketing|support|help|helpdesk|service|admin|office|reception|hello|team|accounts?|billing|finance|legal|compliance|hr|jobs|careers|press|media|pr|ir|investors?|investor[._-]?relations|research|events?|news(?:letter)?|notifications?|alerts?|(?:no|do[._-]?not)[._-]?reply|mail|postmaster|webmaster)@/i;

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

export interface Groups {
  /** The entity that stands for this one. */
  readonly root: (id: EntityId) => EntityId;
  /** Everything merged with this one, the one that stands for them first. */
  readonly members: (id: EntityId) => EntityId[];
}
/** Merged entities point at the one that stands for them. Everything reads through this map. */
export async function groups(sql: BrainSql): Promise<Groups> {
  const { rows } = await sql.query<{ id: EntityId; merged_into: EntityId }>('select id, merged_into from entities where brain_id = $1 and merged_into is not null', [sql.brainId]);
  const parent = new Map(rows.map((r) => [r.id, r.merged_into]));
  const root = (id: EntityId) => { while (parent.has(id)) id = parent.get(id)!; return id; };
  const under = new Map<EntityId, EntityId[]>();
  for (const id of parent.keys()) under.set(root(id), [...(under.get(root(id)) ?? []), id]);
  return { root, members: (id) => [root(id), ...(under.get(root(id)) ?? [])] };
}

export interface Known extends EntityRef { names: string[]; mails: string[] }

/** Entities the text may be about: named in it, or sharing a word with it. The closest come first. */
export async function mentioned(sql: BrainSql, text: string, people: string[], limit: number): Promise<Known[]> {
  // "We" in a mail from mei@harrow-bay.example is Harrow Bay, whether or not the text says so.
  const domains = [...new Set(people.flatMap((p) => mailOf(p)?.split('@')[1]!.split('.').slice(0, -1) ?? []).map((l) => l.replaceAll('-', '')).filter((l) => l.length > 2))];
  const flat = ` ${nameKey(text)} ${domains.join(' ')} `;
  const mails = people.flatMap((p) => mailOf(p) ?? []).map(mailNameKey);
  // Many surnames are two or three letters long, and so are many little words. A name has a capital.
  const short = (`${text}\n${people.join('\n')}`.match(/(?<!\p{L})\p{Lu}\p{L}{1,2}(?!\p{L})/gu) ?? []).filter((w) => words(w).length).map(nameKey);
  const { rows } = await sql.query<{ entity_id: EntityId; key: string }>(
    `select entity_id, key from names where brain_id = $1 and (key = any($2::text[]) or position(' ' || key || ' ' in $3) > 0 or (key not like '@%' and string_to_array(key, ' ') && $4::text[]))`,
    [sql.brainId, [...mails, ...domains], flat, [...new Set([...flat.split(' ').filter((w) => w.length > 3), ...short])]]);
  const { root } = await groups(sql);
  const score = new Map<EntityId, number>();
  for (const r of rows) {
    const id = root(r.entity_id);
    score.set(id, Math.max(score.get(id) ?? 0, r.key.startsWith('@') ? 3 : flat.includes(` ${r.key} `) ? 2 : 1));
  }
  return describe(sql, [...score].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([id]) => id));
}

export async function describe(sql: BrainSql, ids: EntityId[]): Promise<Known[]> {
  if (!ids.length) return [];
  const { root, members } = await groups(sql);
  const all = [...new Set(ids.flatMap(members))];
  const rows = (await sql.query<EntityRef>('select id, type, name from entities where brain_id = $1 and id = any($2::text[])', [sql.brainId, all])).rows;
  const names = (await sql.query<{ entity_id: EntityId; key: string; name: string }>('select entity_id, key, name from names where brain_id = $1 and entity_id = any($2::text[]) order by name', [sql.brainId, all])).rows;
  const byId = new Map(rows.map((r) => [r.id, r]));
  const called = Map.groupBy(names, (n) => root(n.entity_id));
  return [...new Set(ids.map(root))].flatMap((id) => {
    const e = byId.get(id);
    if (!e) return [];
    const own = called.get(id) ?? [];
    return [{ ...e, names: [...new Set(own.filter((n) => !n.key.startsWith('@')).map((n) => n.name))].filter((n) => n !== e.name), mails: own.filter((n) => n.key.startsWith('@')).map((n) => n.name) }];
  });
}

export interface Seen {
  type: string; name: string; also: string[]; mail: string | null; known: Known | null; renamed: boolean;
  /** Known ones the organiser was shown and says are someone else, though the name fits. */
  not: EntityId[];
  /** Everything it was shown, the likeliest first. */
  shown: Known[];
}

/**
 * Find or make the entity a text speaks of. `mayRename` says whether this source has the standing to
 * give a known entity a name nothing like the ones it has.
 */
/** What these names are looked up by. What is not a person is also found when its name is written as one word: "Harrow Bay" at harrowbay.example. */
export const nameKeys = (names: string[], person = true): string[] => [...new Set(names.map(nameKey).filter((k) => k && !isPart(k)).flatMap((k) => (person ? [k] : [k, joined(k)])))];
const joined = (key: string): string => key.replaceAll(' ', '');

export async function resolve(sql: BrainSql, seen: Seen, sourceId: SourceId, mayRename: (id: EntityId) => Promise<boolean>): Promise<EntityId> {
  const own = [seen.name, ...seen.also.filter((n) => !isPart(nameKey(n)))];
  const isPerson = seen.type === 'person';
  const keys = nameKeys(own, isPerson);
  const agree = (k: Known) => own.some((n) => [k.name, ...k.names].some((m) => namesAgree(n, m) || (!isPerson && joined(nameKey(n)) === joined(nameKey(m)))));
  const mail = seen.mail && !DESK.test(seen.mail) ? seen.mail : null;
  const doubts: { id: EntityId; reason: string }[] = [];
  const whole = !isPerson || own.some(isWhole);
  const wholly = (k: Known) => !isPerson || [k.name, ...k.names].some(isWhole);

  // The number of a known one is easily mistaken for the next in the list. If the name is not its own but that of another, the name counts.
  const known = seen.known && !agree(seen.known) && !seen.renamed && (await byKeys(sql, [nameKey(seen.name)])).some((k) => k.type === seen.type && k.id !== seen.known!.id) ? null : seen.known;

  // An address and a name together identify. An address alone may be shared, by a couple or by someone's assistant.
  const at = mail ? await byKeys(sql, [mailNameKey(mail)]) : [];
  let id: EntityId | null = at.find((k) => agree(k) || k.id === known?.id || own.some((n) => [k.name, ...k.names].some((m) => maybeSame(n, m))))?.id ?? null;
  const sharing = id ? [] : at.filter((k) => k.type === seen.type);
  const strangers = (k: Known) => isPerson && !!mail && k.mails.length > 0 && !k.mails.includes(mail);
  // Known by the address, and now by a name that somebody at another address goes by already.
  const joinedAt = at.find((k) => k.id === id);
  if (joinedAt && isPerson && whole && ![joinedAt.name, ...joinedAt.names].some((m) => nameKey(m) === nameKey(seen.name))) {
    const others = (await byKeys(sql, turned(nameKey(seen.name)))).filter((k) => k.id !== id && k.type === seen.type && strangers(k));
    if (others.length <= MOST_NAMESAKES) for (const k of others) doubts.push({ id: k.id, reason: `Same name, different address: ${k.mails.join(', ')} and ${seen.mail}.` });
  }

  if (!id && known) {
    const k = known;
    if (strangers(k)) doubts.push({ id: k.id, reason: `Same name, different address: ${k.mails.join(', ')} and ${seen.mail}.` });
    // A David who turns out to be David Tan may as well be David Lim.
    else if (whole && !wholly(k)) doubts.push({ id: k.id, reason: `"${k.name}" is all that is known of the one, and it fits "${seen.name}".` });
    else if (agree(k)) {
      const fresh = nameKeys(own).filter((key) => ![k.name, ...k.names].some((m) => namesAgree(key, m)));
      if (!fresh.length || await mayRename(k.id)) id = k.id;
      else doubts.push({ id: k.id, reason: `A source from outside says "${k.name}" is also called "${seen.name}".` });
    } else if (await mayRename(k.id)) id = k.id;
    else doubts.push({ id: k.id, reason: `The organiser thinks "${seen.name}" is "${k.name}", but the names do not agree.` });
  }
  if (!id && !doubts.length) {
    // Two whose full names differ are two, though both are also called David.
    const differ = (k: Known) => isPerson && whole && wholly(k) && !own.filter(isWhole).some((n) => [k.name, ...k.names].some((m) => isWhole(m) && (namesAgree(m, n) || nearlySame(m, n) || maybeSame(m, n))));
    const same = (await byKeys(sql, isPerson ? keys.flatMap(turned) : keys)).filter((k) => k.type === seen.type && !differ(k));
    const open = same.filter((k) => !strangers(k) && !seen.not.includes(k.id));
    // What many go by is not the name of one, like "Front Desk". To ask about each pair of them would bury what an owner can answer.
    const others = same.filter(strangers);
    if (others.length <= MOST_NAMESAKES) for (const k of others) doubts.push({ id: k.id, reason: `Same name, different address: ${k.mails.join(', ')} and ${seen.mail}.` });
    for (const k of same.filter((x) => !strangers(x) && seen.not.includes(x.id))) doubts.push({ id: k.id, reason: `Both are called "${seen.name}", but the organiser takes them for two.` });
    // One match by exact full name. A first name alone, or two candidates, is not enough to go on.
    const byWhole = (k: Known) => !isPerson || own.some((n) => isWhole(n) && [k.name, ...k.names].some((m) => turned(nameKey(n)).includes(nameKey(m))));
    if (open.length === 1 && !doubts.length && !others.length && byWhole(open[0]!)) id = open[0]!.id;
    else if (open.length <= MOST_NAMESAKES + 1) for (const k of open) doubts.push({ id: k.id, reason: `Both are called "${own.find((n) => [k.name, ...k.names].some((m) => nameKey(m) === nameKey(n))) ?? seen.name}".` });
  }
  if (!id) {
    const near = [...seen.shown, ...(isPerson ? await mentioned(sql, seen.name, [seen.name], 12) : [])].filter((x, i, all) => all.findIndex((y) => y.id === x.id) === i);
    // It may still be one of those shown, or met a moment ago, under a name that is shorter or has a slip in it. That is for an owner to say.
    const alike = (k: Known) => [k.name, ...k.names].some((m) => nearlySame(m, seen.name) || (isPerson && (maybeSame(m, seen.name) || (whole && isWhole(m) && namesAgree(m, seen.name))))) || (NAMED.has(seen.type) && (isPerson ? !whole || !wholly(k) : true) && startsAlike(k.name, seen.name));
    // "David", and it is neither David Tan nor David Lim: that means as often that the organiser cannot tell which.
    const unsure = isPerson && !whole && seen.not.length > 1;
    const family = isPerson ? new Set<EntityId>() : await families(sql, near.filter((x) => x.type === seen.type), seen.name);
    for (const k of near.filter((x) => x.type === seen.type && !family.has(x.id) && !strangers(x) && (unsure || !seen.not.includes(x.id)) && !doubts.some((d) => d.id === x.id) && alike(x)).slice(0, MOST_ASKED)) doubts.push({ id: k.id, reason: `"${seen.name}" may be "${k.name}".` });
  }
  // "Team 1" is somebody else in the next document, and one and the same in this one.
  if (!id && !keys.length) id = (await sql.query<{ id: EntityId }>('select e.id from names n join entities e on e.brain_id = n.brain_id and e.id = n.entity_id where n.brain_id = $1 and n.key = $2 and n.source_id = $3 and e.type = $4 limit 1', [sql.brainId, nameKey(seen.name), sourceId, seen.type])).rows[0]?.id ?? null;
  if (!id) {
    id = newId('entity');
    await sql.query('insert into entities (brain_id, id, type, name) values ($1, $2, $3, $4)', [sql.brainId, id, seen.type, seen.name]);
  } else if (seen.renamed) await sql.query('update entities set name = $3 where brain_id = $1 and id = $2', [sql.brainId, id, seen.name]);

  // "Corvane, also called Orion", where Orion is a company of its own: the organiser is wrong, or they are one. That is for an owner to say.
  if (!isPerson) for (const n of own.slice(1)) {
    const others = (await byKeys(sql, nameKeys([n], false))).filter((k) => k.type === seen.type && k.id !== id && joined(nameKey(k.name)) === joined(nameKey(n)) && !agreeWith(seen.name, k));
    if (!others.length) continue;
    own.splice(own.indexOf(n), 1);
    for (const k of others) doubts.push({ id: k.id, reason: `The organiser thinks "${seen.name}" is also called "${n}".` });
  }
  for (const k of sharing) doubts.push({ id: k.id, reason: `Different names, one address: ${mail}.` });
  const names = [...own.flatMap((n) => [...new Set([nameKey(n), ...nameKeys([n], isPerson)])].map((k) => [k, n])), ...(mail ? [[mailNameKey(mail), mail]] : [])].filter(([k]) => k);
  for (const [key, name] of names) await sql.query('insert into names (brain_id, entity_id, key, name, source_id) values ($1, $2, $3, $4, $5) on conflict do nothing', [sql.brainId, id, key, name, sourceId]);
  for (const d of doubts) if (d.id !== id) await suggestMerge(sql, id, d.id, d.reason, sourceId);
  return id;
}

/** The address in these headers that stands beside exactly one of these names. With several, `said` tells which. */
export function addressOf(names: string[], people: string[], said: string | null): string | null {
  const keys = nameKeys(names).filter(isWhole).flatMap(turned);
  const all = [...new Set(people.flatMap((p) => (keys.includes(nameKey(p.replace(/<[^>]*>\s*$/, ''))) ? mailOf(p) ?? [] : [])))];
  return said && all.includes(said) ? said : all.length === 1 ? all[0]! : null;
}
/** Someone writes from one address that they can be reached at another. If that one is already someone's, an owner is asked. */
export async function alsoAt(sql: BrainSql, id: EntityId, name: string, mail: string, text: string, sourceId: SourceId): Promise<void> {
  const others = new Set((text.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) ?? []).map((m) => m.toLowerCase()));
  for (const other of others) {
    if (other === mail || DESK.test(other) || !namesAgree(name, other.split('@')[0]!.replace(/[._+-]+/g, ' '))) continue;
    const theirs = await byKeys(sql, [mailNameKey(other)]);
    if (!theirs.length) await sql.query('insert into names (brain_id, entity_id, key, name, source_id) values ($1, $2, $3, $4, $5) on conflict do nothing', [sql.brainId, id, mailNameKey(other), other, sourceId]);
    for (const k of theirs) if (k.id !== id) await suggestMerge(sql, id, k.id, `Wrote from ${mail} that they can be reached at ${other}.`, sourceId);
  }
}

const agreeWith = (name: string, k: Known): boolean => [k.name, ...k.names].some((m) => namesAgree(name, m));
/** A name with its last word first, or its first word last: "Tan, David" and "David Tan". */
const turned = (key: string): string[] => { const w = key.split(' '); return [...new Set([key, [...w.slice(1), w[0]!].join(' '), [w.at(-1)!, ...w.slice(0, -1)].join(' ')])]; };
/** One name is the beginning of the other, as "Kestrel" is of "Kestrel Robotics", or its end after a word that says what it is, as in "Project Lantern". */
function startsAlike(a: string, b: string): boolean {
  const [x, y] = [nameKey(a).replace(/^project /, ''), nameKey(b).replace(/^project /, '')].sort((p, q) => p.length - q.length) as [string, string];
  const beginnings = y.split(' ').map((_, i, all) => all.slice(0, i + 1).join(''));
  return x.length > 1 && !isPart(x) && beginnings.includes(joined(x));
}
/**
 * Those of these that this name begins with, when a few others do as well. After Enron Europe, Enron LNG and Enron
 * Broadband, an owner need not be asked whether Enron Capital is Enron.
 */
async function families(sql: BrainSql, near: Known[], name: string): Promise<Set<EntityId>> {
  const whole = nameKey(name);
  const all = near.map((k) => ({ id: k.id, start: `${nameKey(k.name)} ` })).filter((k) => whole.startsWith(k.start));
  const { rows } = await sql.query<{ id: EntityId }>(
    `select k.id from unnest($2::text[], $3::text[]) k(id, start)
      where (select count(distinct n.entity_id) from names n join entities e on e.brain_id = n.brain_id and e.id = n.entity_id and e.merged_into is null
              where n.brain_id = $1 and starts_with(n.key, k.start) and n.entity_id <> k.id) >= ${FAMILY}`, [sql.brainId, all.map((k) => k.id), all.map((k) => k.start)]);
  return new Set(rows.map((r) => r.id));
}
const FAMILY = 3;
/** The kinds of thing that have names of their own. A topic is called whatever fits the sentence. */
const NAMED = new Set(['person', 'organisation', 'project']);
/** With more of the same name than this, nobody is asked if one more is one of them. */
const MOST_NAMESAKES = 2;
const MOST_ASKED = 3;

async function byKeys(sql: BrainSql, keys: string[]): Promise<Known[]> {
  const { rows } = await sql.query<{ entity_id: EntityId }>('select distinct entity_id from names where brain_id = $1 and key = any($2::text[])', [sql.brainId, keys]);
  return describe(sql, rows.map((r) => r.entity_id));
}

/**
 * The names that only these sources gave, now that they are erased. A name stays if another source that speaks of the
 * thing has it too, and one with no other name left keeps it: something is still said of it. Returns the things that lost one.
 */
export async function forgetNames(sql: BrainSql, gone: SourceId[]): Promise<EntityId[]> {
  const from = `select s.id from sources s where s.brain_id = n.brain_id and s.replaced_by is null
      and (s.id = any(array(select e.source_id from evidence e join claim_entities c on c.brain_id = e.brain_id and c.claim_id = e.claim_id where c.brain_id = n.brain_id and c.entity_id = n.entity_id))
        or s.id = any(array(select l.source_id from labels l where l.brain_id = n.brain_id and l.key = n.key)))
      and (position(lower(n.name) in lower(s.title || ' ' || array_to_string(s.people, ' ') || ' ' || s.text)) > 0
        or position(' ' || n.key || ' ' in regexp_replace(lower(' ' || s.title || ' ' || array_to_string(s.people, ' ') || ' ' || s.text || ' '), '[^[:alnum:]]+', ' ', 'g')) > 0)
    order by s.fed_at, s.id limit 1`;
  const { rows } = await sql.query<{ entity_id: EntityId; key: string; now: SourceId | null }>(
    `update names n set source_id = (${from}) where brain_id = $1 and source_id = any($2::text[]) returning entity_id, key, source_id as now`, [sql.brainId, gone]);
  const lost: EntityId[] = [];
  for (const [id, all] of Map.groupBy(rows.filter((r) => !r.now), (r) => r.entity_id)) {
    const { rows: left } = await sql.query<{ name: string; key: string }>('select name, key from names where brain_id = $1 and entity_id = $2 and key not like $3 and not key = any($4::text[]) order by source_id, name', [sql.brainId, id, '@%', all.map((r) => r.key)]);
    const keys = all.map((r) => r.key).filter((k) => k.startsWith('@') || left.length);
    if (!keys.length) continue;
    await sql.query('delete from names where brain_id = $1 and entity_id = $2 and key = any($3::text[])', [sql.brainId, id, keys]);
    const { name } = (await sql.query<{ name: string }>('select name from entities where brain_id = $1 and id = $2', [sql.brainId, id])).rows[0]!;
    if (left.length && !left.some((n) => n.key === nameKey(name))) await sql.query('update entities set name = $3 where brain_id = $1 and id = $2', [sql.brainId, id, left[0]!.name]);
    lost.push(id);
  }
  return lost;
}

/** Ask once. A pair an owner has already decided on is never raised again. */
export async function suggestMerge(sql: BrainSql, x: EntityId, y: EntityId, reason: string, source: SourceId): Promise<void> {
  const [a, b] = [x, y].sort() as [EntityId, EntityId];
  await sql.query('insert into merges (brain_id, id, a, b, reason, source_id) values ($1, $2, $3, $4, $5, $6) on conflict (brain_id, a, b) do nothing', [sql.brainId, newId('merge'), a, b, reason, source]);
}

/** Join two entities under the one more is known about. Nothing moves, so undoing is one pointer. */
export async function merge(sql: BrainSql, x: EntityId, y: EntityId): Promise<{ kept: EntityId; joined: EntityId } | null> {
  const { root, members } = await groups(sql);
  const [a, b] = [root(x), root(y)];
  if (a === b) return null;
  const known = async (id: EntityId) => (await sql.query('select distinct claim_id from claim_entities where brain_id = $1 and entity_id = any($2::text[])', [sql.brainId, members(id)])).count;
  const [kept, joined] = (await known(a)) >= (await known(b)) ? [a, b] : [b, a];
  await sql.query('update entities set merged_into = $3 where brain_id = $1 and id = $2', [sql.brainId, joined, kept]);
  return { kept, joined };
}

/** Take a merge back. The pair is remembered as different and not raised again. Returns what it had been joined to. */
export async function separate(sql: BrainSql, id: EntityId, by: string): Promise<EntityId> {
  const row = (await sql.query<{ merged_into: EntityId }>('select merged_into from entities where brain_id = $1 and id = $2 and merged_into is not null for update', [sql.brainId, id])).rows[0];
  if (!row) throw new BrainError('not_found', 'This entity is not merged into another.');
  await sql.query('update entities set merged_into = null where brain_id = $1 and id = $2', [sql.brainId, id]);
  await sql.query(`update merges set status = 'undone', decided_by = $4, decided_at = now() where brain_id = $1 and ((a = $2 and b = $3) or (a = $3 and b = $2))`, [sql.brainId, id, row.merged_into, by]);
  return row.merged_into;
}
export const mergedInto = async (sql: BrainSql, id: EntityId): Promise<{ id: EntityId; name: string }[]> =>
  (await sql.query<{ id: EntityId; name: string }>('select id, name from entities where brain_id = $1 and merged_into = $2', [sql.brainId, id])).rows;
