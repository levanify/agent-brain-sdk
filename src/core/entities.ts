/**
 * Who is who. Rules decide what rules can: an address and a name that agree identify a person, an exact name
 * identifies a thing. A model's opinion is taken only where the names agree with it. Two people who share a name are
 * never joined on that alone. Anything doubtful becomes a question for an owner, and every merge can be undone.
 */
import type { DatabaseError } from '@agent-kit/database/effect';
import { Effect } from 'effect';
import { InBrain } from './db.js';
import { NotFound } from '../errors.js';
import { agreeWith, DESK, isPart, isWhole, joined, type Known, mailNameKey, mailOf, maybeSame, nameKey, nameKeys, namesAgree, nearlySame, startsAlike, turned } from '../rules/names.js';
import { newId } from './random.js';
import { type EntityId, type EntityRef, type SourceId } from '../types.js';
import { words } from '../rules/text.js';


export interface Groups {
  /** The entity that stands for this one. */
  readonly root: (id: EntityId) => EntityId;
  /** Everything merged with this one, the one that stands for them first. */
  readonly members: (id: EntityId) => EntityId[];
}
/** Merged entities point at the one that stands for them. Everything reads through this map. */
export const groups = Effect.fn('entities.groups')(function* () {
  const sql = yield* InBrain;
  const rows = yield* sql.all<{ id: EntityId; merged_into: EntityId }>('select id, merged_into from entities where brain_id = $1 and merged_into is not null', [sql.brainId]);
  const parent = new Map(rows.map((r) => [r.id, r.merged_into]));
  const root = (id: EntityId) => { while (parent.has(id)) id = parent.get(id)!; return id; };
  const under = new Map<EntityId, EntityId[]>();
  for (const id of parent.keys()) under.set(root(id), [...(under.get(root(id)) ?? []), id]);
  return { root, members: (id: EntityId) => [root(id), ...(under.get(root(id)) ?? [])] };
});


/** Entities the text may be about: named in it, or sharing a word with it. The closest come first. */
export const mentioned = Effect.fn('entities.mentioned')(function* (text: string, people: string[], limit: number) {
  const sql = yield* InBrain;
  // "We" in a mail from mei@harrow-bay.example is Harrow Bay, whether or not the text says so.
  const domains = [...new Set(people.flatMap((p) => mailOf(p)?.split('@')[1]!.split('.').slice(0, -1) ?? []).map((l) => l.replaceAll('-', '')).filter((l) => l.length > 2))];
  const flat = ` ${nameKey(text)} ${domains.join(' ')} `;
  const mails = people.flatMap((p) => mailOf(p) ?? []).map(mailNameKey);
  // Many surnames are two or three letters long, and so are many little words. A name has a capital.
  const short = (`${text}\n${people.join('\n')}`.match(/(?<!\p{L})\p{Lu}\p{L}{1,2}(?!\p{L})/gu) ?? []).filter((w) => words(w).length).map(nameKey);
  const rows = yield* sql.all<{ entity_id: EntityId; key: string }>(
    `select entity_id, key from names where brain_id = $1 and (key = any($2::text[]) or position(' ' || key || ' ' in $3) > 0 or (key not like '@%' and string_to_array(key, ' ') && $4::text[]))`,
    [sql.brainId, [...mails, ...domains], flat, [...new Set([...flat.split(' ').filter((w) => w.length > 3), ...short])]]);
  const { root } = yield* groups();
  const score = new Map<EntityId, number>();
  for (const r of rows) {
    const id = root(r.entity_id);
    score.set(id, Math.max(score.get(id) ?? 0, r.key.startsWith('@') ? 3 : flat.includes(` ${r.key} `) ? 2 : 1));
  }
  return yield* describe([...score].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([id]) => id));
});

export const describe = Effect.fn('entities.describe')(function* (ids: EntityId[]) {
  const sql = yield* InBrain;
  if (!ids.length) return [];
  const { root, members } = yield* groups();
  const all = [...new Set(ids.flatMap(members))];
  const rows = yield* sql.all<EntityRef>('select id, type, name from entities where brain_id = $1 and id = any($2::text[])', [sql.brainId, all]);
  const names = yield* sql.all<{ entity_id: EntityId; key: string; name: string }>('select entity_id, key, name from names where brain_id = $1 and entity_id = any($2::text[]) order by name', [sql.brainId, all]);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const called = Map.groupBy(names, (n) => root(n.entity_id));
  return [...new Set(ids.map(root))].flatMap((id) => {
    const e = byId.get(id);
    if (!e) return [];
    const own = called.get(id) ?? [];
    return [{ ...e, names: [...new Set(own.filter((n) => !n.key.startsWith('@')).map((n) => n.name))].filter((n) => n !== e.name), mails: own.filter((n) => n.key.startsWith('@')).map((n) => n.name) }];
  });
});

export interface Seen {
  type: string; name: string; also: string[]; mail: string | null; known: Known | null; renamed: boolean;
  /** Known ones the organiser was shown and says are someone else, though the name fits. */
  not: EntityId[];
  /** Everything it was shown, the likeliest first. */
  shown: Known[];
}


export const resolve = Effect.fn('entities.resolve')(function* (seen: Seen, sourceId: SourceId, mayRename: (id: EntityId) => Effect.Effect<boolean, DatabaseError, InBrain>) {
  const sql = yield* InBrain;
  const own = [seen.name, ...seen.also.filter((n) => !isPart(nameKey(n)))];
  const isPerson = seen.type === 'person';
  const keys = nameKeys(own, isPerson);
  const agree = (k: Known) => own.some((n) => [k.name, ...k.names].some((m) => namesAgree(n, m) || (!isPerson && joined(nameKey(n)) === joined(nameKey(m)))));
  const mail = seen.mail && !DESK.test(seen.mail) ? seen.mail : null;
  const doubts: { id: EntityId; reason: string }[] = [];
  const whole = !isPerson || own.some(isWhole);
  const wholly = (k: Known) => !isPerson || [k.name, ...k.names].some(isWhole);

  // The number of a known one is easily mistaken for the next in the list. If the name is not its own but that of another, the name counts.
  const known = seen.known && !agree(seen.known) && !seen.renamed && (yield* byKeys([nameKey(seen.name)])).some((k) => k.type === seen.type && k.id !== seen.known!.id) ? null : seen.known;

  // An address and a name together identify. An address alone may be shared, by a couple or by someone's assistant.
  const at = mail ? (yield* byKeys([mailNameKey(mail)])) : [];
  let id: EntityId | null = at.find((k) => agree(k) || k.id === known?.id || own.some((n) => [k.name, ...k.names].some((m) => maybeSame(n, m))))?.id ?? null;
  const sharing = id ? [] : at.filter((k) => k.type === seen.type);
  const strangers = (k: Known) => isPerson && !!mail && k.mails.length > 0 && !k.mails.includes(mail);
  // Known by the address, and now by a name that somebody at another address goes by already.
  const joinedAt = at.find((k) => k.id === id);
  if (joinedAt && isPerson && whole && ![joinedAt.name, ...joinedAt.names].some((m) => nameKey(m) === nameKey(seen.name))) {
    const others = (yield* byKeys(turned(nameKey(seen.name)))).filter((k) => k.id !== id && k.type === seen.type && strangers(k));
    if (others.length <= MOST_NAMESAKES) for (const k of others) doubts.push({ id: k.id, reason: `Same name, different address: ${k.mails.join(', ')} and ${seen.mail}.` });
  }

  if (!id && known) {
    const k = known;
    if (strangers(k)) doubts.push({ id: k.id, reason: `Same name, different address: ${k.mails.join(', ')} and ${seen.mail}.` });
    // A David who turns out to be David Tan may as well be David Lim.
    else if (whole && !wholly(k)) doubts.push({ id: k.id, reason: `"${k.name}" is all that is known of the one, and it fits "${seen.name}".` });
    else if (agree(k)) {
      const fresh = nameKeys(own).filter((key) => ![k.name, ...k.names].some((m) => namesAgree(key, m)));
      if (!fresh.length || (yield* mayRename(k.id))) id = k.id;
      else doubts.push({ id: k.id, reason: `A source from outside says "${k.name}" is also called "${seen.name}".` });
    } else if (yield* mayRename(k.id)) id = k.id;
    else doubts.push({ id: k.id, reason: `The organiser thinks "${seen.name}" is "${k.name}", but the names do not agree.` });
  }
  if (!id && !doubts.length) {
    // Two whose full names differ are two, though both are also called David.
    const differ = (k: Known) => isPerson && whole && wholly(k) && !own.filter(isWhole).some((n) => [k.name, ...k.names].some((m) => isWhole(m) && (namesAgree(m, n) || nearlySame(m, n) || maybeSame(m, n))));
    const same = (yield* byKeys(isPerson ? keys.flatMap(turned) : keys)).filter((k) => k.type === seen.type && !differ(k));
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
    const near = [...seen.shown, ...(isPerson ? (yield* mentioned(seen.name, [seen.name], 12)) : [])].filter((x, i, all) => all.findIndex((y) => y.id === x.id) === i);
    // It may still be one of those shown, or met a moment ago, under a name that is shorter or has a slip in it. That is for an owner to say.
    const alike = (k: Known) => [k.name, ...k.names].some((m) => nearlySame(m, seen.name) || (isPerson && (maybeSame(m, seen.name) || (whole && isWhole(m) && namesAgree(m, seen.name))))) || (NAMED.has(seen.type) && (isPerson ? !whole || !wholly(k) : true) && startsAlike(k.name, seen.name));
    // "David", and it is neither David Tan nor David Lim: that means as often that the organiser cannot tell which.
    const unsure = isPerson && !whole && seen.not.length > 1;
    const family = isPerson ? new Set<EntityId>() : (yield* families(near.filter((x) => x.type === seen.type), seen.name));
    for (const k of near.filter((x) => x.type === seen.type && !family.has(x.id) && !strangers(x) && (unsure || !seen.not.includes(x.id)) && !doubts.some((d) => d.id === x.id) && alike(x)).slice(0, MOST_ASKED)) doubts.push({ id: k.id, reason: `"${seen.name}" may be "${k.name}".` });
  }
  // "Team 1" is somebody else in the next document, and one and the same in this one.
  if (!id && !keys.length) id = (yield* sql.one<{ id: EntityId }>('select e.id from names n join entities e on e.brain_id = n.brain_id and e.id = n.entity_id where n.brain_id = $1 and n.key = $2 and n.source_id = $3 and e.type = $4 limit 1', [sql.brainId, nameKey(seen.name), sourceId, seen.type]))?.id ?? null;
  if (!id) {
    id = yield* newId('entity');
    yield* sql.run('insert into entities (brain_id, id, type, name) values ($1, $2, $3, $4)', [sql.brainId, id, seen.type, seen.name]);
  } else if (seen.renamed) yield* sql.run('update entities set name = $3 where brain_id = $1 and id = $2', [sql.brainId, id, seen.name]);

  // "Corvane, also called Orion", where Orion is a company of its own: the organiser is wrong, or they are one. That is for an owner to say.
  if (!isPerson) for (const n of own.slice(1)) {
    const others = (yield* byKeys(nameKeys([n], false))).filter((k) => k.type === seen.type && k.id !== id && joined(nameKey(k.name)) === joined(nameKey(n)) && !agreeWith(seen.name, k));
    if (!others.length) continue;
    own.splice(own.indexOf(n), 1);
    for (const k of others) doubts.push({ id: k.id, reason: `The organiser thinks "${seen.name}" is also called "${n}".` });
  }
  for (const k of sharing) doubts.push({ id: k.id, reason: `Different names, one address: ${mail}.` });
  const names = [...own.flatMap((n) => [...new Set([nameKey(n), ...nameKeys([n], isPerson)])].map((k) => [k, n])), ...(mail ? [[mailNameKey(mail), mail]] : [])].filter(([k]) => k);
  for (const [key, name] of names) yield* sql.run('insert into names (brain_id, entity_id, key, name, source_id) values ($1, $2, $3, $4, $5) on conflict do nothing', [sql.brainId, id, key ?? '', name ?? '', sourceId]);
  for (const d of doubts) if (d.id !== id) yield* suggestMerge(id, d.id, d.reason, sourceId);
  return id;
});

/** Someone writes from one address that they can be reached at another. If that one is already someone's, an owner is asked. */
export const alsoAt = Effect.fn('entities.alsoAt')(function* (id: EntityId, name: string, mail: string, text: string, sourceId: SourceId) {
  const sql = yield* InBrain;
  const others = new Set((text.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) ?? []).map((m) => m.toLowerCase()));
  for (const other of others) {
    if (other === mail || DESK.test(other) || !namesAgree(name, other.split('@')[0]!.replace(/[._+-]+/g, ' '))) continue;
    const theirs = yield* byKeys([mailNameKey(other)]);
    if (!theirs.length) yield* sql.run('insert into names (brain_id, entity_id, key, name, source_id) values ($1, $2, $3, $4, $5) on conflict do nothing', [sql.brainId, id, mailNameKey(other), other, sourceId]);
    for (const k of theirs) if (k.id !== id) yield* suggestMerge(id, k.id, `Wrote from ${mail} that they can be reached at ${other}.`, sourceId);
  }
});

/**
 * Those of these that this name begins with, when a few others do as well. After Enron Europe, Enron LNG and Enron
 * Broadband, an owner need not be asked whether Enron Capital is Enron.
 */
const families = Effect.fn('entities.families')(function* (near: Known[], name: string) {
  const sql = yield* InBrain;
  const whole = nameKey(name);
  const all = near.map((k) => ({ id: k.id, start: `${nameKey(k.name)} ` })).filter((k) => whole.startsWith(k.start));
  const rows = yield* sql.all<{ id: EntityId }>(
    `select k.id from unnest($2::text[], $3::text[]) k(id, start)
      where (select count(distinct n.entity_id) from names n join entities e on e.brain_id = n.brain_id and e.id = n.entity_id and e.merged_into is null
              where n.brain_id = $1 and starts_with(n.key, k.start) and n.entity_id <> k.id) >= ${FAMILY}`, [sql.brainId, all.map((k) => k.id), all.map((k) => k.start)]);
  return new Set(rows.map((r) => r.id));
});
const FAMILY = 3;
/** The kinds of thing that have names of their own. A topic is called whatever fits the sentence. */
const NAMED = new Set(['person', 'organisation', 'project']);
/** With more of the same name than this, nobody is asked if one more is one of them. */
const MOST_NAMESAKES = 2;
const MOST_ASKED = 3;

const byKeys = Effect.fn('entities.byKeys')(function* (keys: string[]) {
  const sql = yield* InBrain;
  const rows = yield* sql.all<{ entity_id: EntityId }>('select distinct entity_id from names where brain_id = $1 and key = any($2::text[])', [sql.brainId, keys]);
  return yield* describe(rows.map((r) => r.entity_id));
});

/**
 * The names that only these sources gave, now that they are erased. A name stays if another source that speaks of the
 * thing has it too, and one with no other name left keeps it: something is still said of it. Returns the things that lost one.
 */
export const forgetNames = Effect.fn('entities.forgetNames')(function* (gone: SourceId[]) {
  const sql = yield* InBrain;
  const from = `select s.id from sources s where s.brain_id = n.brain_id and s.replaced_by is null
      and (s.id = any(array(select e.source_id from evidence e join claim_entities c on c.brain_id = e.brain_id and c.claim_id = e.claim_id where c.brain_id = n.brain_id and c.entity_id = n.entity_id))
        or s.id = any(array(select l.source_id from labels l where l.brain_id = n.brain_id and l.key = n.key)))
      and (position(lower(n.name) in lower(s.title || ' ' || array_to_string(s.people, ' ') || ' ' || s.text)) > 0
        or position(' ' || n.key || ' ' in regexp_replace(lower(' ' || s.title || ' ' || array_to_string(s.people, ' ') || ' ' || s.text || ' '), '[^[:alnum:]]+', ' ', 'g')) > 0)
    order by s.fed_at, s.id limit 1`;
  const rows = yield* sql.all<{ entity_id: EntityId; key: string; now: SourceId | null }>(
    `update names n set source_id = (${from}) where brain_id = $1 and source_id = any($2::text[]) returning entity_id, key, source_id as now`, [sql.brainId, gone]);
  const lost: EntityId[] = [];
  for (const [id, all] of Map.groupBy(rows.filter((r) => !r.now), (r) => r.entity_id)) {
    const left = yield* sql.all<{ name: string; key: string }>('select name, key from names where brain_id = $1 and entity_id = $2 and key not like $3 and not key = any($4::text[]) order by source_id, name', [sql.brainId, id, '@%', all.map((r) => r.key)]);
    const keys = all.map((r) => r.key).filter((k) => k.startsWith('@') || left.length);
    if (!keys.length) continue;
    yield* sql.run('delete from names where brain_id = $1 and entity_id = $2 and key = any($3::text[])', [sql.brainId, id, keys]);
    const { name } = (yield* sql.one<{ name: string }>('select name from entities where brain_id = $1 and id = $2', [sql.brainId, id]))!;
    if (left.length && !left.some((n) => n.key === nameKey(name))) yield* sql.run('update entities set name = $3 where brain_id = $1 and id = $2', [sql.brainId, id, left[0]!.name]);
    lost.push(id);
  }
  return lost;
});

/** Ask once. A pair an owner has already decided on is never raised again. */
export const suggestMerge = Effect.fn('entities.suggestMerge')(function* (x: EntityId, y: EntityId, reason: string, source: SourceId) {
  const sql = yield* InBrain;
  const [a, b] = [x, y].sort() as [EntityId, EntityId];
  yield* sql.run('insert into merges (brain_id, id, a, b, reason, source_id) values ($1, $2, $3, $4, $5, $6) on conflict (brain_id, a, b) do nothing', [sql.brainId, yield* newId('merge'), a, b, reason, source]);
});

/** Join two entities under the one more is known about. Nothing moves, so undoing is one pointer. */
export const merge = Effect.fn('entities.merge')(function* (x: EntityId, y: EntityId) {
  const sql = yield* InBrain;
  const { root, members } = yield* groups();
  const [a, b] = [root(x), root(y)];
  if (a === b) return null;
  const known = Effect.fnUntraced(function* (id: EntityId) { const sql = yield* InBrain; return (yield* sql.run('select distinct claim_id from claim_entities where brain_id = $1 and entity_id = any($2::text[])', [sql.brainId, members(id)])); });
  const [kept, joined] = (yield* known(a)) >= (yield* known(b)) ? [a, b] : [b, a];
  yield* sql.run('update entities set merged_into = $3 where brain_id = $1 and id = $2', [sql.brainId, joined, kept]);
  return { kept, joined };
});

/** Take a merge back. The pair is remembered as different and not raised again. Returns what it had been joined to. */
export const separate = Effect.fn('entities.separate')(function* (id: EntityId, by: string) {
  const sql = yield* InBrain;
  const row = yield* sql.one<{ merged_into: EntityId }>('select merged_into from entities where brain_id = $1 and id = $2 and merged_into is not null for update', [sql.brainId, id]);
  if (!row) return yield* new NotFound({ message: 'This entity is not merged into another.' });
  yield* sql.run('update entities set merged_into = null where brain_id = $1 and id = $2', [sql.brainId, id]);
  yield* sql.run(`update merges set status = 'undone', decided_by = $4, decided_at = now() where brain_id = $1 and ((a = $2 and b = $3) or (a = $3 and b = $2))`, [sql.brainId, id, row.merged_into, by]);
  return row.merged_into;
});
export const mergedInto = Effect.fn('entities.mergedInto')(function* (id: EntityId) { const sql = yield* InBrain; return (yield* sql.all<{ id: EntityId; name: string }>('select id, name from entities where brain_id = $1 and merged_into = $2', [sql.brainId, id])); });
