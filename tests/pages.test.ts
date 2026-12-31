/** What happens on the dashboard, without a browser: `update` says what follows, and what the browser is asked to do. */
import { describe, expect, it } from 'vitest';
import type * as brain from '../src/types.js';
import { read, sources } from '../web/address.js';
import { initial, type Command, type Job, type Message, type Model, type Page } from '../web/model.js';
import { change, filtersOf, policyOf } from '../web/policy.js';
import { update } from '../web/update.js';
import { marked } from '../web/words.js';

const us = { alone: false, person: { id: 'p', name: 'Mei' }, organizations: [] };
/** Goes through these one after the other, and gives the model and the last commands. */
const after = (model: Model, ...messages: Message[]) => messages.reduce<readonly [Model, readonly Command[]]>(([now], message) => update(now, message), [model, []]);
const open = (page: Page, model = initial): Model => {
  const [asked, [load]] = update(model, { is: 'moved', hash: '#/b/' });
  if (load?.do !== 'load') throw new Error('Nothing was loaded.');
  return update(asked, { is: 'loaded', run: load.run, open: { us, me: null, address: load.address, page } })[0];
};
const pageOf = (model: Model) => (model.screen.is === 'open' ? model.screen.page : model.screen);
const job: Job = { key: 'k', calls: [{ method: 'POST', path: '/x' }], said: 'Done.', next: { is: 'again' } };
const feeding: Page = { is: 'feeding', rules: [], gaps: [], pending: 1, outside: false, over: false, sent: [] };
const found: brain.Look = { total: 0, sources: [], claims: [], leftOut: [] };

describe('moving about', () => {
  it('keeps the page that was opened last when an earlier one is slow', () => {
    const [first] = update(initial, { is: 'moved', hash: '#/' });
    const [second] = update(first, { is: 'moved', hash: '#/agents' });
    const address = { place: '', page: '', id: undefined, asked: new Map() };
    const late: Message = { is: 'loaded', run: first.asked, open: { us, me: null, address, page: { is: 'yours', brains: [] } } };
    expect(update(second, late)).toEqual([second, []]);
    expect(pageOf(update(second, { ...late, run: second.asked })[0])).toMatchObject({ is: 'yours' });
  });
  it('says what is wrong with an address, and shows the door to who is not signed in', () => {
    expect(update(initial, { is: 'moved', hash: '#/%' })[0].screen).toEqual({ is: 'problem', message: 'URI malformed' });
    const [asked] = update(initial, { is: 'moved', hash: '#/b/map' });
    expect(update(asked, { is: 'failed', run: asked.asked, hash: '#/b/map', signedOut: true, message: 'x' })[0].screen).toEqual({ is: 'door', hash: '#/b/map' });
  });
  it('reads an address, and writes only what is not empty into one', () => {
    expect(read('#/b/source/s%201?q=a+b&q=c')).toEqual({ place: 'b', page: 'source', id: 's 1', asked: new Map([['q', 'a b']]) });
    const looking = { show: 'all', mine: true, words: 'crane', from: 50 } as const;
    expect(sources(looking, {})).toBe('sources?show=all&mine=1&words=crane');
    expect(sources(looking, { from: 100, mine: false })).toBe('sources?show=all&words=crane&from=100');
  });
});

describe('a button', () => {
  it('does nothing when it is pressed again before the first time is over', () => {
    const [busy, commands] = update(initial, { is: 'pressed', job });
    expect(commands).toEqual([{ do: 'call', job }]);
    expect(update(busy, { is: 'pressed', job })).toEqual([busy, []]);
    const [free, then] = update(busy, { is: 'answered', job, answer: {} });
    expect(free.busy.size).toBe(0);
    expect(free.toast).toMatchObject({ text: 'Done.', bad: false, on: true });
    expect(then.map((c) => c.do)).toEqual(['quiet', 'show']);
  });
  it('says why it did not work, and can be pressed again', () => {
    const [model] = after(initial, { is: 'pressed', job }, { is: 'refused', key: 'k', message: 'No.' });
    expect([model.busy.size, model.toast.text, model.toast.bad]).toEqual([0, 'No.', true]);
  });
  it('leaves a newer word on the screen when the time of an older one is up', () => {
    const [model] = after(initial, { is: 'wrong', message: 'One.' }, { is: 'wrong', message: 'Two.' });
    expect(update(model, { is: 'quiet', toast: model.toast.id - 1 })[0].toast.on).toBe(true);
    expect(update(model, { is: 'quiet', toast: model.toast.id })[0].toast.on).toBe(false);
  });
});

describe('removing', () => {
  const base = '/brains/b';
  const removes: Message = { is: 'removes', base, chosen: [{ id: 's', title: 'S' }], after: { is: 'again' } };
  it('asks first, and does nothing when they keep it', () => {
    const [asked, [link]] = update(open({ is: 'sources', looking: { show: 'all', mine: false, words: '', from: 0 }, found, chosen: new Map() }), removes);
    if (link?.do !== 'link') throw new Error('It did not look what goes along.');
    const [shown] = update(asked, { is: 'linked', removing: { ...link.removing, brought: [], around: [] } });
    expect(update(asked, removes)[1]).toEqual([]);
    const [kept, nothing] = update(shown, { is: 'decided', yes: false, linked: true });
    expect([kept.removing, kept.busy.size, nothing]).toEqual([null, 0, []]);
    const [, gone] = update(shown, { is: 'decided', yes: true, linked: false });
    expect(gone).toMatchObject([{ do: 'remove', linked: false }]);
  });
  it('chooses all, one less, and none', () => {
    const those = ['a', 'b'].map((id) => ({ id, title: id }));
    const start = open({ is: 'sources', looking: { show: 'all', mine: false, words: '', from: 0 }, found, chosen: new Map() });
    const [one] = after(start, { is: 'chose', those, on: true }, { is: 'chose', those: those.slice(0, 1), on: false });
    expect(pageOf(one)).toMatchObject({ chosen: new Map([['b', 'b']]) });
    expect(pageOf(update(one, { is: 'chose', those, on: false })[0])).toMatchObject({ chosen: new Map() });
  });
});

describe('files that are sent', () => {
  const files = ['a.txt', 'b.txt'].map((name) => new File(['x'], name));
  it('go one after the other, to the brain that they were dropped on, also when another page is open', () => {
    const [first, [one]] = update(open(feeding), { is: 'dropped', base: '/brains/b', files });
    if (one?.do !== 'send') throw new Error('Nothing was sent.');
    expect([one.file.name, one.batch.outside]).toEqual(['a.txt', false]);
    // It holds for the second one, which is still to go.
    const [ticked] = update(first, { is: 'outside', on: true });
    const [second, [two]] = update(ticked, { is: 'arrived', batch: one.batch.id, id: one.id, became: { failed: 'Too large.' } });
    expect(two).toMatchObject({ do: 'send', batch: { base: '/brains/b', outside: true } });
    expect(pageOf(second)).toMatchObject({ sent: [{ name: 'a.txt', became: { failed: 'Too large.' } }, { name: 'b.txt', became: null }] });
    const elsewhere = open({ is: 'review', items: [] }, first);
    expect(update(elsewhere, { is: 'arrived', batch: one.batch.id, id: one.id, became: null })[1]).toMatchObject([{ do: 'send', batch: { base: '/brains/b' } }]);
  });
});

describe('the rules of what may come in', () => {
  const kept: brain.Policy = { screen: '', extract: '', filters: [
    { do: 'leave_out', name: 'News', fixed: true, from: ['a.com', 'b.com'], external: false, olderThanDays: 30 }, { do: 'take', name: '', fixed: false }] };
  const next = () => { let n = 0; return () => --n; };
  it('come back as they were, and only those of the brain say whether they are fixed', () => {
    const { rules } = policyOf(next(), kept);
    expect(filtersOf(rules, true)).toEqual(kept.filters);
    expect(filtersOf(rules, false)).toEqual([{ do: 'leave_out', name: 'News', from: ['a.com', 'b.com'], external: false, olderThanDays: 30 }, { do: 'take', name: '' }]);
  });
  it('move, change and go', () => {
    const { rules } = policyOf(next(), kept);
    const [news, all] = rules;
    if (!news || !all) throw new Error('There are two.');
    expect(change(rules, 1, { is: 'down', rule: news.id }).map((r) => r.id)).toEqual([all.id, news.id]);
    expect(change(rules, 1, { is: 'up', rule: news.id })).toBe(rules);
    expect(change(rules, 1, { is: 'deleted', rule: news.id })).toEqual([all]);
    const [, more] = change(rules, 1, { is: 'condition', rule: all.id });
    expect(more?.conditions).toEqual([{ id: 1, field: 'words', value: '' }]);
    // Another field starts empty, or with the first of its choices.
    const [, outside] = change(change(rules, 1, { is: 'condition', rule: all.id }), 2, { is: 'field', rule: all.id, condition: 1, to: 'external' });
    expect(outside?.conditions).toEqual([{ id: 1, field: 'external', value: 'true' }]);
  });
  it('look at each thing once', () => {
    const { rules } = policyOf(next(), kept);
    const [news] = rules;
    const twice = change(change(rules, 1, { is: 'condition', rule: news?.id ?? 0 }), 2, { is: 'condition', rule: news?.id ?? 0 });
    expect(filtersOf(twice, true)).toContain('looks at each thing once');
  });
});

it('marks in an original what claims rest on, and leaves the rest as it is', () => {
  expect(marked('The crane\nis due in May.', ['crane is due', 'due in'])).toEqual([
    { text: 'The ', mark: false }, { text: 'crane\nis due', mark: true }, { text: '', mark: false }, { text: ' in', mark: true }, { text: ' May.', mark: false }]);
  expect(marked('a (b', ['(b'])).toEqual([{ text: 'a ', mark: false }, { text: '(b', mark: true }, { text: '', mark: false }]);
});
