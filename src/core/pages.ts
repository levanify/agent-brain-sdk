/**
 * Pages: what the brain knows about one thing, for people and agents to read. Written from the claims
 * at the moment of asking, by code, so a page cannot be out of date, cannot drift and costs nothing.
 *
 * The exported form follows the Open Knowledge Format (markdown with a small header). What that format
 * has no place for, such as dates of validity, stays in the text.
 */
import type { Claim, Entity, Evidence } from '../types.js';
import { day } from './text.js';

const HEADINGS: Record<string, string> = {
  works_at: 'People and places of work', has_role: 'Roles', knows: 'People', part_of: 'Structure', owns: 'Ownership', invested_in: 'Investment', supplies: 'Suppliers and partners',
  customer_of: 'Customers', makes: 'Products', uses: 'Uses', located_in: 'Places', decided: 'Decisions', measured: 'Numbers', scheduled: 'Dates', risk: 'Risks', code_name_for: 'Code names', related_to: 'Also known',
};
const heading = (relation: string) => HEADINGS[relation] ?? relation.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase());

/** How old a claim is, and when it holds if that is something else. */
export const dates = (c: Claim): string => [c.date ? `said ${day(c.date)}` : 'date unknown', c.from && (!c.date || day(c.from) !== day(c.date)) && `true from ${day(c.from)}`, c.status !== 'past' && c.until && `until ${day(c.until)}`].filter(Boolean).join(', ');

export function entityPage(e: Entity, claims: Claim[]): string {
  const sources: Evidence[] = [];
  const cite = (c: Claim) => c.evidence.map((v) => {
    let i = sources.findIndex((s) => s.sourceId === v.sourceId);
    if (i < 0) i = sources.push(v) - 1;
    return `[${i + 1}]`;
  }).join('');
  const when = (c: Claim) => c.from ?? c.date ?? '';
  const line = (c: Claim) => `- ${c.text} (${dates(c)}) ${cite(c)}${c.trust === 'external' ? ' *said by an outside source*' : ''}`;
  const byRelation = Map.groupBy(claims.filter((c) => c.status === 'current').sort((a, b) => when(b).localeCompare(when(a))), (c) => c.relation);
  const order = [...Object.keys(HEADINGS), ...[...byRelation.keys()].filter((r) => !HEADINGS[r])];
  const disputed = claims.filter((c) => c.status === 'disputed');
  const past = claims.filter((c) => c.status === 'past').sort((a, b) => (b.until ?? '').localeCompare(a.until ?? ''));
  const body = [
    ...order.filter((r) => byRelation.has(r)).flatMap((r) => [`## ${heading(r)}`, '', ...byRelation.get(r)!.map(line), '']),
    ...(disputed.length ? ['## Not settled', '', ...disputed.map((c) => `${line(c)} (contradicts ${c.disputes})`), ''] : []),
    ...(past.length ? ['## No longer true', '', ...past.map((c) => `- ${c.text} (until ${c.until ? day(c.until) : 'an unknown date'}) ${cite(c)}`), ''] : []),
  ];
  return [
    `# ${e.name}`, '', `*${e.type}${e.also.length ? `, also ${e.also.join(', ')}` : ''}*`, '', ...body,
    '## Sources', '', ...sources.map((s, i) => `${i + 1}. ${s.title} (${s.kind}, ${day(s.at)}${s.trust === 'external' ? ', from outside' : ''}) \`${s.sourceId}\``),
  ].join('\n');
}

/** Readable, and never the same for two things that share a name. */
export const exportPath = (e: Entity): string => `${e.type}/${e.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 60) || 'untitled'}-${e.id.slice(2, 8)}.md`;

const quoted = (s: string) => JSON.stringify(s);
export function exportPage(e: Entity, claims: Claim[], at: Date): string {
  const sources = [...new Set(claims.flatMap((c) => c.evidence.map((v) => v.sourceId)))];
  return [
    '---', `type: ${e.type}`, `title: ${quoted(e.name)}`, ...(e.also.length ? [`aliases: [${e.also.map(quoted).join(', ')}]`] : []), `id: ${e.id}`,
    `generated: ${at.toISOString()}`, ...(sources.length ? ['sources:', ...sources.map((s) => `  - ${s}`)] : ['sources: []']), '---', '', entityPage(e, claims), '',
  ].join('\n');
}
