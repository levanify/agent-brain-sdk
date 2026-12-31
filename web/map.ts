/** The map: the whole of it, one thing and what it is linked to, or the way between two. */
import type { Claim, Entity } from '../src/types.js';
import { asked, near } from './address.js';
import { fieldsOf, h, Island, isChecked, valueOf, type View } from './dom.js';
import { draw } from './drawing.js';
import { chain, idOf, nameOf, neighbours, type Places, ring, spread, stepsOf } from './layout.js';
import type { Line, Page, Thing } from './model.js';
import { claim, goes, type Here, offer, several, to, top } from './parts.js';
import { kind, number, plural, spaced, upper } from './words.js';

const named = (here: Here, e: Thing) => h(`a.of.${kind(e.type)}`, { href: to(here, near(e.id)) }, e.name);

function finder(here: Here, entities: readonly Entity[], of = '', other = '', ...more: View[]) {
  return h('form.finder', { role: 'search', onsubmit: (e) => {
    const { of: one = '', to: two = '' } = fieldsOf(e);
    const [a, b] = [idOf(entities, one), idOf(entities, two)];
    return goes(() => to(here, a || b ? near(a || b, a && b) : 'map'))(e);
  } }, h('label', 'Find', h('input', { name: 'of', list: 'things', autocomplete: 'off', value: of && nameOf(entities, of) })), h('label', 'How is it linked to ', h('span.soft', '(optional)'), h('input', { name: 'to', list: 'things', autocomplete: 'off', value: other && nameOf(entities, other) })),
  h('datalist', { id: 'things' }, entities.map((e) => h('option', { value: e.name }))), h('button.go', 'Show'), of && h('a.button', { href: to(here, 'map') }, 'Whole map'), more);
}
const page = (about: string, form: View, picture: View, count: string, side: View): View => [top('Map', about), form,
  h('div.two.wide', h('div.sheet', h('div.legend', ['person', 'organisation', 'project', 'thing'].map((k) => h(`span.of.${k}`, k === 'thing' ? 'Other' : upper(k))), h('span.soft', count)), picture), h('div.beside', side))];

const picture = (here: Here, places: () => Places, links: readonly Line[], names: 'all' | 'some') =>
  new Island('map', (send) => draw(places(), links, (id) => { send({ is: 'goes', to: to(here, near(id)) }); }, names));

const claims = (here: Here, where: string, those: readonly Claim[]) => h('ul.claims', those.map((c) => claim(here, where, c)));

export function way(here: Here, { entities, of, to: other, way: found }: Extract<Page, { is: 'way' }>): View {
  const form = finder(here, entities, of, other);
  const [[from], [goal], { links }] = [found.from, found.to, found];
  if (!links.length || !from || !goal) return [top('Map', 'How two are linked'), form, h('p', from?.id === goal?.id ? 'These are one and the same.' : `Nothing here links ${from?.name ?? of} and ${goal?.name ?? other}.`)];
  const steps = stepsOf(found, from, goal);
  const between = links.flatMap(({ claim: c }, i) => { const [a, b] = steps.slice(i, i + 2); return a && b ? [{ a, b, c }] : []; });
  const lines = between.map(({ a, b, c }) => ({ from: a.id, to: b.id, sources: c.evidence.length }));
  return page('How the two are linked, and why each step is there. The more steps, the more it may be chance.', form, picture(here, () => chain(steps), lines, 'all'), plural(links.length, 'step'),
    between.map(({ a, b, c }, i) => h('section', h('h2', named(here, a), h('span.soft', ' and '), named(here, b)), claims(here, `step ${i}`, [c]))));
}

export function around(here: Here, { entities, of, opened }: Extract<Page, { is: 'near' }>): View {
  const [{ entity }, all] = [opened, neighbours(opened)];
  const best = all.slice(0, 36);
  const one = { nodes: [entity, ...best.map((n) => n.x)], links: best.map((n) => ({ from: entity.id, to: n.x.id, sources: n.by.size })) };
  return page('What one thing is linked to. A thicker line has more sources.', finder(here, entities, of), picture(here, () => ring(entity, one), one.links, 'all'), all.length > best.length ? `The ${best.length} strongest of ${plural(all.length, 'link')}` : plural(all.length, 'link'),
    [h('section', h('h2', entity.name), h('p.soft', `${spaced(entity.type)}, ${plural(entity.claims, 'claim')}`), h('p', h('a', { href: to(here, `thing/${entity.id}`) }, 'Open its page'))),
      best.slice(0, 12).map((n) => h('section', h('h2', named(here, n.x)), claims(here, n.x.id, n.claims.slice(0, 3)), n.claims.length > 3 && h('p.soft.small', `and ${plural(n.claims.length - 3, 'more claim')}`)))]);
}

export function whole(here: Here, { entities, graph: g, crowded }: Extract<Page, { is: 'whole' }>): View {
  if (!g.all.links) return [top('Map', 'How people, organisations, projects and things are linked.'), offer(here, 'facts')];
  const again = (change: { sources?: string; crowded?: string }) => to(here, `map?${asked({ sources: String(g.sources), crowded: crowded ? '1' : '', ...change })}`);
  const nameOn = new Map(g.nodes.map((n) => [n.id, n]));
  const link = (id: string) => { const n = nameOn.get(id); return n && named(here, n); };
  const form = finder(here, entities, '', '',
    h('label', 'Show links with', h('select', { onchange: (e) => goes(() => again({ sources: valueOf(e) }))(e) }, [...new Set([1, 2, 3, 5, g.sources])].sort((a, b) => a - b).map((n) => h('option', { value: n, selected: n === g.sources }, `${plural(n, 'source')} or more`)))),
    g.crowded.length > 0 && h('label.check', h('input', { type: 'checkbox', checked: crowded, onchange: (e) => goes(() => again({ crowded: isChecked(e) ? '1' : '' }))(e) }), ` Also ${g.crowded.map((c) => c.name).join(', ')}, linked to almost everything`));
  return page('The people, organisations, projects and things that several sources link. Open one to see its links and why.', form, g.nodes.length ? picture(here, () => spread(g), g.links, 'some') : h('p', 'No link has that many sources.'), `${number(g.nodes.length)} of ${plural(g.all.nodes, 'thing')}, ${number(g.links.length)} of ${plural(g.all.links, 'link')}`,
    h('section', h('h2', 'The strongest links'), h('ul.list', g.links.slice(0, 14).map((l) => h('li', link(l.from), h('span.soft', ' and '), link(l.to), h('div.soft.small', plural(l.sources, 'source')))))));
}

export const which = (here: Here, { entities, of, to: other, those }: Extract<Page, { is: 'which' }>): View => [top('Map', 'Several share this name. Which one?'), finder(here, entities, of, other), several(those, (e) => named(here, e))];
