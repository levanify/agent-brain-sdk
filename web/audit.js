/** Looking after a brain: everything in it to look through and remove, and what may come in. */
import { day, doing, h, likely, plural, spaced, toast, top } from './dom.js';

const SHOW = [['all', 'All sources'], ['emails', 'Emails'], ['files', 'Files and notes'], ['facts', 'Facts'], ['left_out', 'Left out']];
const PAGE = 50;

/** `kit` is what a page of one brain has at hand: who asks, its calls, its links, and how it shows a claim. */
export async function look(kit, query) {
  const { me, may, api, go, show, sourceLink, claim } = kit;
  const what = SHOW.some(([k]) => k === query.get('show')) ? query.get('show') : 'all';
  const [mine, words, offset] = [query.get('mine') === '1', query.get('words') ?? '', Number(query.get('from')) || 0];
  const at = (change) => { const q = new URLSearchParams(Object.entries({ show: what, mine: mine ? '1' : '', words, from: '', ...change }).filter(([, v]) => v)); return `sources?${q}`; };
  const r = await api('GET', `/look?${new URLSearchParams({ show: what, mine: String(mine), words, offset: String(offset), limit: String(PAGE) })}`);

  const chosen = new Map();
  const facts = what === 'facts';
  const remove = h('button.bad', { hidden: true, onclick: doing(() => (facts ? removeFacts() : removeSources())) });
  const boxes = [];
  const pick = (id, title) => {
    const box = h('input', { type: 'checkbox', 'aria-label': `Choose ${title}`, onchange: () => { if (box.checked) chosen.set(id, title); else chosen.delete(id); told(); } });
    boxes.push(box);
    return box;
  };
  const every = h('input', { type: 'checkbox', onchange: () => { const all = every.checked; for (const b of boxes) if (b.checked !== all) b.click(); } });
  function told() {
    remove.hidden = !chosen.size;
    remove.textContent = `Remove ${chosen.size}`;
    every.checked = chosen.size > 0 && chosen.size === boxes.length;
  }

  async function removeSources() {
    if (await removing(kit, [...chosen])) show();
  }
  async function removeFacts() {
    if (!confirm(`Remove ${plural(chosen.size, 'fact')}? The emails and files they came from stay. If something is wrong or over, correct it instead: that keeps its history.`)) return;
    for (const id of chosen.keys()) await api('DELETE', `/claims/${id}`);
    toast('Removed.'); show();
  }

  const source = (s) => h('li.pick', may('editor') && pick(s.id, s.title), h('div', sourceLink(s.id, s.title), h('div.soft.small', [
    s.author, s.trust === 'external' && 'from outside', s.fedByName && `brought by ${s.fedByName}`, s.cameWith && `came with “${s.cameWith}”`, s.inside > 0 && `${plural(s.inside, 'file')} inside`].filter(Boolean).join(', ')),
  s.unread && h('div.small.mark', `Not read: ${s.unread}`)),
  h('span.soft.small', `${spaced(s.kind)}, ${day(s.at)}${likely(s.datedBy)}`, h('br'), s.claims || (s.organised && me.on.facts) ? plural(s.claims, 'fact') : me.on.facts && 'waiting'));
  const kept = (l) => h('li.apart', h('div', h('div', l.title), h('div.soft.small', [l.author, l.at && day(l.at), l.by && `brought by ${l.by}`].filter(Boolean).join(', ')), h('div.small', l.reason)),
    l.allowed ? h('span.soft.small', 'Let in when it is fed again') : may('editor') && h('button.quiet', { onclick: doing(async () => { await api('POST', '/allow', { key: l.key }); toast('It is let in the next time it is fed.'); show(); }) }, 'Let it in'));

  const search = h('form.ask.small', { role: 'search', onsubmit: (e) => { e.preventDefault(); go(at({ words: search.elements.words.value.trim() })); } },
    h('input', { name: 'words', value: words, placeholder: facts ? 'Words in the fact' : 'Title, sender or file name', 'aria-label': 'Find' }), h('button', 'Find'));
  const rows = facts ? r.claims.map((c) => h('li.pick.fact', may('editor') && pick(c.id, c.text), h('ul.claims', claim(c, { subject: true })))) : what === 'left_out' ? r.leftOut.map(kept) : r.sources.map(source);
  const last = Math.min(offset + PAGE, r.total);
  return [top('Sources', 'Every email, file and fact in this brain. Removing one takes what came with it, and every fact that only it supports.', may('editor') && remove),
    h('div.bar', h('nav.tabs', { 'aria-label': 'Show' }, SHOW.filter(([k]) => k !== 'left_out' || may('editor')).map(([k, label]) => h('a', { href: `#/${me.brain.id}/${at({ show: k })}`, 'aria-current': k === what ? 'page' : null }, label))), search),
    h('div.sheet', h('div.apart.small.heading', h('div.row', rows.length > 0 && what !== 'left_out' && may('editor') && h('label', every, ' All on this page'),
      h('label', h('input', { type: 'checkbox', checked: mine, onchange: (e) => go(at({ mine: e.target.checked ? '1' : '' })) }), ' Only what I brought')),
    h('span.soft', r.total ? `${(offset + 1).toLocaleString('en-GB')} to ${last.toLocaleString('en-GB')} of ${r.total.toLocaleString('en-GB')}` : 'None')),
    rows.length ? h('ul.list', rows) : h('p', words || mine ? 'Nothing fits.' : what === 'left_out' ? 'Nothing has been left out.' : 'Nothing here yet.'),
    r.total > PAGE && h('div.row', offset > 0 && h('a.button', { href: `#/${me.brain.id}/${at({ from: String(Math.max(0, offset - PAGE)) || '' })}` }, 'Before'), last < r.total && h('a.button', { href: `#/${me.brain.id}/${at({ from: String(last) })}` }, 'Next')))];
}

/** Shows what goes along before anything goes. True when something was removed. */
export async function removing({ api, may }, chosen) {
  const ids = new Set(chosen.map(([id]) => id));
  const [brought, around] = [new Map(), new Map()];
  for (const [id] of chosen) {
    const l = await api('GET', `/sources/${id}/linked`);
    for (const x of l.brought) if (!ids.has(x.id)) brought.set(x.id, x);
    for (const x of l.around) if (!ids.has(x.id)) around.set(x.id, x);
  }
  for (const id of brought.keys()) around.delete(id);
  const names = (list) => { const all = [...list]; return h('ul.list.small', all.slice(0, 12).map((x) => h('li', x.title)), all.length > 12 && h('li.soft', `and ${all.length - 12} more`)); };
  const linked = h('input', { type: 'checkbox', checked: true });
  let said = false;
  const box = h('dialog', h('form.stack', { method: 'dialog' }, h('h2', chosen.length === 1 ? `Remove “${chosen[0][1]}”?` : `Remove ${chosen.length} of them?`),
    chosen.length > 1 && names(chosen.map(([, title]) => ({ title }))),
    brought.size > 0 && h('div', h('p', `${plural(brought.size, 'file')} that came inside will go too:`), names(brought.values())),
    around.size > 0 && h('div', h('label', linked, ` Also remove ${plural(around.size, 'other')} linked to it: the email it came with, or the rest of the conversation`), names(around.values())),
    h('p.soft', `Facts that nothing else supports go too, and so does the original. It will not be taken back if someone feeds it again. This cannot be undone.${may('owner') ? '' : ' You can remove only what you brought.'}`),
    h('div.row', h('button.go.danger', { value: 'yes', onclick: () => { said = true; } }, 'Remove'), h('button', { value: 'no' }, 'Keep'))));
  document.body.append(box);
  box.showModal();
  await new Promise((done) => { box.addEventListener('close', done, { once: true }); });
  box.remove();
  if (!said) return false;
  let [sources, claims] = [0, 0];
  for (const [id] of chosen) {
    // It may be gone already: linked to one that was chosen too.
    const gone = await api('DELETE', `/sources/${id}${linked.checked ? '' : '?linked=false'}`).catch((e) => { if (e.status === 404) return null; throw e; });
    if (gone) { sources += gone.sources.length; claims += gone.claims.length; }
  }
  toast(`Removed ${plural(sources, 'source')} and ${plural(claims, 'fact')}.`);
  return true;
}

// What may come in

const LIST = 'list'; const NUMBER = 'number';
/** What a rule can look at: its field, how it reads in a sentence, what is typed, and an example. */
const LOOKS = [
  ['from', 'is from', LIST, 'pat@kestrel.com, kestrel.com, or a name'], ['to', 'is to or cc', LIST, 'legal@our-company.com'],
  ['subject', 'has in the subject', LIST, 'invoice, weekly digest'], ['words', 'has anywhere', LIST, 'salary, confidential'],
  ['file', 'is a file called', LIST, '*.ics, *signature*'], ['kind', 'is a', LIST, 'email, meeting, document, chat, note'],
  ['external', 'was written by', [['true', 'someone outside'], ['false', 'one of us']]], ['olderThanDays', 'is older than, in days', NUMBER, '365'], ['largerThanMb', 'is larger than, in MB', NUMBER, '20'],
];

export async function filters({ may, api, show }) {
  const { brain, mine } = await api('GET', '/policies');
  return [top('What may come in', 'Rules decide first, in order, and the first that fits wins. What no rule fits is taken. Then, if you wrote a filter in your own words, a model looks at each email that is left.'),
    may('editor') && h('section', h('h2', 'For what I bring'), h('p.soft', 'These come before the rules of the brain, except its fixed ones. Your own words replace those of the brain.'), editor('mine', mine)),
    h('section', h('h2', 'For everyone'), h('p.soft', may('owner') ? 'These rules come after each person’s own. A fixed one comes first, so nobody can overrule it. Your words to the model hold for whoever wrote none.' : 'Set by the owners of this brain.'), editor('brain', brain, may('owner')))];

  function editor(whose, policy, open = true) {
    const rows = h('ol.plain.rules');
    const add = (f = { do: 'leave_out', from: [] }) => { rows.append(ruleRow(f, whose === 'brain')); };
    for (const f of policy.filters) add(f);
    const text = (name, label, hint, placeholder) => h('label', label, h('span.soft.small', ` ${hint}`), h('textarea', { name, maxlength: 4000, placeholder, value: policy[name] }));
    const form = h('form.stack.sheet', { onsubmit: doing(async () => {
      await api('PUT', `/policies/${whose}`, { filters: [...rows.children].map((li) => li.read()), screen: form.elements.screen.value, extract: form.elements.extract.value });
      toast('Saved. It holds for what is fed from now on.'); show();
    }) }, h('fieldset.stack', { disabled: !open },
      rows, h('button', { type: 'button', onclick: () => add() }, 'Add a rule'),
      text('screen', 'Which emails to keep', '(a model reads this for each email)', 'Keep what is about vendors, contracts and decisions. Leave out newsletters, private matters and anything about pay.'),
      text('extract', 'What to record from them', '(a model reads this when it takes out facts)', 'Record prices, delivery dates, and who agreed to what. Do not record travel plans.'),
      open && h('button.go', 'Save')));
    return form;
  }
}

/** One rule. `read()` gives it back as the server takes it. */
function ruleRow(f, fixable) {
  const action = h('select', { 'aria-label': 'What to do' }, h('option', { value: 'leave_out', selected: f.do === 'leave_out' }, 'Leave out'), h('option', { value: 'take', selected: f.do === 'take' }, 'Take'));
  const conditions = h('div.conditions');
  const fixed = h('input', { type: 'checkbox', checked: f.fixed === true });
  const condition = (field, value) => {
    const row = h('div.row');
    const which = h('select', { 'aria-label': 'What it looks at', onchange: () => draw(undefined) }, LOOKS.map(([k, label]) => h('option', { value: k, selected: k === field }, `if it ${label}`)));
    let input;
    const draw = (v) => {
      const [, label, type, example] = LOOKS.find(([k]) => k === which.value);
      input = Array.isArray(type) ? h('select', { 'aria-label': label }, type.map(([val, text]) => h('option', { value: val, selected: String(v) === val }, text)))
        : h('input', { 'aria-label': label, placeholder: example, value: Array.isArray(v) ? v.join(', ') : v ?? '', required: true, ...(type === NUMBER ? { type: 'number', min: 1 } : {}) });
      row.replaceChildren(which, input, h('button.quiet', { type: 'button', onclick: () => { row.remove(); told(); } }, 'Take away'));
    };
    row.read = () => {
      const type = LOOKS.find(([k]) => k === which.value)[2];
      const v = input.value;
      return [which.value, type === LIST ? v.split(/[,\n]/).map((x) => x.trim()).filter(Boolean) : type === NUMBER ? Number(v) : v === 'true'];
    };
    draw(value);
    conditions.append(row);
  };
  const all = h('p.soft.small', 'Fits everything that no rule above fits.');
  const told = () => { all.hidden = conditions.children.length > 0; };
  for (const [k] of LOOKS) if (f[k] !== undefined) condition(k, f[k]);
  const li = h('li', h('div.apart', h('div.row', action, fixable && h('label.small', fixed, ' Fixed')), h('div.row',
    h('button.quiet', { type: 'button', onclick: () => li.previousElementSibling?.before(li) }, 'Up'), h('button.quiet', { type: 'button', onclick: () => li.nextElementSibling?.after(li) }, 'Down'), h('button.quiet', { type: 'button', onclick: () => li.remove() }, 'Delete'))),
  conditions, all, h('button.quiet', { type: 'button', onclick: () => { condition('words'); told(); } }, 'Add a condition'));
  told();
  li.read = () => {
    const said = [...conditions.children].map((r) => r.read());
    if (new Set(said.map(([k]) => k)).size < said.length) throw new Error('A rule looks at each thing once. Put the words together, with commas between them: any of them will do.');
    return { do: action.value, name: f.name ?? '', ...(fixable ? { fixed: fixed.checked } : {}), ...Object.fromEntries(said) };
  };
  return li;
}
