/** What several pages of a brain show: headings, buttons that do something, links, claims and what the brain makes. */
import type { Claim, Entity, Overview } from '../src/types.js';
import { fieldsOf, h, type View } from './dom.js';
import type { Call, Job, Message, Model, Thing } from './model.js';
import { day, kind, may, plural, upper } from './words.js';

/** The brain that is open, and what somebody has unfolded or pressed there. */
export interface Here { me: Overview; base: string; model: Model }

export const top = (title: string, about?: string, ...actions: View[]) => h('header.top', h('div', h('h1', title), about && h('p.soft', about)), actions.length > 0 && h('div.row', actions));
export const to = ({ me }: Here, page: string): string => `#/${me.brain.id}/${page}`;
export const thing = (here: Here, e: Thing) => h(`a.of.${kind(e.type)}`, { href: to(here, `thing/${e.id}`) }, e.name);
export const sourceLink = (here: Here, id: string, title: string) => h('a', { href: to(here, `source/${id}`) }, title);

/** One call to this brain, which is its own name. */
export const job = ({ base }: Here, method: Call['method'], path: string, body: unknown, rest: Partial<Pick<Job, 'key' | 'first' | 'said' | 'next'>> = {}): Job =>
  ({ key: `${method} ${base}${path}`, calls: [{ method, path: base + path, ...(body === undefined ? {} : { body }) }], next: { is: 'again' }, ...rest });
/** For a button: what it does, and that it cannot be pressed again before that is over. */
export const does = ({ model }: Pick<Here, 'model'>, what: Job) => ({ disabled: model.busy.has(what.key), onclick: (): Message => ({ is: 'pressed', job: what }) });
/** For a form: what its fields are for. The name of the job is that of the form, whatever is typed. */
export const sends = (jobOf: (fields: Record<string, string>) => Job | string) => ({
  onsubmit: (event: SubmitEvent): Message => {
    event.preventDefault();
    const what = jobOf(fieldsOf(event));
    return typeof what === 'string' ? { is: 'wrong', message: what } : { is: 'pressed', job: what };
  },
});
export const goes = (hash: () => string) => (event: Event): Message => { event.preventDefault(); return { is: 'goes', to: hash() }; };

const datesOf = (c: Claim): string => upper([c.date ? `said ${day(c.date)}` : 'date unknown', c.from && day(c.from) !== day(c.date) && `true from ${day(c.from)}`, c.until && `until ${day(c.until)}`].filter(Boolean).join(', '));
/** `where`: one claim can stand twice on a page, and each is unfolded by itself. */
export function claim(here: Here, where: string, c: Claim, { was = [], subject = false }: { was?: readonly Claim[]; subject?: boolean } = {}) {
  const { model, me } = here;
  const [quotes, form] = [`${where} ${c.id} quotes`, `${where} ${c.id} form`];
  const isOpen = (key: string) => model.unfolded.has(key);
  const unfolds = (key: string) => ({ 'aria-expanded': String(isOpen(key)), onclick: (): Message => ({ is: 'unfolded', key }) });
  const correct = (body: { text: string | undefined; why: string | undefined } | { wrong: true }, said: string) => job(here, 'POST', `/claims/${c.id}/correct`, body, { said });
  const strike = correct({ wrong: true }, 'Struck out.');
  return h(`li.claim.${c.status}`, h('p.text', c.text), was.map((w) => h('p.was', w.text)), h('div.meta',
    h('span', datesOf(c)),
    c.status === 'disputed' && h('span.mark', 'Not settled'), c.trust === 'external' && h('span.mark', 'Said by an outsider'), c.trust === 'confirmed' && h('span.mark.good', 'Confirmed'),
    subject && [c.subject, c.object, ...c.also].map((e) => e && thing(here, e)),
    h('button.quiet', unfolds(quotes), c.evidence.length === 1 ? 'Show the source' : `Show ${c.evidence.length} sources`),
    c.status !== 'past' && may(me, 'editor') && h('button.quiet', unfolds(form), 'Correct')),
  h('div', { hidden: !isOpen(quotes) }, c.evidence.map((e) => h('blockquote', `“${e.quote}”`, h('footer', sourceLink(here, e.sourceId, e.title), `, ${day(e.at)}${e.trust === 'external' ? ', from outside' : ''}`)))),
  h('form.stack', { hidden: !isOpen(form), ...sends(({ text, why }) => correct({ text, why }, 'Corrected.')) },
    h('label', 'What is true', h('input', { name: 'text', required: true, maxlength: 400, value: c.text })), h('label', 'How you know ', h('span.soft', '(optional)'), h('input', { name: 'why', maxlength: 500 })),
    h('div.row', h('button.go', { disabled: model.busy.has(strike.key) }, 'Correct'), h('button', { type: 'button', ...does(here, strike) }, 'Strike it out'))));
}

/** What the brain makes besides searching. Each says what it gives and what it costs, because it reads everything with a model. */
const MAKES = {
  labels: { name: 'Labels', gives: 'Says for each part of a document whom and what it is about. Gives you the lists of people and things, and lets agents search for one of them.', costs: 'About 2 million model tokens for 1,000 emails.', by: 'labeller' },
  facts: { name: 'Facts', gives: 'Writes down each fact with its date and its source, keeps what used to be true, and draws the map.', costs: 'About 7 million model tokens for 1,000 emails, and much slower.', by: 'organiser' },
} as const;
type Made = keyof typeof MAKES;
export function makes(here: Here, what: Made) {
  const { me } = here;
  const { name, gives, costs, by } = MAKES[what];
  const [on, model] = [me.on[what], me.model[by]];
  const flip = job(here, 'POST', '/switches', { [what]: !on }, { key: `switch ${what} ${here.base}`, said: on ? 'Switched off. What was made stays.' : 'Switched on. What is already here is read in the next minutes.' });
  return h('section.sheet', h('div.apart', h('h2', name, h('span.soft', on ? ' on' : ' off')), may(me, 'owner') && (on || model) && h(on ? 'button' : 'button.go', does(here, flip), on ? `Switch ${what} off` : `Switch ${what} on`)),
    h('p', gives), h('p.soft.small', model ? `${costs} Made by ${model}.` : `${costs} No model is set on this server, so ${on ? 'nothing new is made' : 'it cannot be switched on'}.`));
}
/** Instead of an empty page: why it is empty, and what fills it. */
export const offer = (here: Here, ...what: Made[]): View => (what.some((w) => here.me.on[w]) ? h('p', here.me.pending ? `${plural(here.me.pending, 'source')} still to read. Look again in a few minutes.` : 'Nothing was found yet. Feed the brain some mail or notes first.')
  : [h('p', `This page is empty because ${what.join(' and ')} are switched off. Searching works without. ${may(here.me, 'owner') ? '' : 'An owner can switch this on.'}`), what.map((w) => makes(here, w))]);

export const several = (those: readonly Entity[], link: (e: Entity) => View) => h('ul.list', those.map((e) => h('li', link(e), h('div.soft.small', e.also.join(', ')))));
