/** The dashboard: holds the model, and draws it. Everything that happens is a message, and `update` says what follows. */
import { h, patch, type Send } from './dom.js';
import { initial, type Toast } from './model.js';
import { perform } from './perform.js';
import { update } from './update.js';
import { view } from './views.js';

const byId = (id: string): HTMLElement => {
  const found = document.getElementById(id);
  if (!found) throw new Error(`The page has no ${id}.`);
  return found;
};
const [app, toast] = [byId('app'), byId('toast')];
let model = initial;

const send: Send = (message) => {
  const before = model;
  const [next, commands] = update(model, message);
  model = next;
  if (model !== before) patch(app, h('div', view(model)).children, send);
  if (model.toast !== before.toast) say(model.toast);
  for (const command of commands) perform(command, send, opened);
};
function say({ text, bad, on }: Toast) {
  toast.textContent = text;
  toast.className = on ? (bad ? 'on bad' : 'on') : '';
}
/** For another page: its title, and its beginning. */
function opened(run: number) {
  const { screen } = model;
  if (screen.is !== 'open' || model.run !== run) return;
  document.title = [app.querySelector('h1')?.textContent ?? 'Ask', screen.me?.brain.name ?? 'Agent Brain'].join(', ');
  scrollTo(0, 0);
}

const look = () => { send({ is: 'moved', hash: location.hash }); };
addEventListener('hashchange', look);
look();
