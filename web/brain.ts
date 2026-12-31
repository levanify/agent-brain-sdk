/** The pages of one brain: ask, look around, decide, and its settings. */
import type { Claim, SearchResult, Term } from '../src/types.js';
import { fieldsOf, h, valueOf, type View } from './dom.js';
import type { Page } from './model.js';
import { feeding } from './feeding.js';
import { around, way, which, whole } from './map.js';
import { claim, does, goes, type Here, job, makes, offer, sends, several, sourceLink, thing, to, top } from './parts.js';
import { filters, look, source } from './sources.js';
import { day, listed, may, plural, spaced } from './words.js';

type On<Is extends Page['is']> = Extract<Page, { is: Is }>;
const dated = (p: { at: string | null; trust: string }) => h('span.soft', `, ${day(p.at)}${p.trust === 'external' ? ', from outside' : ''}`);

function ask(here: Here, { words, history, found }: On<'ask'>): View {
  const form = h('form', { role: 'search', onsubmit: (e) => {
    const { q = '', history: past } = fieldsOf(e);
    const v = q.trim();
    return goes(() => to(here, v ? `?q=${encodeURIComponent(v)}${past === undefined ? '' : '&history=1'}` : ''))(e);
  } },
  h('div.ask', h('input', { name: 'q', value: words, placeholder: 'Who, what, when, or why', 'aria-label': 'Ask the brain', autocomplete: 'off', autofocus: true }), h('button.go', 'Ask')),
  words && h('label.small', h('input', { type: 'checkbox', name: 'history', checked: history, onchange: ({ currentTarget: el }) => { if (el instanceof HTMLInputElement) el.form?.requestSubmit(); return undefined; } }), ' Include what used to be true'));
  if (!found) return [form, home(here)];
  if (!found.claims.length && !found.passages.length) return [form, h('p', 'The brain has nothing on this. The question is kept under Feeding, so someone can bring what is missing.')];
  return [form, answers(here, found)];
}
const answers = (here: Here, r: SearchResult): View => [r.weak && h('p.soft', 'Only loose matches. The brain may not know this.'), h('div.two',
  h('div', r.claims.length > 0 && [h('h2', 'What the brain knows'), h('ul.claims', r.claims.map((c) => claim(here, 'knows', c, { subject: true })))]),
  r.entities.length > 0 && h('div', h('h2', 'About'), h('ul.list', r.entities.map((e) => h('li', thing(here, e), h('div.soft.small', e.also.slice(0, 3).join(', '))))))),
r.passages.length > 0 && h('section', h('h2', 'In the originals'), h('ul.list', r.passages.map((p) => h('li', h('div', sourceLink(here, p.sourceId, p.title), dated(p)), h('blockquote', p.text), p.labels.length > 0 && h('div.soft.small', p.labels.slice(0, 12).join(' · ')), p.changed.map((now) => h('p.changed', 'Since then: ', now)), p.disputed.map((now) => h('p.changed', 'A better source says: ', now)))))),
r.more.length > 0 && h('section', h('h2', 'Also mentioned in'), h('ul.list', r.more.map((p) => h('li', sourceLink(here, p.sourceId, p.title), dated(p)))))];

function known({ me }: Here): string {
  const { sources, claims, entities, pending, on, brain } = me;
  const purpose = brain.purpose ? `${brain.purpose.replace(/([^.!?])$/, '$1.')} ` : '';
  const what = claims || entities || on.facts || on.labels ? `, ${claims || on.facts ? `and believes ${plural(claims, 'thing')} about` : 'and knows'} ${plural(entities, 'person, organisation, project or topic', 'people, organisations, projects and topics')}` : ', and you can search all of it';
  const left = pending && (on.facts || on.labels) ? ` ${plural(pending, 'source')} still to ${on.facts ? 'read for facts' : 'label'}.` : '';
  return `${purpose}It has read ${plural(sources, 'source')}${what}.${left}`;
}
const home = (here: Here): View => [
  here.me.sources ? h('p.soft', known(here)) : h('p', 'This brain is empty. ', h('a', { href: to(here, 'feeding') }, 'Feed it'), ' some mail, meeting notes or documents to begin.'),
  here.me.sources > 0 && h('div.two', h('section', h('h2', 'Latest sources'), h('ul.list', here.me.latest.map((s) => h('li.apart', sourceLink(here, s.id, s.title), h('span.soft.small', `${spaced(s.kind)}, ${day(s.at)}`))))),
    here.me.top.length > 0 && h('section', h('h2', 'Most connected'), h('ul.list', here.me.top.map((e) => h('li', thing(here, e)))))),
  here.me.skills.length > 0 && h('section', h('h2', 'Skills it has learned'), h('ul.list', here.me.skills.map((s) => h('li', h('a', { href: to(here, `skill/${s.id}`) }, s.name), h('div.soft.small', s.description))))),
];

const EVERYTHING = 'Everything the brain keeps a page on.';
function things(here: Here, { type, entities }: On<'things'>): View {
  if (!entities.length && !type) return [top('People and things', EVERYTHING), offer(here, 'labels', 'facts')];
  return [top('People and things', EVERYTHING, h('label', h('select', { 'aria-label': 'Show', onchange: (e) => { const v = valueOf(e); return goes(() => to(here, `things${v ? `?type=${encodeURIComponent(v)}` : ''}`))(e); } },
    h('option', { value: '' }, 'All kinds'), here.me.types.map((t) => h('option', { value: t.type, selected: t.type === type }, `${spaced(t.type)} (${t.n})`))))),
  h('ul.list.sheet', entities.map((e) => h('li.apart', h('div', thing(here, e), h('div.soft.small', [spaced(e.type), ...e.also.slice(0, 4)].join(', '))), h('span.soft.small', listed(e.sources && plural(e.sources, 'document'), (e.claims || !e.sources) && plural(e.claims, 'claim'))))))];
}

/** What a claim took the place of, and what that did before. */
const before = (all: readonly Claim[], c: Claim, seen = new Set<string>()): Claim[] => all.filter((p) => p.replacedBy === c.id && !seen.has(p.id)).flatMap((p) => { seen.add(p.id); return [p, ...before(all, p, seen)]; });
function one(here: Here, { opened, merged }: On<'thing'>): View {
  const { entity: e, claims, named, together } = opened;
  const live = claims.filter((c) => c.status !== 'past');
  const shown = new Set(live.flatMap((c) => before(claims, c).map((p) => p.id)));
  const rest = claims.filter((c) => c.status === 'past' && !shown.has(c.id));
  const others = [...new Map(live.flatMap((c) => [c.subject, c.object, ...c.also]).flatMap((x) => (x && x.id !== e.id ? [[x.id, x] as const] : []))).values()];
  const inThese = named.length > 0 && [h('h2', `In ${plural(e.sources, 'document')}`), h('ul.list', named.toReversed().map((s) => h('li', sourceLink(here, s.id, s.title), h('span.soft', `, ${day(s.at)}`))))];
  return [top(e.name, [spaced(e.type), ...e.also].join(', ')), h('div.two', h('div',
    live.length ? h('ul.claims', live.map((c) => claim(here, 'now', c, { was: before(claims, c) }))) : inThese || h('p', 'Nothing is known about this now.'),
    rest.length > 0 && h('section', h('h2', 'No longer true'), h('ul.claims', rest.map((c) => claim(here, 'past', c))))),
  h('div', live.length > 0 && inThese,
    together.length > 0 && [h('h2', 'Often named with it'), h('ul.list', together.map((x) => h('li', thing(here, x), h('span.soft.small', ` ${plural(x.sources, 'document')}`))))],
    others.length > 0 && [h('h2', 'Linked to'), h('ul.list', others.map((x) => h('li', thing(here, x))))],
    merged.length > 0 && [h('h2', 'Includes'), h('ul.list', merged.map((m) => h('li.apart', m.name, may(here.me, 'owner') && h('button.quiet', does(here, job(here, 'POST', `/entities/${m.id}/separate`, undefined, { said: 'Separated.' })), 'Separate'))))]))];
}

const WORDS = { merge: ['They are the same', 'They are different'], conflict: ['Believe the new one', 'Keep the old one'], term: ['Add it', 'Do not add it'], skill: ['Teach it', 'Do not teach it'] } as const;
function review(here: Here, { items }: On<'review'>): View {
  const decides = (id: string, approve: boolean) => does(here, job(here, 'POST', '/review', { id, approve }, { key: `review ${here.base} ${id}`, said: 'Decided.' }));
  return [top('Review', 'What the brain will not decide by itself. Agents cannot approve anything, only owners can.'),
    items.length ? items.map((i) => h('section.sheet', h('h2', i.title), i.kind === 'skill' ? h('div.skill', { tabindex: 0 }, i.detail) : h('p', i.detail), may(here.me, 'owner') && h('div.row', h('button.go', decides(i.id, true), WORDS[i.kind][0]), h('button', decides(i.id, false), WORDS[i.kind][1])))) : h('p', 'Nothing is waiting.')];
}

function settings(here: Here, { terms }: On<'settings'>): View {
  const { me, base, model } = here;
  const owner = may(me, 'owner');
  const isBusy = (key: string) => ({ disabled: model.busy.has(key) });
  const [save, define, erase] = [`PATCH ${base}`, `POST ${base}/terms`, `DELETE ${base}`];
  const about = h('form.stack.sheet', sends(({ name, purpose, domains = '' }) => job(here, 'PATCH', '', { name, purpose, domains: domains.split(/[\s,]+/).filter(Boolean) }, { said: 'Saved.' })),
    h('label', 'Name', h('input', { name: 'name', value: me.brain.name, required: true, maxlength: 100 })), h('label', 'What it is for', h('textarea', { name: 'purpose', maxlength: 2000 }, me.brain.purpose)),
    h('label', 'Your email domains ', h('span.soft', '(mail from anywhere else counts as outside)'), h('input', { name: 'domains', value: me.brain.domains.join(', '), placeholder: 'your-company.com' })), h('button.go', isBusy(save), 'Save'));
  const add = h('form.row', sends((fields) => job(here, 'POST', '/terms', fields, { said: 'Added.' })),
    h('select', { name: 'of', 'aria-label': 'Kind' }, h('option', { value: 'entity' }, 'A kind of thing'), h('option', { value: 'relation' }, 'A kind of link'), h('option', { value: 'topic' }, 'A topic')), h('input', { name: 'name', required: true, placeholder: 'name, like vessel', 'aria-label': 'Name' }), h('input', { name: 'about', required: true, placeholder: 'What it means, or “one of: draft, signed, ended”', 'aria-label': 'Meaning' }), h('button.go', isBusy(define), 'Add'));
  const remove = h('form.row', sends(({ name = '' }) => (name.trim() === me.brain.name ? job(here, 'DELETE', '', undefined, { said: 'Deleted.', then: { is: 'go', to: '#/' } }) : 'That is not its name.')),
    h('input', { name: 'name', required: true, autocomplete: 'off', placeholder: `Type “${me.brain.name}” to delete it`, 'aria-label': 'Type its name to delete it' }), h('button.bad', isBusy(erase), 'Delete it'));
  const list = (of: Term['of']) => h('ul.list', terms.filter((t) => t.of === of && t.status === 'active').map((t) => h('li', h('div.apart', h('strong', spaced(t.name)), h('span.soft.small', plural(t.uses, 'use'))), h('div.soft.small', t.about))));
  return [top('Settings'), owner && about,
    h('section', h('h2', 'What it makes of what you feed'), h('p.soft', 'Everything can be searched at once, and that needs no model. These two read it all with a model and add to it.')), makes(here, 'labels'), makes(here, 'facts'),
    h('section', h('h2', 'Kinds of thing and link'), h('p.soft', 'The brain sorts what it learns into these. When it keeps needing a new one, it asks under Review.', owner && !me.on.labels && !me.on.facts && ' Adding your own kind of thing or topic switches labels on, unless you switched them off.'), owner && add,
      owner && me.on.labels && me.model.labeller && h('p.soft.small', 'New kinds and topics go on what is fed from now on. ', h('button.quiet', does(here, job(here, 'POST', '/relabel', undefined, { then: { is: 'relabelled' } })), 'Put them on everything'))),
    h('div.two', h('section', h('h2', 'Things'), list('entity')), h('div', h('section', h('h2', 'Topics'), list('topic')), h('section', h('h2', 'Links'), list('relation')))),
    h('p.soft.small', `${me.model.embedder ? `Search by meaning with ${me.model.embedder}` : 'Search by words'}. ${plural(me.model.tokens, 'model token')} used this month.`),
    me.model.lastError && h('p.mark', `The last reading in the background failed: ${me.model.lastError}`),
    owner && h('section', h('h2', 'Delete this brain'), h('p.soft', 'Every source and everything learned from them goes, for everyone, for good.'), remove)];
}

export function pageOf(here: Here, page: Exclude<Page, { is: 'yours' | 'agents' }>): View {
  switch (page.is) {
    case 'ask': return ask(here, page);
    case 'whole': return whole(here, page);
    case 'near': return around(here, page);
    case 'way': return way(here, page);
    case 'which': return which(here, page);
    case 'things': return things(here, page);
    case 'thing': return one(here, page);
    case 'several': return [top('Which one?', 'Several share this name.'), several(page.those, (e) => thing(here, e))];
    case 'sources': return look(here, page);
    case 'filters': return filters(here, page);
    case 'source': return source(here, page);
    case 'feeding': return feeding(here, page);
    case 'review': return review(here, page);
    case 'skill': return [top(page.skill.name, page.skill.description), h('div.sheet', h('div.skill', { tabindex: 0 }, page.skill.body))];
    case 'settings': return settings(here, page);
  }
}
