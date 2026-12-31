/** The frame around every page, and the pages about no brain in particular. */
import type { Overview, Role } from '../src/types.js';
import { baseOf } from './api.js';
import { home } from './address.js';
import { pageOf } from './brain.js';
import { h, type View } from './dom.js';
import type { Address, Model, Open, OwnBrain, Page, Us } from './model.js';
import { type Here, sends, top } from './parts.js';
import { removing } from './sources.js';

const CAN: Record<Role, string> = { viewer: 'You can ask', editor: 'You can ask, feed and correct', owner: 'You own it' };
/** Whose brain it is. Said of each, so that nobody feeds one that more people read than they think. */
const belongs = (brain: Overview['brain'], us: Us) => (us.alone ? null : brain.organization === null ? 'Only yours' : us.organizations.find((o) => o.id === brain.organization)?.name ?? 'Shared from another organisation');

function yours(model: Model, us: Us, brains: readonly OwnBrain[]): View {
  const key = 'POST /brains';
  const form = h('form.stack', sends((body) => ({ key, calls: [{ method: 'POST', path: '/brains', body }], then: { is: 'made' } })),
    h('label', 'Name', h('input', { name: 'name', required: true, maxlength: 100, placeholder: 'Emerging tech' })),
    h('label', 'What it is for ', h('span.soft', '(optional)'), h('textarea', { name: 'purpose', maxlength: 2000, placeholder: 'What we know about robotics vendors, and what we decided.' })),
    us.organizations.length > 1 && h('label', 'Organisation', h('select', { name: 'organization' }, us.organizations.map((o) => h('option', { value: o.id }, o.name)))),
    h('p.soft.small', us.alone ? 'It stays on this server, for you and your agents.' : us.organizations.length ? 'Only you can open it until you share it.' : 'You are in no organisation, so it will be yours alone and cannot be shared.'), h('button.go', { disabled: model.busy.has(key) }, 'Create the brain'));
  return [top('Your brains', 'Each keeps what one group of people chose to put in it. For a different audience, make a different brain.'),
    h('div.two', brains.length ? h('ul.list.sheet', brains.map((b) => h('li', h('a.brain', { href: home(b.id) }, b.name), b.purpose && h('p', b.purpose), h('div.soft.small', [belongs(b, us), CAN[b.role]].filter(Boolean).join('. ')))))
      : h('p', 'There is none yet. Create the first one, or ask a colleague to share theirs with you.'), h('section', h('h2', 'New brain'), form))];
}

function agents({ connecting: { address, key, page }, brains }: Extract<Page, { is: 'agents' }>): View {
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

const NAV = [['', 'Ask'], ['map', 'Map'], ['things', 'People and things'], ['sources', 'Sources'], ['feeding', 'Feeding'], ['filters', 'What comes in'], ['review', 'Review'], ['settings', 'Settings']] as const;
const UNDER: Readonly<Record<string, string>> = { thing: 'things', source: 'sources', skill: '' };
const link = (href: string, label: string, current: boolean, count = 0) => h('a', { href, 'aria-current': current ? 'page' : null }, label, count > 0 && h('span.count', String(count)));

const inBrain = (model: Model, us: Us, me: Overview, page: string): View => [
  h('div.name', me.brain.name, belongs(me.brain, us) && h('div.soft.small', belongs(me.brain, us))),
  // A new one for each page, so that it looks again whom it is shared with.
  !us.alone && me.brain.organization !== null && h('agent-share', { key: `share ${model.run}`, src: `/v1/brains/${me.brain.id}/sharing` }),
  NAV.filter(([to]) => to !== 'review' || me.me.role === 'owner').map(([to, label]) => link(home(me.brain.id) + to, label, to === (UNDER[page] ?? page), to === 'review' ? me.review : 0)), h('hr')];
const side = (model: Model, us: Us, me: Overview | null, { place, page }: Address) => h('nav.side', { 'aria-label': 'Pages' }, me && inBrain(model, us, me, page),
  link('#/', me ? 'All brains' : 'Your brains', place === ''), link('#/agents', 'Agents', place === 'agents'),
  h('form.me', { method: 'post', action: '/access/signout' }, h('div.soft.small', us.person.name), h('button.quiet', 'Sign out')));

/** `me` is there for every page of a brain, and for no other. */
function content(model: Model, us: Us, here: Here | null, page: Page): View {
  if (page.is === 'yours') return yours(model, us, page.brains);
  if (page.is === 'agents') return agents(page);
  return here && pageOf(here, page);
}
function open(model: Model, { us, me, address, page }: Open): View {
  const here = me && { me, base: baseOf(me.brain.id), model };
  // Its number is that of this visit: what was typed on another one does not stay.
  return [h('div.frame', side(model, us, me, address), h('main', { key: `visit ${model.run}` }, content(model, us, here, page))), here && model.removing && removing(here, model.removing)];
}

export function view(model: Model): View {
  const { screen } = model;
  switch (screen.is) {
    case 'empty': return null;
    case 'open': return open(model, screen);
    case 'problem': return h('div.door', h('div', h('h1', 'This did not work'), h('p', screen.message), h('p', h('a', { href: '#/' }, 'Your brains'))));
    // Signing in brings them back to the page they asked for. It waits for a click, or signing out would sign them in again.
    case 'door': return h('div.door', h('div', h('h1', 'Agent Brain'), h('p', 'What your team chose to keep, for people and their agents to ask.'),
      h('p', h('a.button.go', { href: `/access/signin?return=${encodeURIComponent(`/${screen.hash}`)}` }, 'Sign in'))));
  }
}
