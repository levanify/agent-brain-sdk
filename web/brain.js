/** The pages of one brain: ask, look around, feed, decide. */
import { filters, look, removing } from './audit.js';
import { api as call, day, doing, h, likely, plural, spaced, toast, top } from './dom.js';
import { kind, map } from './map.js';

/**
 * One function per page. All of them, and every button on them, belong to the brain in `me` (its overview: who is asking,
 * what waits), so that a slow upload never lands in the brain that was opened meanwhile.
 */
export function pagesOf(me, show) {
  const ROLES = ['viewer', 'editor', 'owner'];
  const may = (role) => ROLES.indexOf(me.me.role) >= ROLES.indexOf(role);
  const api = (method, path, body) => call(method, `/brains/${me.brain.id}${path}`, body);
  const to = (page) => `#/${me.brain.id}/${page}`;
  const go = (page) => { if (location.hash === to(page)) show(); else location.hash = to(page); };
  const thing = (e) => h(`a.of.${kind(e.type)}`, { href: to(`thing/${e.id}`) }, e.name);
  const sourceLink = (id, title) => h('a', { href: to(`source/${id}`) }, title);

  // Claims

  function claim(c, { was = [], subject = false } = {}) {
    const quotes = h('div', { hidden: true }, c.evidence.map((e) => h('blockquote', `“${e.quote}”`, h('footer', sourceLink(e.sourceId, e.title), `, ${day(e.at)}${e.trust === 'external' ? ', from outside' : ''}`))));
    const form = h('form.stack', { hidden: true, onsubmit: doing(async () => {
      await api('POST', `/claims/${c.id}/correct`, { text: form.elements.text.value, why: form.elements.why.value });
      toast('Corrected.'); show();
    }) }, h('label', 'What is true', h('input', { name: 'text', required: true, maxlength: 400, value: c.text })), h('label', 'How you know ', h('span.soft', '(optional)'), h('input', { name: 'why', maxlength: 500 })),
    h('div.row', h('button.go', 'Correct'), h('button', { type: 'button', onclick: doing(async () => { await api('POST', `/claims/${c.id}/correct`, { wrong: true }); toast('Struck out.'); show(); }) }, 'Strike it out')));
    const toggle = (el) => (e) => { el.hidden = !el.hidden; e.currentTarget.setAttribute('aria-expanded', String(!el.hidden)); };
    const dates = [c.date ? `said ${day(c.date)}` : 'date unknown', c.from && day(c.from) !== day(c.date) && `true from ${day(c.from)}`, c.until && `until ${day(c.until)}`].filter(Boolean).join(', ');
    return h(`li.claim.${c.status}`, h('p.text', c.text), was.map((w) => h('p.was', w.text)), h('div.meta',
      dates && h('span', dates.replace(/^./, (x) => x.toUpperCase())),
      c.status === 'disputed' && h('span.mark', 'Not settled'), c.trust === 'external' && h('span.mark', 'Said by an outsider'), c.trust === 'confirmed' && h('span.mark.good', 'Confirmed'),
      subject && [c.subject, c.object, ...c.also].filter(Boolean).map(thing),
      h('button.quiet', { 'aria-expanded': 'false', onclick: toggle(quotes) }, c.evidence.length === 1 ? 'Show the source' : `Show ${c.evidence.length} sources`),
      c.status !== 'past' && may('editor') && h('button.quiet', { 'aria-expanded': 'false', onclick: toggle(form) }, 'Correct')), quotes, form);
  }

  const kit = { me, may, api, go, show, sourceLink, claim };

  // Pages

  const pages = {
    async ''(query) {
      const q = query.get('q') ?? '';
      const history = query.get('history') === '1';
      const form = h('form', { role: 'search', onsubmit: (e) => { e.preventDefault(); const v = form.elements.q.value.trim(); go(v ? `?q=${encodeURIComponent(v)}${form.elements.history?.checked ? '&history=1' : ''}` : ''); } },
        h('div.ask', h('input', { name: 'q', value: q, placeholder: 'Who, what, when, or why', 'aria-label': 'Ask the brain', autocomplete: 'off', autofocus: true }), h('button.go', 'Ask')),
        q && h('label.small', { style: null }, h('input', { type: 'checkbox', name: 'history', checked: history, onchange: () => form.requestSubmit() }), ' Include what used to be true'));
      if (!q) return [form, ...(await home())];
      const r = await api('POST', '/search', { query: q, history, limit: 15 });
      if (!r.claims.length && !r.passages.length) return [form, h('p', 'The brain has nothing on this. The question is kept under Feeding, so someone can bring what is missing.')];
      return [form, r.weak && h('p.soft', 'Only loose matches. The brain may not know this.'), h('div.two',
        h('div', r.claims.length > 0 && [h('h2', 'What the brain knows'), h('ul.claims', r.claims.map((c) => claim(c, { subject: true })))]),
        r.entities.length > 0 && h('div', h('h2', 'About'), h('ul.list', r.entities.map((e) => h('li', thing(e), h('div.soft.small', e.also.slice(0, 3).join(', '))))))),
      r.passages.length > 0 && h('section', h('h2', 'In the originals'), h('ul.list', r.passages.map((p) => h('li', h('div', sourceLink(p.sourceId, p.title), h('span.soft', `, ${day(p.at)}${p.trust === 'external' ? ', from outside' : ''}`)), h('blockquote', p.text), p.changed.map((now) => h('p.changed', 'Since then: ', now)), p.disputed.map((now) => h('p.changed', 'A better source says: ', now)))))),
      r.more.length > 0 && h('section', h('h2', 'Also mentioned in'), h('ul.list', r.more.map((p) => h('li', sourceLink(p.sourceId, p.title), h('span.soft', `, ${day(p.at)}${p.trust === 'external' ? ', from outside' : ''}`)))))];
    },

    async map() {
      const g = await api('GET', '/graph');
      return [top('Map', 'The best-connected people, organisations, projects and things. Point at one to see its links, open it to read about it.'),
        g.nodes.length ? h('div.scroll', map(g, (id) => go(`thing/${id}`))) : h('p', 'Nothing is linked yet. Feed the brain some mail or notes first.')];
    },

    async things(query) {
      const type = query.get('type') ?? '';
      const { entities } = await api('GET', `/entities?limit=1000${type ? `&type=${encodeURIComponent(type)}` : ''}`);
      return [top('People and things', 'Everything the brain keeps a page on.', h('label', h('select', { 'aria-label': 'Show', onchange: (e) => go(`things${e.target.value ? `?type=${encodeURIComponent(e.target.value)}` : ''}`) },
        h('option', { value: '' }, 'All kinds'), me.types.map((t) => h('option', { value: t.type, selected: t.type === type }, `${spaced(t.type)} (${t.n})`))))),
      h('ul.list.sheet', entities.map((e) => h('li.apart', h('div', thing(e), h('div.soft.small', [spaced(e.type), ...e.also.slice(0, 4)].join(', '))), h('span.soft.small', plural(e.claims, 'claim')))))];
    },

    async thing(_q, id) {
      const o = await api('GET', `/open/${encodeURIComponent(id)}`);
      if (o.kind === 'several') return [top('Which one?', 'Several share this name.'), h('ul.list', o.entities.map((e) => h('li', thing(e), h('div.soft.small', e.also.join(', ')))))];
      const [{ entity: e, claims }, { merged }] = [o, await api('GET', `/entities/${id}/merged`)];
      const live = claims.filter((c) => c.status !== 'past');
      const was = (c, seen = new Set()) => claims.filter((p) => p.replacedBy === c.id && !seen.has(p.id)).flatMap((p) => { seen.add(p.id); return [p, ...was(p, seen)]; });
      const shown = new Set(live.flatMap((c) => was(c).map((p) => p.id)));
      const rest = claims.filter((c) => c.status === 'past' && !shown.has(c.id));
      const others = [...new Map(live.flatMap((c) => [c.subject, c.object, ...c.also]).filter((x) => x && x.id !== e.id).map((x) => [x.id, x])).values()];
      return [top(e.name, [spaced(e.type), ...e.also].join(', ')), h('div.two', h('div',
        live.length ? h('ul.claims', live.map((c) => claim(c, { was: was(c) }))) : h('p', 'Nothing is known about this now.'),
        rest.length > 0 && h('section', h('h2', 'No longer true'), h('ul.claims', rest.map((c) => claim(c))))),
      h('div', others.length > 0 && [h('h2', 'Linked to'), h('ul.list', others.map((x) => h('li', thing(x))))],
        merged.length > 0 && [h('h2', 'Includes'), h('ul.list', merged.map((m) => h('li.apart', m.name, may('owner') && h('button.quiet', { onclick: doing(async () => { await api('POST', `/entities/${m.id}/separate`); toast('Separated.'); show(); }) }, 'Separate'))))]))];
    },

    sources: (query) => look(kit, query),
    filters: () => filters(kit),

    async source(_q, id) {
      const { source: s, text, claims, changed, disputed, inside, cameWith, conversation } = await api('GET', `/open/${encodeURIComponent(id)}`);
      const erase = h('button.bad', { onclick: doing(async () => { if (await removing(kit, [[id, s.title]])) go('sources'); }) }, 'Remove');
      const others = (title, list) => list?.length > 0 && h('section', h('h2', title), h('ul.list', list.map((x) => h('li', sourceLink(x.id, x.title), h('span.soft', `, ${day(x.at)}`), x.unread && h('div.small.mark', `Not read: ${x.unread}`)))));
      return [top(s.title, [s.author, spaced(s.kind), day(s.at) + likely(s.datedBy), s.trust === 'external' && 'from outside', s.fedByName && `brought by ${s.fedByName}`].filter(Boolean).join(', '), s.file && h('a.button', { href: `/v1/brains/${me.brain.id}/sources/${id}/file` }, `Original (${size(s.file.size)})`), may('editor') && erase),
        s.unread && h('p.changed', `Its text could not be read: ${s.unread}. The original is kept.`),
        s.replacedBy && h('p.changed', 'There is a newer version: ', sourceLink(s.replacedBy, 'open it'), '.'),
        changed.length > 0 && h('div', changed.map((c) => h('p.changed', `“${c.quote}” Since then: ${c.now}`))),
        disputed.length > 0 && h('div', disputed.map((c) => h('p.changed', `“${c.quote}” A better source says: ${c.now}`))),
        h('div.two', h('div.sheet.original', marked(text, claims.flatMap((c) => c.evidence.filter((e) => e.sourceId === id).map((e) => e.quote)))),
          h('div', others('Files inside', inside), others('Came with', cameWith), others('In the same conversation', conversation), h('h2', 'What the brain took from it'), claims.length ? h('ul.claims', claims.map((c) => claim(c, { subject: true }))) : h('p.soft', s.organised ? 'Nothing lasting.' : 'Not organised yet.')))];
    },

    async feeding() {
      const [{ rules }, { gaps }] = await Promise.all([api('GET', '/rules'), api('GET', '/gaps')]);
      const done = h('ul.list');
      const outside = h('input', { type: 'checkbox' });
      const take = async (files) => {
        for (const f of files) {
          const line = h('li', `${f.name}: sending`);
          done.append(line);
          try { const r = await api('POST', `/files?name=${encodeURIComponent(f.name)}${outside.checked ? '&external=true' : ''}`, f); line.replaceChildren(...became(r)); } catch (e) { line.replaceChildren(`${f.name}: ${e.message}`); }
        }
      };
      const became = (r) => [r.id ? sourceLink(r.id, r.title) : r.title, `: ${r.status === 'left_out' ? `left out. ${r.reason}` : spaced(r.status)}${r.unread ? `, not read: ${r.unread}` : ''}`, r.inside?.length > 0 && h('ul.list.small', r.inside.map((x) => h('li', became(x))))].filter(Boolean);
      const drop = h('label.drop', { ondragover: (e) => { e.preventDefault(); drop.classList.add('over'); }, ondragleave: () => drop.classList.remove('over'), ondrop: (e) => { e.preventDefault(); drop.classList.remove('over'); take(e.dataTransfer.files); } },
        h('input', { type: 'file', multiple: true, onchange: (e) => { take([...e.target.files]); e.target.value = ''; } }), h('strong', 'Drop files here, or choose them'), h('div.soft.small', 'Any file: emails with what is attached to them, PDF, scans, pictures, Word, Excel, PowerPoint, archives'));
      const note = h('form.stack', { onsubmit: doing(async () => { const v = Object.fromEntries(new FormData(note)); await api('POST', '/feed', { key: `note:${crypto.randomUUID?.() ?? Date.now()}`, kind: 'note', title: v.title, text: v.text, author: me.me.name }); toast('Added.'); note.reset(); }) },
        h('label', 'Title', h('input', { name: 'title', required: true, maxlength: 300, placeholder: 'Coffee with Priya' })), h('label', 'What happened', h('textarea', { name: 'text', required: true })), h('button.go', 'Add the note'));
      const rule = h('form.stack', { onsubmit: doing(async () => { await api('POST', '/rules', Object.fromEntries(new FormData(rule))); toast('Rule added.'); show(); }) },
        h('label', 'Name', h('input', { name: 'name', required: true, maxlength: 100, placeholder: 'Vendor mail' })),
        h('label', 'What your agent should bring, and leave out', h('textarea', { name: 'instructions', required: true, maxlength: 4000, placeholder: 'Emails and meeting notes about robotics vendors we are talking to. Leave out invoices and anything about individuals’ performance.' })),
        h('label', 'When', h('input', { name: 'schedule', value: 'every weekday morning', maxlength: 100 })), h('button.go', 'Add the rule'));
      return [top('Feeding', 'The brain learns only what people bring to it, and everyone it is shared with can read what you bring.', me.pending > 0 && may('editor') && h('button', { onclick: doing(async () => { toast('Organising. This can take a few minutes.'); const r = await api('POST', '/tend'); toast(r.organised ? `Organised ${plural(r.organised.sources, 'source')} into ${plural(r.organised.claims, 'claim')}.` : 'Nothing was organised: no model is set, or it is already being done.'); show(); }) }, `Organise ${me.pending} now`)),
        may('editor') && h('div.two', h('section', drop, h('label.small', outside, ' Written by someone outside the team'), done), h('section', h('h2', 'Write a note'), note)),
        h('div.two', h('section', h('h2', 'Rules'), h('p.soft', 'Your own agent follows your rules with your own mailbox and files. Ask it to “feed the brain”, or schedule that.'),
          h('ul.list', rules.map((r) => h('li', h('div.apart', h('strong', r.name), (r.owner === me.me.id || may('owner')) && h('button.quiet', { onclick: doing(async () => { await api('DELETE', `/rules/${r.id}`); toast('Rule removed.'); show(); }) }, 'Remove')), h('p', r.instructions), h('div.soft.small', `${r.ownerName ? `${r.ownerName}, ` : ''}${r.schedule}, last finished ${r.lastRunAt ? day(r.lastRunAt) : 'never'}`)))),
          may('editor') && h('details', h('summary', 'Add a rule'), rule)),
        h('section', h('h2', 'It could not answer'), gaps.length ? h('ul.list', gaps.map((g) => h('li.apart', h('span', g.question, g.times > 1 && h('span.soft', `, ${g.times} times`)), may('editor') && h('button.quiet', { onclick: doing(async () => { await api('DELETE', `/gaps/${g.id}`); show(); }) }, 'Dismiss')))) : h('p.soft', 'No open questions.')))];
    },

    async review() {
      const { items } = await api('GET', '/review');
      const words = { merge: ['They are the same', 'They are different'], conflict: ['Believe the new one', 'Keep the old one'], term: ['Add it', 'Do not add it'], skill: ['Teach it', 'Do not teach it'] };
      const decide = (i, approve) => doing(async () => { await api('POST', '/review', { id: i.id, approve }); toast('Decided.'); show(); });
      return [top('Review', 'What the brain will not decide by itself. Agents cannot approve anything, only owners can.'),
        items.length ? items.map((i) => h('section.sheet', h('h2', i.title), i.kind === 'skill' ? h('div.skill', { tabindex: 0 }, i.detail) : h('p', i.detail), may('owner') && h('div.row', h('button.go', { onclick: decide(i, true) }, words[i.kind][0]), h('button', { onclick: decide(i, false) }, words[i.kind][1])))) : h('p', 'Nothing is waiting.')];
    },

    async skill(_q, id) {
      const { skill: s } = await api('GET', `/open/${encodeURIComponent(id)}`);
      return [top(s.name, s.description), h('div.sheet', h('div.skill', { tabindex: 0 }, s.body))];
    },

    async settings() {
      const { terms } = await api('GET', '/terms');
      const about = h('form.stack.sheet', { onsubmit: doing(async () => { const v = Object.fromEntries(new FormData(about)); await api('PATCH', '', { name: v.name, purpose: v.purpose, domains: v.domains.split(/[\s,]+/).filter(Boolean) }); toast('Saved.'); show(); }) },
        h('label', 'Name', h('input', { name: 'name', value: me.brain.name, required: true, maxlength: 100 })), h('label', 'What it is for', h('textarea', { name: 'purpose', maxlength: 2000 }, me.brain.purpose)),
        h('label', 'Your email domains ', h('span.soft', '(mail from anywhere else counts as outside)'), h('input', { name: 'domains', value: me.brain.domains.join(', '), placeholder: 'your-company.com' })), h('button.go', 'Save'));
      const add = h('form.row', { onsubmit: doing(async () => { await api('POST', '/terms', Object.fromEntries(new FormData(add))); toast('Added.'); show(); }) },
        h('select', { name: 'of', 'aria-label': 'Kind' }, h('option', { value: 'entity' }, 'A kind of thing'), h('option', { value: 'relation' }, 'A kind of link')), h('input', { name: 'name', required: true, placeholder: 'name, like vessel', 'aria-label': 'Name' }), h('input', { name: 'about', required: true, placeholder: 'What it means', 'aria-label': 'Meaning' }), h('button.go', 'Add'));
      const remove = h('form.row', { onsubmit: doing(async () => {
        if (remove.elements.name.value.trim() !== me.brain.name) throw new Error('That is not its name.');
        await api('DELETE', ''); toast('Deleted.'); location.hash = '#/';
      }) }, h('input', { name: 'name', required: true, autocomplete: 'off', placeholder: `Type “${me.brain.name}” to delete it`, 'aria-label': 'Type its name to delete it' }), h('button.bad', 'Delete it'));
      const list = (of) => h('ul.list', terms.filter((t) => t.of === of && t.status === 'active').map((t) => h('li', h('div.apart', h('strong', spaced(t.name)), h('span.soft.small', plural(t.uses, 'use'))), h('div.soft.small', t.about))));
      return [top('Settings'), may('owner') && about,
        h('section', h('h2', 'Kinds of thing and link'), h('p.soft', 'The brain sorts what it learns into these. When it keeps needing a new one, it asks under Review.'), may('owner') && add), h('div.two', h('section', h('h2', 'Things'), list('entity')), h('section', h('h2', 'Links'), list('relation'))),
        h('p.soft.small', `${me.model.organiser ? `Organised by ${me.model.organiser}` : 'No model is set, so sources are searchable but not organised'}. ${me.model.embedder ? `Search by meaning with ${me.model.embedder}` : 'Search by words'}. ${plural(me.model.tokens, 'model token')} used this month.`),
        me.model.lastError && h('p.mark', `The last organising run failed: ${me.model.lastError}`),
        may('owner') && h('section', h('h2', 'Delete this brain'), h('p.soft', 'Every source and everything learned from them goes, for everyone, for good.'), remove)];
    },
  };

  async function home() {
    const none = !me.sources;
    return [
      none ? h('p', 'This brain is empty. ', h('a', { href: to('feeding') }, 'Feed it'), ' some mail, meeting notes or documents to begin.')
        : h('p.soft', `${me.brain.purpose ? `${me.brain.purpose} ` : ''}It has read ${plural(me.sources, 'source')} and believes ${plural(me.claims, 'thing')} about ${plural(me.entities, 'person, organisation, project or topic', 'people, organisations, projects and topics')}.${me.pending ? ` ${plural(me.pending, 'source')} still to organise.` : ''}`),
      !none && h('div.two', h('section', h('h2', 'Latest sources'), h('ul.list', me.latest.map((s) => h('li.apart', sourceLink(s.id, s.title), h('span.soft.small', `${spaced(s.kind)}, ${day(s.at)}`))))),
        h('section', h('h2', 'Most connected'), h('ul.list', me.top.map((e) => h('li', thing(e)))))),
      me.skills.length > 0 && h('section', h('h2', 'Skills it has learned'), h('ul.list', me.skills.map((s) => h('li', h('a', { href: to(`skill/${s.id}`) }, s.name), h('div.soft.small', s.description))))),
    ];
  }

  return pages;
}

const size = (n) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} kB` : `${(n / 1e6).toFixed(1)} MB`);

/** The original with the words that claims rest on marked. */
function marked(text, quotes) {
  const spots = quotes.flatMap((q) => {
    const m = new RegExp(q.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'), 'i').exec(text);
    return m ? [[m.index, m.index + m[0].length]] : [];
  }).sort((a, b) => a[0] - b[0]);
  const out = [];
  let at = 0;
  for (const [from, to] of spots) { if (to <= at) continue; const start = Math.max(from, at); out.push(text.slice(at, start), h('mark', text.slice(start, to))); at = to; }
  return [...out, text.slice(at)];
}
