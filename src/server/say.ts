/** How a brain's answers read to an agent. Text only: nothing here asks the brain for more. */
import type { Opened } from '../core/brain.js';
import type { Overview } from '../core/overview.js';
import { dates } from '../core/pages.js';
import { clip, day, oneLine, passages, stretch } from '../core/text.js';
import type { Attached, Claim, DatedBy, Entity, Everything, Outline, SearchResult, SearchScopeInput, Source } from '../types.js';

export const text = (t: string) => ({ content: [{ type: 'text' as const, text: t }] });
export type Said = ReturnType<typeof text> & { structuredContent?: Record<string, unknown> };
export type Reply = (lines: string[], intro: string) => Said;
/** Claude shows its model only the structured part when there is one, so the text is in there too. */
export const typed = (said: Said, data: Record<string, unknown>) => ({ ...said, structuredContent: { contractVersion: 1, ...data, text: said.content.map((c) => c.text).join('\n') } });
const MAX_SOURCE = 60_000;
const OUTLINE_CHARS = 9000;

export const size = (bytes: number) => (bytes < 1e6 ? `${Math.ceil(bytes / 1000)} kB` : `${(bytes / 1e6).toFixed(1)} MB`);
export const ref = (e: { id: string; name: string }) => `${e.name} (${e.id})`;
export const entityLine = (e: Entity) => `- ${ref(e)}: ${e.type}${e.also.length ? `, also ${e.also.slice(0, 6).join(', ')}` : ''}; ${[...(e.claims || !e.sources ? [`${e.claims} claims`] : []), ...(e.sources ? [`in ${e.sources} documents, the latest ${day(e.latest)}`] : [])].join(', ')}`;
export function claimLine(c: Claim): string {
  const marks = [
    c.status === 'past' && `NO LONGER TRUE${c.until ? ` since ${day(c.until)}` : ''}${c.replacedBy ? `, replaced by ${c.replacedBy}` : ''}`,
    c.status === 'disputed' && `NOT SETTLED, contradicts ${c.disputes}`,
    // The address, because a stranger can write under a colleague's name.
    c.trust === 'external' && `said by an outsider${c.evidence[0]?.author ? `, ${oneLine(c.evidence[0].author, 100)}` : ''}, not confirmed by the team`, c.trust === 'confirmed' && 'confirmed by an owner',
  ].filter(Boolean);
  return `- ${c.text} (${dates(c)})${marks.length ? ` [${marks.join('; ')}]` : ''} {${c.id}; ${c.evidence.slice(0, 3).map((e) => `${e.title}, ${day(e.at)}, ${e.sourceId}`).join(' | ')}}`;
}

/** "[person: Mei Tan, Pat Lim; project: Lantern]" */
function labelLine(labels: string[]): string[] {
  const byType = Map.groupBy(labels.slice(0, 14).map((l) => l.split(/: (.*)/s) as [string, string]), ([type]) => type);
  return byType.size ? [`[${[...byType].map(([type, all]) => `${type}: ${all.map(([, v]) => oneLine(v, 60)).join(', ')}`).join('; ')}]`] : [];
}
/** What was found in one document, in the order it stands there. */
function passageLines(found: SearchResult['passages']): string[] {
  const [p] = found as [SearchResult['passages'][number]];
  const place = (x: typeof p) => `${x.sourceId}#${x.n}${x.last > x.n ? ` to #${x.last}` : ''}${x.parts > 1 ? ` of ${x.parts} parts` : ''}`;
  const heading = (x: typeof p) => (x.heading && x.heading !== x.title ? ` > ${x.heading}` : '');
  const one = found.length === 1;
  return [
    `--- ${p.title}${one ? heading(p) : ''} (${p.kind}, ${day(p.at)}${p.author ? `, by ${oneLine(p.author, 80)}` : ''}${p.to.length ? `, to ${several(p.to, 3)}` : ''}${p.cc.length ? `, copied to ${several(p.cc, 3)}` : ''}, ${one ? place(p) : `${p.sourceId}, ${p.parts} parts`}${p.file ? `, file ${oneLine(p.file, 80)}` : ''}${p.trust === 'external' ? ', from outside' : ''})`,
    ...found.toSorted((a, b) => a.n - b.n).flatMap((x) => [...(one ? [] : [`- #${x.n}${x.last > x.n ? ` to #${x.last}` : ''}${heading(x)}:`]), ...labelLine(x.labels), x.text,
      ...x.changed.map((now) => `[Changed since this was written: ${now}]`), ...x.disputed.map((now) => `[Contradicted by a better source: ${now} That holds until an owner decides otherwise.]`)]),
  ];
}

export const bestLines = (r: SearchResult): string[] => [
  ...(r.entities.length ? ['', 'ABOUT', ...r.entities.map(entityLine)] : []),
  ...(r.passages.length ? ['', 'PASSAGES', ...[...Map.groupBy(r.passages, (p) => p.sourceId).values()].flatMap(passageLines)] : []),
  // Below the originals: an agent that reads a claim first stops there, and leaves out what only the mail says.
  ...(r.claims.length ? ['', 'CLAIMS', ...r.claims.map(claimLine)] : []),
];
/** What the sections of long documents are called: a clause that says "ending" is not found by "terminate", and seen here at once. */
export function sectionLines(all: Outline[]): string[] {
  const room = Math.floor(OUTLINE_CHARS / Math.max(1, all.length));
  return all.flatMap((o) => {
    const line = o.sections.map((s) => `#${s.n} ${oneLine(s.name, 60)}`).join('; ');
    return ['', `SECTIONS OF ${o.id} ${oneLine(o.title, 80)}. To read one, open ${o.id}#<number>`, line.length > room ? `${line.slice(0, room)}... (${o.sections.length} in all)` : line];
  });
}
/** Said where it matters, when an outsider and the team are side by side. */
export const twoSides = (found: { trust: string }[]): string => (found.some((p) => p.trust === 'external') && found.some((p) => p.trust !== 'external')
  ? ' What is "from outside" is only that outsider\'s word, also where it quotes a colleague: about the team\'s own matters it does not replace what the team wrote, even if it is newer.' : '');

/** Every document that fits, with how many, and what may be missing. */
function header(p: Everything['sources'][number]): string {
  const names = (items: string[]) => items.slice(0, 5).map(n => oneLine(n, 100)).join(', ') + (items.length > 5 ? ' …' : '');
  return [p.to.length && 'To ' + names(p.to), p.cc.length && 'CC ' + names(p.cc),
    p.attachments.length && 'Files ' + names(p.attachments.map(a => a.id + ' ' + a.name)),
    Object.keys(p.metadata).length && 'Metadata ' + JSON.stringify(p.metadata),
    p.readWarning && 'Partial or uncertain text ' + p.readWarning,
    p.unread && 'Text unavailable'].filter(Boolean).join(' | ');
}
export function every(e: Everything, reply: Reply, best: string[], sections: string[], first = ''): Said {
  const intro = [first, `${e.total} documents fit${e.partly ? `, and ${e.partly} more hold only some of the words (${e.words.map((w) => `${w.word} ${w.sources}`).join(', ')}). Those may say the same in other words` : ''}.`,
    ...(e.pages > 1 ? [`This is page ${e.page} of ${e.pages}, the ${e.order} first.${e.page < e.pages ? ` The next: page=${e.page + 1}. Use snapshot=${e.snapshot} with the same filters and limit.` : ''}`] : e.total ? [`All are here, the ${e.order} first.`] : []),
    ...(Object.keys(e.aliases).length ? [`The same thing under two names: ${Object.entries(e.aliases).slice(0, 20).map(([a, b]) => `"${oneLine(a, 60)}" is ${oneLine(b, 60)}`).join(', ')}.`] : []),
    ...e.missing, ...(e.total ? ['A line does not say what a document says: open it, or search within it.'] : ['Fewer words find more, and so do other ways to say it, with OR between them.'])].filter(Boolean).join(' ');
  if (!e.sources.length && !sections.length && !best.length) return text(intro);
  return reply([...best, ...(best.length && e.sources.length ? ['', 'ALL THAT FITS'] : []), ...e.sources.map((p) => `- ${p.sourceId}#${p.n} ${p.title} (${p.kind}, ${day(p.at)}${p.author ? `, by ${oneLine(p.author, 60)}` : ''}${p.trust === 'external' ? ', from outside' : ''}): ${p.text || header(p)}`), ...sections], `${best.length ? 'The best passages first, then the list. ' : ''}${intro}${twoSides(e.sources)}`);
}
/** One next step that agents seldom find by themselves, as the exact call. It never changes what was found. */
export function hint(r: SearchResult, scope: SearchScopeInput): string {
  if (r.contact) return ` ${oneLine(r.contact.name, 100)} is on ${r.contact.sources} emails or meetings here${r.contact.last ? `, the last on ${day(r.contact.last)}` : ''}: person="${oneLine(r.contact.name, 100)}" without a query lists them, the newest first.`;
  if (r.unknown.length) return ` ${r.unknown.map((n) => `"${oneLine(n, 100)}"`).join(' and ')} is not a name this brain knows, so it was searched for as words.`;
  if (r.maybe.length) return ` Not looked at: ${r.maybe.map((e) => `"${e.name}"`).join(', ')}, which may be the same thing. Search about that as well.`;
  const [e] = r.entities;
  const seen = new Set([...r.passages, ...r.more].map((p) => p.sourceId)).size;
  return e && !scope.about && !scope.within && e.sources > seen ? ` "${oneLine(e.name, 80)}" is in ${e.sources} documents: about=["${oneLine(e.name, 80)}"] searches only those.` : '';
}

export function overview(o: Overview, reply: Reply): Said {
  return reply([
    `${o.brain.name}. ${o.brain.purpose}`, `${o.sources} sources, ${o.claims} current claims, ${o.entities} people and things${o.pending && o.on.facts ? `; ${o.pending} sources not organised yet` : ''}.`,
    ...(o.top.length ? ['', 'MOST CONNECTED', ...o.top.map(entityLine)] : []),
    ...(o.latest.length ? ['', 'LATEST SOURCES', ...o.latest.map((s) => `- ${s.title} (${s.kind}, ${day(s.at)}, ${s.id})`)] : []),
    ...(o.skills.length ? ['', 'SKILLS (open the id before doing such a task)', ...o.skills.map((s) => `- ${s.name} (${s.id}): ${s.description}`)] : []),
  ], 'What this brain holds.');
}

/** All of a source, or the part asked for and how to get the others. */
function inParts(id: string, whole: string, passage: number | null, around: number | undefined): string[] {
  const all = passages(whole);
  if (passage !== null && around !== undefined && all.length) {
    const n = Math.min(passage, all.length - 1);
    const [first, last] = [Math.max(0, n - around), Math.min(all.length - 1, n + around)];
    return [`[Parts ${first} to ${last}, of 0 to ${all.length - 1}.${first > 0 ? ` Before: ${id}#${first - 1}.` : ''}${last < all.length - 1 ? ` After: ${id}#${last + 1}.` : ''}]`,
      ...all.slice(first, last + 1).flatMap((p, i, some) => [...(p.heading && p.heading !== some[i - 1]?.heading ? [`[Under: ${p.heading}]`] : []), p.text])];
  }
  if (whole.length <= MAX_SOURCE) return [whole];
  if (passage === null) return [`[Too long to show at once: this is the beginning and the end. Open ${id}#n for what is around passage n, from 0 to ${all.length - 1}.]`, clip(whole, MAX_SOURCE)];
  const { text: part, first, last } = stretch(all, passage, MAX_SOURCE);
  return [`[Passages ${first} to ${last}, of 0 to ${all.length - 1}.]`, part, ...(last < all.length - 1 ? [`The next part: ${id}#${last + 1}`] : [])];
}

const linked = (what: string, all: Attached[]) => (all.length ? [`${what}: ${all.slice(-20).map((a) => `${oneLine(a.title, 100)} (${a.id}, ${day(a.at)})`).join('; ')}${all.length > 20 ? `; and ${all.length - 20} more, with search within` : ''}`] : []);

/** It looks for words, so "kitchen appliance" does not find a kettle. An agent told that there is nothing stops there. */
export const NOTHING = 'The brain has nothing on this in these words. It may still be here in others: try once or twice more, with the thing itself instead of its kind ("kettle", not "appliance") or with other words for it. If the question says when, list what is from those days with after and before and no query. If that finds nothing either, say so rather than guess. The question was noted, so the team can feed it.';
const LIKELY: Partial<Record<DatedBy, string>> = { name: ', by its file name', file: ', when the file was last saved', mail: ', the day of the email it came with' };
const several = (names: string[], most: number) => `${names.slice(0, most).map((n) => oneLine(n, 80)).join('; ')}${names.length > most ? ` and ${names.length - most} more` : ''}`;
/** Who wrote and who was written to, apart: without that, nobody can tell who "you" is. */
function whoIsOn({ author, to, cc, people }: Source): string[] {
  const others = people.filter((p) => p !== author && !to.includes(p) && !cc.includes(p));
  return [...(author ? [`From: ${author}`] : []), ...([['To', to], ['Copied to', cc], [author || to.length ? 'Also on it' : 'People', others]] as const).flatMap(([as, names]) => (names.length ? [`${as}: ${several([...names], 50)}`] : []))];
}
export function show(o: Exclude<Opened, { kind: 'skill' }>, around?: number): string[] {
  switch (o.kind) {
    case 'several': return ['Several things go by this name. Open the right one by id:', ...o.entities.map(entityLine)];
    case 'entity': return [
      ...(o.claims.length || !o.named.length ? [o.page] : [`# ${o.entity.name}`, `*${o.entity.type}${o.entity.also.length ? `, also ${o.entity.also.join(', ')}` : ''}*`]),
      ...(o.named.length ? ['', `NAMED IN ${o.entity.sources} DOCUMENTS, THE LATEST FIRST`, ...o.named.toReversed().map((a) => `- ${oneLine(a.title, 100)} (${a.kind}, ${day(a.at)}, ${a.id})`)] : []),
      ...(o.together.length ? ['', `OFTEN NAMED WITH IT: ${o.together.map((e) => `${e.name} (${e.type}, ${e.sources})`).join(', ')}`] : []),
    ];
    case 'claim': return [claimLine(o.claim), ...o.claim.evidence.map((e) => `  "${e.quote}" (${e.title}, ${day(e.at)}, ${e.sourceId})`), ...(o.history.length ? ['', 'BEFORE THAT', ...o.history.map(claimLine)] : [])];
    case 'source': return [
      `${o.source.title} (${o.source.kind}, ${day(o.source.at)}${LIKELY[o.source.datedBy] ?? ''}${o.source.trust === 'external' ? ', from outside' : ''})`, ...whoIsOn(o.source), ...(o.source.url ? [o.source.url] : []),
      ...linked('Came with', o.cameWith), ...linked('Brought along', o.inside), ...linked('Rest of the conversation', o.conversation), ...(o.source.unread ? [`[${o.source.unread}]`] : []), ...(o.source.waiting === 'reading' ? ['[A document parser has still to read this file. There may be more text later.]'] : []),
      ...(Object.keys(o.source.metadata).length ? ['Feeder metadata (verify against the original) ' + JSON.stringify(o.source.metadata)] : []),
      ...(o.source.readWarning ? ['Partial or uncertain text ' + o.source.readWarning] : []),
      ...(o.source.previousId ? [`Previous version ${o.source.previousId}`] : []),
      ...(o.source.replacedBy ? [`A newer version exists: ${o.source.replacedBy}`] : []), ...o.changed.map((c) => `[Changed since: "${c.quote}" -> ${c.now}]`),
      ...o.disputed.map((c) => `[Contradicted by a better source: "${c.quote}" -> ${c.now} That holds until an owner decides otherwise.]`), '', ...inParts(o.source.id, o.text, o.passage, around),
    ];
  }
}
