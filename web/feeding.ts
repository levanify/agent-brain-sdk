/** Feeding a brain: files, notes, the rules of agents, and what it could not answer. */
import { h, isChecked, type View } from './dom.js';
import type { Message, Page, Sent } from './model.js';
import { does, type Here, job, sends, sourceLink, top } from './parts.js';
import type { FileResult } from '../src/types.js';
import { became, day, may } from './words.js';

/** On a page without https there is no `randomUUID`. */
const unique = (): string => [...crypto.getRandomValues(new Uint8Array(16))].map((n) => n.toString(16).padStart(2, '0')).join('');

const result = (here: Here, r: FileResult): View => [r.id ? sourceLink(here, r.id, r.title) : r.title, became(r), r.inside.length > 0 && h('ul.list.small', r.inside.map((x) => h('li', result(here, x))))];
const line = (here: Here, { id, name, became: r }: Sent) => h('li', { key: id }, r === null ? `${name}: sending` : 'failed' in r ? `${name}: ${r.failed}` : result(here, r));

export function feeding(here: Here, { rules, gaps, pending, outside, over, sent }: Extract<Page, { is: 'feeding' }>): View {
  const { me, base, model } = here;
  const editor = may(me, 'editor');
  const fill = { is: 'fill', base } as const;
  const drops = (files: FileList | null | undefined): Message => ({ is: 'dropped', base, files: [...files ?? []] });
  const area = h('label', { class: over ? 'drop over' : 'drop',
    ondragover: (e) => { e.preventDefault(); return { is: 'over', on: true }; }, ondragleave: () => ({ is: 'over', on: false }),
    ondrop: (e) => { e.preventDefault(); return drops(e.dataTransfer?.files); } },
  h('input', { type: 'file', multiple: true, onchange: ({ currentTarget: el }) => {
    if (!(el instanceof HTMLInputElement)) return undefined;
    const message = drops(el.files);
    el.value = '';
    return message;
  } }), h('strong', 'Drop files here, or choose them'), h('div.soft.small', 'Any file: emails with what is attached to them, PDF, scans, pictures, Word, Excel, PowerPoint, archives'));

  const noteKey = `note ${base}`;
  const note = h('form.stack', { name: 'note', ...sends(({ title, text }) => job(here, 'POST', '/feed', { key: `note:${unique()}`, kind: 'note', title, text, author: me.me.name }, { key: noteKey, said: 'Added.', then: { is: 'empty', form: 'note' } })) },
    h('label', 'Title', h('input', { name: 'title', required: true, maxlength: 300, placeholder: 'Coffee with Priya' })), h('label', 'What happened', h('textarea', { name: 'text', required: true })), h('button.go', { disabled: model.busy.has(noteKey) }, 'Add the note'));
  const addRule = job(here, 'POST', '/rules', undefined);
  const rule = h('form.stack', { name: 'rule', ...sends((fields) => job(here, 'POST', '/rules', fields, { said: 'Rule added.', then: { ...fill, form: 'rule' } })) },
    h('label', 'Name', h('input', { name: 'name', required: true, maxlength: 100, placeholder: 'Vendor mail' })),
    h('label', 'What your agent should bring, and leave out', h('textarea', { name: 'instructions', required: true, maxlength: 4000, placeholder: 'Emails and meeting notes about robotics vendors we are talking to. Leave out invoices and anything about individuals’ performance.' })),
    h('label', 'When', h('input', { name: 'schedule', value: 'every weekday morning', maxlength: 100 })), h('button.go', { disabled: model.busy.has(addRule.key) }, 'Add the rule'));
  const read = job(here, 'POST', '/tend', undefined, { first: 'Reading. This can take a few minutes.', then: { is: 'tended', base } });

  return [top('Feeding', 'The brain learns only what people bring to it, and everyone it is shared with can read what you bring.', me.pending > 0 && (me.model.organiser || me.model.labeller) && editor && h('button', { hidden: !pending, ...does(here, read) }, `Read ${pending} now`)),
    editor && h('div.two', h('section', area, h('label.small', h('input', { type: 'checkbox', checked: outside, onchange: (e) => ({ is: 'outside', on: isChecked(e) }) }), ' Written by someone outside the team'), h('ul.list', sent.map((s) => line(here, s)))), h('section', h('h2', 'Write a note'), note)),
    h('div.two', h('section', h('h2', 'Rules'), h('p.soft', 'Your own agent follows your rules with your own mailbox and files. Ask it to “feed the brain”, or schedule that.'),
      h('ul.list', rules.map((r) => h('li', { key: r.id }, h('div.apart', h('strong', r.name), (r.owner === me.me.id || may(me, 'owner')) && h('button.quiet', does(here, job(here, 'DELETE', `/rules/${r.id}`, undefined, { said: 'Rule removed.', then: fill })), 'Remove')), h('p', r.instructions), h('div.soft.small', `${r.ownerName ? `${r.ownerName}, ` : ''}${r.schedule}, last finished ${r.lastRunAt ? day(r.lastRunAt) : 'never'}`)))),
      editor && h('details', h('summary', 'Add a rule'), rule)),
    h('section', h('h2', 'It could not answer'), h('div', gaps.length ? h('ul.list', gaps.map((g) => h('li.apart', { key: g.id }, h('span', g.question, g.times > 1 && h('span.soft', `, ${g.times} times`)), editor && h('button.quiet', does(here, job(here, 'DELETE', `/gaps/${g.id}`, undefined, { then: fill })), 'Dismiss')))) : h('p.soft', 'No open questions.'))))];
}
