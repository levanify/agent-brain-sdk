/** Looking after a brain: everything in it to look through and remove, one original, and what may come in. */
import type { Claim, LeftOut, Look } from '../src/types.js';
import { sources as addressOf } from './address.js';
import { PAGE } from './api.js';
import { fieldsOf, h, isChecked, valueOf, type View } from './dom.js';
import { type Condition, type Message, type Named, type Page, type Policy, type Removing, type Rule, type RuleChange, SHOW, type Whose } from './model.js';
import { claim, does, goes, type Here, job, sourceLink, to, top } from './parts.js';
import { LOOKS } from './policy.js';
import { day, likely, listed, marked, may, number, plural, size, spaced } from './words.js';

export function look(here: Here, { looking, found: r, chosen }: Extract<Page, { is: 'sources' }>): View {
  const { me, base, model } = here;
  const { show, mine, words, from } = looking;
  const [facts, editor] = [show === 'facts', may(me, 'editor')];
  const at = (change: Partial<typeof looking>) => to(here, addressOf(looking, change));
  const those: Named[] = facts ? r.claims.map((c) => ({ id: c.id, title: c.text })) : show === 'left_out' ? [] : r.sources.map(({ id, title }) => ({ id, title }));

  const pick = ({ id, title }: Named) => editor && h('input', { type: 'checkbox', 'aria-label': `Choose ${title}`, checked: chosen.has(id), onchange: (e) => ({ is: 'chose', those: [{ id, title }], on: isChecked(e) }) });
  const source = (s: Look['sources'][number]) => h('li.pick', pick(s), h('div', sourceLink(here, s.id, s.title), h('div.soft.small',
    listed(s.author, s.trust === 'external' && 'from outside', s.fedByName && `brought by ${s.fedByName}`, s.cameWith && `came with “${s.cameWith}”`, s.inside > 0 && `${plural(s.inside, 'file')} inside`)),
  s.unread && h('div.small.mark', `Not read: ${s.unread}`)),
  h('span.soft.small', `${spaced(s.kind)}, ${day(s.at)}${likely(s.datedBy)}`, h('br'), s.claims || (s.organised && me.on.facts) ? plural(s.claims, 'fact') : me.on.facts && 'waiting'));
  const kept = (l: LeftOut) => h('li.apart', h('div', h('div', l.title), h('div.soft.small', listed(l.author, l.at && day(l.at), l.by && `brought by ${l.by}`)), h('div.small', l.reason)),
    l.allowed ? h('span.soft.small', 'Let in when it is fed again') : editor && h('button.quiet', does(here, job(here, 'POST', '/allow', { key: l.key }, { key: `allow ${base} ${l.key}`, said: 'It is let in the next time it is fed.' })), 'Let it in'));
  const fact = (c: Claim) => h('li.pick.fact', pick({ id: c.id, title: c.text }), h('ul.claims', claim(here, 'fact', c, { subject: true })));

  const picked = [...chosen].map(([id, title]) => ({ id, title }));
  const removes = (): Message => (facts ? { is: 'asks', words: `Remove ${plural(chosen.size, 'fact')}? The emails and files they came from stay. If something is wrong or over, correct it instead: that keeps its history.`,
    job: { key: `remove ${base}`, calls: picked.map(({ id }) => ({ method: 'DELETE', path: `${base}/claims/${id}` })), said: 'Removed.', next: { is: 'again' } } } : { is: 'removes', base, chosen: picked, after: { is: 'again' } });
  const rows = facts ? r.claims.map(fact) : show === 'left_out' ? r.leftOut.map(kept) : r.sources.map(source);
  const last = Math.min(from + PAGE, r.total);
  return [top('Sources', 'Every email, file and fact in this brain. Removing one takes what came with it, and every fact that only it supports.',
    editor && h('button.bad', { hidden: !chosen.size, disabled: model.busy.has(`remove ${base}`), onclick: removes }, `Remove ${chosen.size}`)),
  h('div.bar', h('nav.tabs', { 'aria-label': 'Show' }, SHOW.filter(([k]) => k !== 'left_out' || editor).map(([k, label]) => h('a', { href: at({ show: k }), 'aria-current': k === show ? 'page' : null }, label))),
    h('form.ask.small', { role: 'search', onsubmit: (e) => goes(() => at({ words: (fieldsOf(e)['words'] ?? '').trim() }))(e) },
      h('input', { name: 'words', value: words, placeholder: facts ? 'Words in the fact' : 'Title, sender or file name', 'aria-label': 'Find' }), h('button', 'Find'))),
  h('div.sheet', h('div.apart.small.heading', h('div.row', rows.length > 0 && show !== 'left_out' && editor && h('label', h('input', { type: 'checkbox', checked: chosen.size > 0 && chosen.size === those.length, onchange: (e) => ({ is: 'chose', those, on: isChecked(e) }) }), ' All on this page'),
    h('label', h('input', { type: 'checkbox', checked: mine, onchange: (e) => goes(() => at({ mine: isChecked(e) }))(e) }), ' Only what I brought')),
  h('span.soft', r.total ? `${number(from + 1)} to ${number(last)} of ${number(r.total)}` : 'None')),
  rows.length ? h('ul.list', rows) : h('p', words || mine ? 'Nothing fits.' : show === 'left_out' ? 'Nothing has been left out.' : 'Nothing here yet.'),
  r.total > PAGE && h('div.row', from > 0 && h('a.button', { href: at({ from: Math.max(0, from - PAGE) }) }, 'Before'), last < r.total && h('a.button', { href: at({ from: last }) }, 'Next')))];
}

/** Shows what goes along before anything goes. */
export function removing({ me }: Here, { id, chosen, brought, around }: Removing) {
  const names = (all: readonly Named[]) => h('ul.list.small', all.slice(0, 12).map((x) => h('li', x.title)), all.length > 12 && h('li.soft', `and ${all.length - 12} more`));
  const [only] = chosen;
  const closed = (e: Event): Message | undefined => {
    const box = e.currentTarget;
    if (!(box instanceof HTMLDialogElement)) return undefined;
    const linked = box.querySelector('input');
    return { is: 'decided', yes: box.returnValue === 'yes', linked: !linked || linked.checked };
  };
  return h('dialog', { key: `removing ${id}`, modal: true, onclose: closed }, h('form.stack', { method: 'dialog' }, h('h2', only && chosen.length === 1 ? `Remove “${only.title}”?` : `Remove ${chosen.length} of them?`),
    chosen.length > 1 && names(chosen),
    brought.length > 0 && h('div', h('p', `${plural(brought.length, 'file')} that came inside will go too:`), names(brought)),
    around.length > 0 && h('div', h('label', h('input', { type: 'checkbox', checked: true }), ` Also remove ${plural(around.length, 'other')} linked to it: the email it came with, or the rest of the conversation`), names(around)),
    h('p.soft', `Facts that nothing else supports go too, and so does the original. It will not be taken back if someone feeds it again. This cannot be undone.${may(me, 'owner') ? '' : ' You can remove only what you brought.'}`),
    h('div.row', h('button.go.danger', { value: 'yes' }, 'Remove'), h('button', { value: 'no' }, 'Keep'))));
}

export function source(here: Here, { id, opened }: Extract<Page, { is: 'source' }>): View {
  const { me, base, model } = here;
  const { source: s, text, claims, changed, disputed, inside, cameWith, conversation } = opened;
  const others = (title: string, list: typeof inside) => list.length > 0 && h('section', h('h2', title), h('ul.list', list.map((x) => h('li', sourceLink(here, x.id, x.title), h('span.soft', `, ${day(x.at)}`), x.unread && h('div.small.mark', `Not read: ${x.unread}`)))));
  const quotes = claims.flatMap((c) => c.evidence.filter((e) => e.sourceId === id).map((e) => e.quote));
  return [top(s.title, listed(s.author, spaced(s.kind), day(s.at) + likely(s.datedBy), s.trust === 'external' && 'from outside', s.fedByName && `brought by ${s.fedByName}`), s.file && h('a.button', { href: `/v1${base}/sources/${id}/file` }, `Original (${size(s.file.size)})`),
    may(me, 'editor') && h('button.bad', { disabled: model.busy.has(`remove ${base}`), onclick: () => ({ is: 'removes', base, chosen: [{ id, title: s.title }], after: { is: 'go', to: to(here, 'sources') } }) }, 'Remove')),
  s.unread && h('p.changed', `Its text could not be read: ${s.unread}. The original is kept.`),
  s.replacedBy && h('p.changed', 'There is a newer version: ', sourceLink(here, s.replacedBy, 'open it'), '.'),
  changed.length > 0 && h('div', changed.map((c) => h('p.changed', `“${c.quote}” Since then: ${c.now}`))),
  disputed.length > 0 && h('div', disputed.map((c) => h('p.changed', `“${c.quote}” A better source says: ${c.now}`))),
  h('div.two', h('div.sheet.original', marked(text, quotes).map((part) => (part.mark ? h('mark', part.text) : part.text))),
    h('div', others('Files inside', inside), others('Came with', cameWith), others('In the same conversation', conversation), h('h2', 'What the brain took from it'), claims.length ? h('ul.claims', claims.map((c) => claim(here, 'took', c, { subject: true }))) : h('p.soft', !me.on.facts ? 'Nothing. Facts are switched off.' : s.organised ? 'Nothing lasting.' : 'Not read for facts yet.')))];
}

// What may come in

export function filters(here: Here, { mine, brain }: Extract<Page, { is: 'filters' }>): View {
  const owner = may(here.me, 'owner');
  return [top('What may come in', 'Rules decide first, in order, and the first that fits wins. What no rule fits is taken. Then, if you wrote a filter in your own words, a model looks at each email that is left.'),
    may(here.me, 'editor') && h('section', h('h2', 'For what I bring'), h('p.soft', 'These come before the rules of the brain, except its fixed ones. Your own words replace those of the brain.'), editor(here, 'mine', mine, true)),
    h('section', h('h2', 'For everyone'), h('p.soft', owner ? 'These rules come after each person’s own. A fixed one comes first, so nobody can overrule it. Your words to the model hold for whoever wrote none.' : 'Set by the owners of this brain.'), editor(here, 'brain', brain, owner))];
}
function editor({ base, model }: Here, whose: Whose, policy: Policy, open: boolean) {
  const did = (change: RuleChange): Message => ({ is: 'rule', whose, change });
  const text = (name: 'screen' | 'extract', label: string, hint: string, placeholder: string) => h('label', label, h('span.soft.small', ` ${hint}`), h('textarea', { name, maxlength: 4000, placeholder, value: policy[name] }));
  return h('form.stack.sheet', { onsubmit: (e) => {
    e.preventDefault();
    const { screen = '', extract = '' } = fieldsOf(e);
    return { is: 'savesPolicy', base, whose, screen, extract };
  } }, h('fieldset.stack', { disabled: !open },
    h('ol.plain.rules', policy.rules.map((r) => ruleRow(r, whose === 'brain', did))), h('button', { type: 'button', onclick: () => did({ is: 'added' }) }, 'Add a rule'),
    text('screen', 'Which emails to keep', '(a model reads this for each email)', 'Keep what is about vendors, contracts and decisions. Leave out newsletters, private matters and anything about pay.'),
    text('extract', 'What to record from them', '(a model reads this when it takes out facts)', 'Record prices, delivery dates, and who agreed to what. Do not record travel plans.'),
    open && h('button.go', { disabled: model.busy.has(`policy ${whose}`) }, 'Save')));
}

type Did = (change: RuleChange) => Message;
function ruleRow({ id, leaves, fixed, conditions }: Rule, fixable: boolean, did: Did) {
  const quiet = (label: string, change: RuleChange) => h('button.quiet', { type: 'button', onclick: () => did(change) }, label);
  return h('li', { key: id }, h('div.apart', h('div.row', h('select', { 'aria-label': 'What to do', onchange: (e) => did({ is: 'does', rule: id, leaves: valueOf(e) === 'leave_out' }) }, h('option', { value: 'leave_out', selected: leaves }, 'Leave out'), h('option', { value: 'take', selected: !leaves }, 'Take')),
    fixable && h('label.small', h('input', { type: 'checkbox', checked: fixed, onchange: (e) => did({ is: 'fixed', rule: id, fixed: isChecked(e) }) }), ' Fixed')),
  h('div.row', quiet('Up', { is: 'up', rule: id }), quiet('Down', { is: 'down', rule: id }), quiet('Delete', { is: 'deleted', rule: id }))),
  h('div.conditions', conditions.map((c) => conditionRow(id, c, did))), h('p.soft.small', { hidden: conditions.length > 0 }, 'Fits everything that no rule above fits.'), quiet('Add a condition', { is: 'condition', rule: id }));
}
function conditionRow(rule: number, { id, field, value }: Condition, did: Did) {
  const { label, typed, example } = LOOKS.find((l) => l.field === field) ?? { label: field, typed: 'list', example: '' };
  const writes = (e: Event) => did({ is: 'value', rule, condition: id, to: valueOf(e) });
  return h('div.row', { key: id }, h('select', { 'aria-label': 'What it looks at', onchange: (e) => did({ is: 'field', rule, condition: id, to: valueOf(e) }) }, LOOKS.map((l) => h('option', { value: l.field, selected: l.field === field }, `if it ${l.label}`))),
    typeof typed === 'object' ? h('select', { key: field, 'aria-label': label, onchange: writes }, typed.map(([v, text]) => h('option', { value: v, selected: v === value }, text)))
      : h('input', { key: field, 'aria-label': label, placeholder: example, value, required: true, ...(typed === 'number' ? { type: 'number', min: 1 } : {}), oninput: writes }),
    h('button.quiet', { type: 'button', onclick: () => did({ is: 'dropped', rule, condition: id }) }, 'Take away'));
}
