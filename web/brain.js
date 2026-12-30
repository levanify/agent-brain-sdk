/** The pages of one brain: ask, look around, feed, decide. */
import { filters, look, removing } from './audit.js';
import { api as call, day, doing, h, likely, plural, spaced, toast, top } from './dom.js';
import { chain, draw, kind, ring, spread } from './map.js';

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

  // What the brain makes besides searching. Each says what it gives and what it costs, because it reads everything with a model.

  const MAKES = {
    labels: ['Labels', 'Says for each part of a document whom and what it is about. Gives you the lists of people and things, and lets agents search for one of them.', 'About 2 million model tokens for 1,000 emails.', me.model.labeller],
    facts: ['Facts', 'Writes down each fact with its date and its source, keeps what used to be true, and draws the map.', 'About 7 million model tokens for 1,000 emails, and much slower.', me.model.organiser],
  };
  const flip = (what, on) => doing(async () => { await api('POST', '/switches', { [what]: on }); toast(on ? 'Switched on. What is already here is read in the next minutes.' : 'Switched off. What was made stays.'); show(); });
  const makes = (what) => {
    const [name, gives, costs, model] = MAKES[what];
    const on = me.on[what];
    return h('section.sheet', h('div.apart', h('h2', name, h('span.soft', on ? ' on' : ' off')), may('owner') && (on || model) && h(on ? 'button' : 'button.go', { onclick: flip(what, !on) }, on ? `Switch ${what} off` : `Switch ${what} on`)),
      h('p', gives), h('p.soft.small', model ? `${costs} Made by ${model}.` : `${costs} No model is set on this server, so ${on ? 'nothing new is made' : 'it cannot be switched on'}.`));
  };
  /** Instead of an empty page: why it is empty, and what fills it. */
  const offer = (...what) => (what.some((w) => me.on[w]) ? h('p', me.pending ? `${plural(me.pending, 'source')} still to read. Look again in a few minutes.` : 'Nothing was found yet. Feed the brain some mail or notes first.')
    : [h('p', `This page is empty because ${what.join(' and ')} are switched off. Searching works without. ${may('owner') ? '' : 'An owner can switch this on.'}`), ...what.map(makes)]);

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
      r.passages.length > 0 && h('section', h('h2', 'In the originals'), h('ul.list', r.passages.map((p) => h('li', h('div', sourceLink(p.sourceId, p.title), h('span.soft', `, ${day(p.at)}${p.trust === 'external' ? ', from outside' : ''}`)), h('blockquote', p.text), p.labels.length > 0 && h('div.soft.small', p.labels.slice(0, 12).join(' · ')), p.changed.map((now) => h('p.changed', 'Since then: ', now)), p.disputed.map((now) => h('p.changed', 'A better source says: ', now)))))),
      r.more.length > 0 && h('section', h('h2', 'Also mentioned in'), h('ul.list', r.more.map((p) => h('li', sourceLink(p.sourceId, p.title), h('span.soft', `, ${day(p.at)}${p.trust === 'external' ? ', from outside' : ''}`)))))];
    },

    /** The whole map, one thing (`of`), or the way from one to another (`of` and `to`). The address says which, so Back works. */
    async map(query) {
      const [of, other, sources, crowded] = [query.get('of') ?? '', query.get('to') ?? '', query.get('sources') ?? '', query.get('crowded') === '1'];
      const { entities } = await api('GET', '/entities?limit=1000');
      const here = (id) => go(`map?of=${encodeURIComponent(id)}`);
      const named = (e) => h(`a.of.${kind(e.type)}`, { href: to(`map?of=${e.id}`) }, e.name);
      // Of two with one name, the better known. The page of either says who else is called that.
      const idOf = (name) => entities.find((e) => e.name.toLowerCase() === name.trim().toLowerCase())?.id ?? name.trim();
      const nameOf = (id) => entities.find((e) => e.id === id)?.name ?? id;
      const form = h('form.finder', { role: 'search', onsubmit: (e) => {
        e.preventDefault();
        const [a, b] = [form.elements.of.value, form.elements.to.value].map(idOf);
        go(a || b ? `map?of=${encodeURIComponent(a || b)}${a && b ? `&to=${encodeURIComponent(b)}` : ''}` : 'map');
      } }, h('label', 'Find', h('input', { name: 'of', list: 'things', autocomplete: 'off', value: of && nameOf(of) })), h('label', 'How is it linked to ', h('span.soft', '(optional)'), h('input', { name: 'to', list: 'things', autocomplete: 'off', value: other && nameOf(other) })),
      h('datalist', { id: 'things' }, entities.map((e) => h('option', { value: e.name }))), h('button.go', 'Show'), of && h('a.button', { href: to('map') }, 'Whole map'));
      const page = (about, picture, count, side) => [top('Map', about), form,
        h('div.two.wide', h('div.sheet', h('div.legend', ['person', 'organisation', 'project', 'thing'].map((k) => h(`span.of.${k}`, k === 'thing' ? 'Other' : `${k[0].toUpperCase()}${k.slice(1)}`)), h('span.soft', count)), picture), h('div.beside', side))];

      if (of && other) {
        const { from, to: goal, links } = await api('GET', `/related?from=${encodeURIComponent(of)}&to=${encodeURIComponent(other)}`);
        const which = [from, goal].find((e) => e.length > 1);
        if (which) return [top('Map', 'Several share this name. Which one?'), form, h('ul.list', which.map((e) => h('li', named(e), h('div.soft.small', e.also.join(', ')))))];
        if (!links.length) return [top('Map', 'How two are linked'), form, h('p', from[0]?.id === goal[0]?.id ? 'These are one and the same.' : `Nothing here links ${from[0].name} and ${goal[0].name}.`)];
        // Each claim of the way is about the thing before it and the one after it.
        const about = links.map(({ claim: c }) => [c.subject, c.object, ...c.also].filter(Boolean));
        const steps = [from[0], ...about.map((a, i) => (i + 1 < about.length ? a.find((x) => about[i + 1].some((y) => y.id === x.id) && x.id !== from[0].id) : null) ?? goal[0])];
        const way = { nodes: steps, links: links.map((_l, i) => ({ from: steps[i].id, to: steps[i + 1].id, sources: links[i].claim.evidence.length })) };
        return page('How the two are linked, and why each step is there. The more steps, the more it may be chance.', draw(chain(way), way.links, here, 'all'), plural(links.length, 'step'),
          links.map(({ claim: c }, i) => h('section', h('h2', named(steps[i]), h('span.soft', ' and '), named(steps[i + 1])), h('ul.claims', claim(c)))));
      }
      if (of) {
        const o = await api('GET', `/open/${encodeURIComponent(of)}`);
        if (o.kind === 'several') return [top('Map', 'Several share this name. Which one?'), form, h('ul.list', o.entities.map((e) => h('li', named(e), h('div.soft.small', e.also.join(', ')))))];
        const near = new Map();
        for (const c of o.claims) if (c.status !== 'past') for (const x of [c.subject, c.object, ...c.also]) if (x && x.id !== o.entity.id) {
          const n = near.get(x.id) ?? { x, claims: [], by: new Set() };
          near.set(x.id, n);
          n.claims.push(c);
          for (const e of c.evidence) n.by.add(e.sourceId);
        }
        const best = [...near.values()].sort((a, b) => b.by.size - a.by.size || b.claims.length - a.claims.length).slice(0, 36);
        const one = { nodes: [o.entity, ...best.map((n) => n.x)], links: best.map((n) => ({ from: o.entity.id, to: n.x.id, sources: n.by.size })) };
        return page('What one thing is linked to. A thicker line has more sources.', draw(ring(o.entity, one), one.links, here, 'all'), near.size > best.length ? `The ${best.length} strongest of ${plural(near.size, 'link')}` : plural(near.size, 'link'),
          [h('section', h('h2', o.entity.name), h('p.soft', [spaced(o.entity.type), plural(o.entity.claims, 'claim')].join(', ')), h('p', h('a', { href: to(`thing/${o.entity.id}`) }, 'Open its page'))),
            best.slice(0, 12).map((n) => h('section', h('h2', named(n.x)), h('ul.claims', n.claims.slice(0, 3).map((c) => claim(c))), n.claims.length > 3 && h('p.soft.small', `and ${plural(n.claims.length - 3, 'more claim')}`)))]);
      }
      const g = await api('GET', `/graph?${new URLSearchParams({ ...(sources && { sources }), ...(crowded && { crowded: 'true' }) })}`);
      if (!g.all.links) return [top('Map', 'How people, organisations, projects and things are linked.'), offer('facts')];
      const again = (over) => { const q = new URLSearchParams(Object.entries({ sources: String(g.sources), crowded: crowded ? '1' : '', ...over }).filter(([, v]) => v)); go(`map?${q}`); };
      const nameOn = new Map(g.nodes.map((n) => [n.id, n]));
      form.append(h('label', 'Show links with', h('select', { onchange: (e) => again({ sources: e.target.value }) }, [...new Set([1, 2, 3, 5, g.sources])].sort((a, b) => a - b).map((n) => h('option', { value: n, selected: n === g.sources }, `${plural(n, 'source')} or more`)))),
        ...(g.crowded.length ? [h('label.check', h('input', { type: 'checkbox', checked: crowded, onchange: (e) => again({ crowded: e.target.checked ? '1' : '' }) }), ` Also ${g.crowded.map((c) => c.name).join(', ')}, linked to almost everything`)] : []));
      return page('The people, organisations, projects and things that several sources link. Open one to see its links and why.', g.nodes.length ? draw(spread(g), g.links, here) : h('p', 'No link has that many sources.'), `${g.nodes.length.toLocaleString('en-GB')} of ${plural(g.all.nodes, 'thing')}, ${g.links.length.toLocaleString('en-GB')} of ${plural(g.all.links, 'link')}`,
        [h('section', h('h2', 'The strongest links'), h('ul.list', g.links.slice(0, 14).map((l) => h('li', named(nameOn.get(l.from)), h('span.soft', ' and '), named(nameOn.get(l.to)), h('div.soft.small', plural(l.sources, 'source'))))))]);
    },

    async things(query) {
      const type = query.get('type') ?? '';
      const { entities } = await api('GET', `/entities?limit=1000${type ? `&type=${encodeURIComponent(type)}` : ''}`);
      if (!entities.length && !type) return [top('People and things', 'Everything the brain keeps a page on.'), offer('labels', 'facts')];
      return [top('People and things', 'Everything the brain keeps a page on.', h('label', h('select', { 'aria-label': 'Show', onchange: (e) => go(`things${e.target.value ? `?type=${encodeURIComponent(e.target.value)}` : ''}`) },
        h('option', { value: '' }, 'All kinds'), me.types.map((t) => h('option', { value: t.type, selected: t.type === type }, `${spaced(t.type)} (${t.n})`))))),
      h('ul.list.sheet', entities.map((e) => h('li.apart', h('div', thing(e), h('div.soft.small', [spaced(e.type), ...e.also.slice(0, 4)].join(', '))), h('span.soft.small', [e.sources && plural(e.sources, 'document'), (e.claims || !e.sources) && plural(e.claims, 'claim')].filter(Boolean).join(', ')))))];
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
      const named = o.named.length > 0 && [h('h2', `In ${plural(e.sources, 'document')}`), h('ul.list', o.named.toReversed().map((s) => h('li', sourceLink(s.id, s.title), h('span.soft', `, ${day(s.at)}`))))];
      return [top(e.name, [spaced(e.type), ...e.also].join(', ')), h('div.two', h('div',
        live.length ? h('ul.claims', live.map((c) => claim(c, { was: was(c) }))) : named || h('p', 'Nothing is known about this now.'),
        rest.length > 0 && h('section', h('h2', 'No longer true'), h('ul.claims', rest.map((c) => claim(c))))),
      h('div', live.length > 0 && named,
        o.together.length > 0 && [h('h2', 'Often named with it'), h('ul.list', o.together.map((x) => h('li', thing(x), h('span.soft.small', ` ${plural(x.sources, 'document')}`))))],
        others.length > 0 && [h('h2', 'Linked to'), h('ul.list', others.map((x) => h('li', thing(x))))],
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
          h('div', others('Files inside', inside), others('Came with', cameWith), others('In the same conversation', conversation), h('h2', 'What the brain took from it'), claims.length ? h('ul.claims', claims.map((c) => claim(c, { subject: true }))) : h('p.soft', !me.on.facts ? 'Nothing. Facts are switched off.' : s.organised ? 'Nothing lasting.' : 'Not read for facts yet.')))];
    },

    async feeding() {
      // What the buttons here change is drawn again by itself: beside it somebody may be writing.
      const [rulesNow, gapsNow] = [h('ul.list'), h('div')];
      const fill = async () => {
        const [{ rules }, { gaps }] = await Promise.all([api('GET', '/rules'), api('GET', '/gaps')]);
        rulesNow.replaceChildren(...rules.map((r) => h('li', h('div.apart', h('strong', r.name), (r.owner === me.me.id || may('owner')) && h('button.quiet', { onclick: doing(async () => { await api('DELETE', `/rules/${r.id}`); toast('Rule removed.'); await fill(); }) }, 'Remove')), h('p', r.instructions), h('div.soft.small', `${r.ownerName ? `${r.ownerName}, ` : ''}${r.schedule}, last finished ${r.lastRunAt ? day(r.lastRunAt) : 'never'}`))));
        gapsNow.replaceChildren(gaps.length ? h('ul.list', gaps.map((g) => h('li.apart', h('span', g.question, g.times > 1 && h('span.soft', `, ${g.times} times`)), may('editor') && h('button.quiet', { onclick: doing(async () => { await api('DELETE', `/gaps/${g.id}`); await fill(); }) }, 'Dismiss')))) : h('p.soft', 'No open questions.'));
      };
      await fill();
      const done = h('ul.list');
      const outside = h('input', { type: 'checkbox' });
      const send = async (files) => {
        for (const f of files) {
          const line = h('li', `${f.name}: sending`);
          done.append(line);
          try { const r = await api('POST', `/files?name=${encodeURIComponent(f.name)}${outside.checked ? '&external=true' : ''}`, f); line.replaceChildren(...became(r)); } catch (e) { line.replaceChildren(`${f.name}: ${e.message}`); }
        }
      };
      const take = (files) => { send(files).catch((e) => toast(e.message, true)); };
      const became = (r) => [r.id ? sourceLink(r.id, r.title) : r.title, `: ${r.status === 'left_out' ? `left out. ${r.reason}` : spaced(r.status)}${r.unread ? `, not read: ${r.unread}` : ''}`, r.inside?.length > 0 && h('ul.list.small', r.inside.map((x) => h('li', became(x))))].filter(Boolean);
      const drop = h('label.drop', { ondragover: (e) => { e.preventDefault(); drop.classList.add('over'); }, ondragleave: () => drop.classList.remove('over'), ondrop: (e) => { e.preventDefault(); drop.classList.remove('over'); take(e.dataTransfer.files); } },
        h('input', { type: 'file', multiple: true, onchange: (e) => { take([...e.target.files]); e.target.value = ''; } }), h('strong', 'Drop files here, or choose them'), h('div.soft.small', 'Any file: emails with what is attached to them, PDF, scans, pictures, Word, Excel, PowerPoint, archives'));
      const note = h('form.stack', { onsubmit: doing(async () => { const v = Object.fromEntries(new FormData(note)); await api('POST', '/feed', { key: `note:${crypto.randomUUID?.() ?? Date.now()}`, kind: 'note', title: v.title, text: v.text, author: me.me.name }); toast('Added.'); note.reset(); }) },
        h('label', 'Title', h('input', { name: 'title', required: true, maxlength: 300, placeholder: 'Coffee with Priya' })), h('label', 'What happened', h('textarea', { name: 'text', required: true })), h('button.go', 'Add the note'));
      const rule = h('form.stack', { onsubmit: doing(async () => { await api('POST', '/rules', Object.fromEntries(new FormData(rule))); toast('Rule added.'); rule.reset(); await fill(); }) },
        h('label', 'Name', h('input', { name: 'name', required: true, maxlength: 100, placeholder: 'Vendor mail' })),
        h('label', 'What your agent should bring, and leave out', h('textarea', { name: 'instructions', required: true, maxlength: 4000, placeholder: 'Emails and meeting notes about robotics vendors we are talking to. Leave out invoices and anything about individuals’ performance.' })),
        h('label', 'When', h('input', { name: 'schedule', value: 'every weekday morning', maxlength: 100 })), h('button.go', 'Add the rule'));
      const read = h('button', { onclick: doing(async () => { toast('Reading. This can take a few minutes.'); const r = await api('POST', '/tend'); toast([r.labelled && `Labelled ${plural(r.labelled.sources, 'source')}.`, r.organised && `Took ${plural(r.organised.claims, 'fact')} from ${plural(r.organised.sources, 'source')}.`].filter(Boolean).join(' ') || 'Nothing was done: it is already being done, or no model is set.');
        const { pending } = await api('GET', '/overview');
        read.textContent = `Read ${pending} now`; read.hidden = !pending; }) }, `Read ${me.pending} now`);
      return [top('Feeding', 'The brain learns only what people bring to it, and everyone it is shared with can read what you bring.', me.pending > 0 && (me.model.organiser || me.model.labeller) && may('editor') && read),
        may('editor') && h('div.two', h('section', drop, h('label.small', outside, ' Written by someone outside the team'), done), h('section', h('h2', 'Write a note'), note)),
        h('div.two', h('section', h('h2', 'Rules'), h('p.soft', 'Your own agent follows your rules with your own mailbox and files. Ask it to “feed the brain”, or schedule that.'),
          rulesNow,
          may('editor') && h('details', h('summary', 'Add a rule'), rule)),
        h('section', h('h2', 'It could not answer'), gapsNow))];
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
        h('select', { name: 'of', 'aria-label': 'Kind' }, h('option', { value: 'entity' }, 'A kind of thing'), h('option', { value: 'relation' }, 'A kind of link'), h('option', { value: 'topic' }, 'A topic')), h('input', { name: 'name', required: true, placeholder: 'name, like vessel', 'aria-label': 'Name' }), h('input', { name: 'about', required: true, placeholder: 'What it means, or “one of: draft, signed, ended”', 'aria-label': 'Meaning' }), h('button.go', 'Add'));
      const remove = h('form.row', { onsubmit: doing(async () => {
        if (remove.elements.name.value.trim() !== me.brain.name) throw new Error('That is not its name.');
        await api('DELETE', ''); toast('Deleted.'); location.hash = '#/';
      }) }, h('input', { name: 'name', required: true, autocomplete: 'off', placeholder: `Type “${me.brain.name}” to delete it`, 'aria-label': 'Type its name to delete it' }), h('button.bad', 'Delete it'));
      const list = (of) => h('ul.list', terms.filter((t) => t.of === of && t.status === 'active').map((t) => h('li', h('div.apart', h('strong', spaced(t.name)), h('span.soft.small', plural(t.uses, 'use'))), h('div.soft.small', t.about))));
      return [top('Settings'), may('owner') && about,
        h('section', h('h2', 'What it makes of what you feed'), h('p.soft', 'Everything can be searched at once, and that needs no model. These two read it all with a model and add to it.')), makes('labels'), makes('facts'),
        h('section', h('h2', 'Kinds of thing and link'), h('p.soft', 'The brain sorts what it learns into these. When it keeps needing a new one, it asks under Review.', may('owner') && !me.on.labels && !me.on.facts && ' Adding your own kind of thing or topic switches labels on, unless you switched them off.'), may('owner') && add,
          may('owner') && me.on.labels && me.model.labeller && h('p.soft.small', 'New kinds and topics go on what is fed from now on. ', h('button.quiet', { onclick: doing(async () => { const { sources } = await api('POST', '/relabel'); toast(`${plural(sources, 'source')} will be labelled again.`); show(); }) }, 'Put them on everything'))),
        h('div.two', h('section', h('h2', 'Things'), list('entity')), h('div', h('section', h('h2', 'Topics'), list('topic')), h('section', h('h2', 'Links'), list('relation')))),
        h('p.soft.small', `${me.model.embedder ? `Search by meaning with ${me.model.embedder}` : 'Search by words'}. ${plural(me.model.tokens, 'model token')} used this month.`),
        me.model.lastError && h('p.mark', `The last reading in the background failed: ${me.model.lastError}`),
        may('owner') && h('section', h('h2', 'Delete this brain'), h('p.soft', 'Every source and everything learned from them goes, for everyone, for good.'), remove)];
    },
  };

  async function home() {
    const none = !me.sources;
    return [
      none ? h('p', 'This brain is empty. ', h('a', { href: to('feeding') }, 'Feed it'), ' some mail, meeting notes or documents to begin.')
        : h('p.soft', `${me.brain.purpose ? `${me.brain.purpose.replace(/([^.!?])$/, '$1.')} ` : ''}It has read ${plural(me.sources, 'source')}${me.claims || me.entities || me.on.facts || me.on.labels ? `, ${me.claims || me.on.facts ? `and believes ${plural(me.claims, 'thing')} about` : 'and knows'} ${plural(me.entities, 'person, organisation, project or topic', 'people, organisations, projects and topics')}` : ', and you can search all of it'}.${me.pending && (me.on.facts || me.on.labels) ? ` ${plural(me.pending, 'source')} still to ${me.on.facts ? 'read for facts' : 'label'}.` : ''}`),
      !none && h('div.two', h('section', h('h2', 'Latest sources'), h('ul.list', me.latest.map((s) => h('li.apart', sourceLink(s.id, s.title), h('span.soft.small', `${spaced(s.kind)}, ${day(s.at)}`))))),
        me.top.length > 0 && h('section', h('h2', 'Most connected'), h('ul.list', me.top.map((e) => h('li', thing(e)))))),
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
