/** The dashboard: your brains, and what is around the pages of each. The address after # says which brain and page. */
import { pagesOf } from './brain.js';
import { api, doing, h, Problem, top } from './dom.js';

const app = document.getElementById('app');
const CAN = { viewer: 'You can ask', editor: 'You can ask, feed and correct', owner: 'You own it' };
const home = (id) => `#/${id}/`;
/** Whose brain it is. Said of each, so that nobody feeds one that more people read than they think. */
const belongs = (brain, us) => (us.alone ? null : brain.organization === null ? 'Only yours' : us.organizations.find((o) => o.id === brain.organization)?.name ?? 'Shared from another organisation');

// Pages about no brain in particular

async function yourBrains(us) {
  const { brains } = await api('GET', '/brains');
  const form = h('form.stack', { onsubmit: doing(async () => { const { brain } = await api('POST', '/brains', Object.fromEntries(new FormData(form))); location.hash = home(brain.id); }) },
    h('label', 'Name', h('input', { name: 'name', required: true, maxlength: 100, placeholder: 'Emerging tech' })),
    h('label', 'What it is for ', h('span.soft', '(optional)'), h('textarea', { name: 'purpose', maxlength: 2000, placeholder: 'What we know about robotics vendors, and what we decided.' })),
    us.organizations.length > 1 && h('label', 'Organisation', h('select', { name: 'organization' }, us.organizations.map((o) => h('option', { value: o.id }, o.name)))),
    h('p.soft.small', us.alone ? 'It stays on this server, for you and your agents.' : us.organizations.length ? 'Only you can open it until you share it.' : 'You are in no organisation, so it will be yours alone and cannot be shared.'), h('button.go', 'Create the brain'));
  return [top('Your brains', 'Each keeps what one group of people chose to put in it. For a different audience, make a different brain.'),
    h('div.two', brains.length ? h('ul.list.sheet', brains.map((b) => h('li', h('a.brain', { href: home(b.id) }, b.name), b.purpose && h('p', b.purpose), h('div.soft.small', [belongs(b, us), CAN[b.role]].filter(Boolean).join('. ')))))
      : h('p', 'There is none yet. Create the first one, or ask a colleague to share theirs with you.'), h('section', h('h2', 'New brain'), form))];
}

async function agents() {
  const [{ address, key, page }, { brains }] = await Promise.all([api('GET', '/connecting'), api('GET', '/brains')]);
  const shell = key ? ' --header "Authorization: Bearer $AGENT_BRAIN_KEY"' : '';
  return [top('Agents', 'An agent you connect can open the brains you can, and only while you can. It asks, feeds and corrects. It never shares, decides, erases or deletes.', page && h('a.button', { href: page }, 'See and remove your agents')),
    key ? h('section', h('h2', 'Your agent key'), h('p.soft', 'Whoever has it can read and feed all your brains. Put it in your shell profile.'), h('pre', `export AGENT_BRAIN_KEY=${key}`))
      : h('p', 'Add the address below. Your agent then opens a page where you sign in and choose what it may do.'),
    h('section', h('h2', 'Claude Code'), h('pre', `claude mcp add --transport http brain ${address}${shell}`)),
    h('section', h('h2', 'Codex'), h('pre', `codex mcp add brain --url ${address}${key ? ' --bearer-token-env-var AGENT_BRAIN_KEY' : ''}`)),
    h('section', h('h2', 'Anything else that takes an MCP address'), h('pre', address)),
    brains.length > 1 && h('section', h('h2', 'For one brain only'), h('p.soft', 'These addresses save an agent from choosing. They do not limit it: the same sign-in opens your other brains too.'), h('ul.list', brains.map((b) => h('li', h('div', b.name), h('pre', `${address}/${b.id}`)))))];
}

// The frame

const NAV = [['', 'Ask'], ['map', 'Map'], ['things', 'People and things'], ['sources', 'Sources'], ['feeding', 'Feeding'], ['filters', 'What comes in'], ['review', 'Review'], ['settings', 'Settings']];
const UNDER = { thing: 'things', source: 'sources', skill: '' };
const link = (href, label, current, count = 0) => h('a', { href, 'aria-current': current ? 'page' : null }, label, count > 0 && h('span.count', String(count)));
const share = (brain) => h('agent-share', { src: `/v1/brains/${brain.id}/sharing` });

let asked = 0;
function show() {
  const mine = ++asked;
  draw(mine).catch((e) => {
    if (mine !== asked) return;
    if (e instanceof Problem && e.status === 401) { door(); return; }
    app.replaceChildren(h('div.door', h('div', h('h1', 'This did not work'), h('p', e.message), h('p', h('a', { href: '#/' }, 'Your brains')))));
  });
}
async function draw(mine) {
  const [path, search] = location.hash.replace(/^#\/?/, '').split('?');
  const [place, page = '', id] = path.split('/').map(decodeURIComponent);
  const us = await api('GET', '/me');
  const inside = place !== '' && place !== 'agents';
  const me = inside ? await api('GET', `/brains/${encodeURIComponent(place)}/overview`) : null;
  const pages = inside ? pagesOf(me, show) : null;
  const view = await (!inside ? (place ? agents : yourBrains)(us) : (Object.hasOwn(pages, page) ? pages[page] : pages[''])(new URLSearchParams(search), id));
  // A slower page must not replace the one opened after it.
  if (mine !== asked) return;
  app.replaceChildren(h('div.frame', h('nav.side', { 'aria-label': 'Pages' },
    inside && [h('div.name', me.brain.name, belongs(me.brain, us) && h('div.soft.small', belongs(me.brain, us))), !us.alone && me.brain.organization !== null && share(me.brain),
      NAV.filter(([to]) => to !== 'review' || me.me.role === 'owner').map(([to, label]) => link(home(place) + to, label, to === (UNDER[page] ?? page), to === 'review' ? me.review : 0)), h('hr')],
    link('#/', inside ? 'All brains' : 'Your brains', place === ''), link('#/agents', 'Agents', place === 'agents'),
    h('form.me', { method: 'post', action: '/access/signout' }, h('div.soft.small', us.person.name), h('button.quiet', 'Sign out'))), h('main', view.flat().filter(Boolean))));
  document.title = [app.querySelector('h1')?.textContent ?? 'Ask', me?.brain.name ?? 'Agent Brain'].join(', ');
  scrollTo(0, 0);
}

/** Signing in brings them back to the page they asked for. It waits for a click, or signing out would sign them in again. */
function door() {
  app.replaceChildren(h('div.door', h('div', h('h1', 'Agent Brain'), h('p', 'What your team chose to keep, for people and their agents to ask.'),
    h('p', h('a.button.go', { href: `/access/signin?return=${encodeURIComponent(`/${location.hash}`)}` }, 'Sign in')))));
}

addEventListener('hashchange', show);
show();
