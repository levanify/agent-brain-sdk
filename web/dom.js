/** What every view needs: making elements without ever parsing HTML, calling the server, and a few words. */
const SVG = 'http://www.w3.org/2000/svg';
const inSvg = new Set(['svg', 'g', 'line', 'circle', 'text', 'path', 'title']);

/** h('a.button', { href, onclick }, 'text', child, [more]). Text is always text, so a fed email cannot add markup. */
export function h(tag, ...rest) {
  const [name, ...classes] = tag.split('.');
  const el = inSvg.has(name) ? document.createElementNS(SVG, name) : document.createElement(name);
  if (classes.length) el.setAttribute('class', classes.join(' '));
  const props = rest[0] && typeof rest[0] === 'object' && !Array.isArray(rest[0]) && !(rest[0] instanceof Node) ? rest.shift() : {};
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...rest.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false && c !== ''));
  return el;
}

export class Problem extends Error { constructor(status, message) { super(message); this.status = status; } }
export async function api(method, path, body) {
  const file = body instanceof File;
  const res = await fetch(`/v1${path}`, { method, headers: body !== undefined && !file ? { 'content-type': 'application/json' } : {}, ...(body !== undefined ? { body: file ? body : JSON.stringify(body) } : {}) })
    .catch(() => { throw new Problem(0, 'The server cannot be reached. Check that it is running.'); });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Problem(res.status, out.error?.message ?? `The server answered ${res.status}.`);
  return out;
}

let hiding;
export function toast(message, bad = false) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.className = bad ? 'on bad' : 'on';
  clearTimeout(hiding);
  hiding = setTimeout(() => { el.className = ''; }, bad ? 8000 : 3500);
}
/** Run something a button started: no double presses, and a problem is shown rather than swallowed. */
export const doing = (run) => async (event) => {
  event?.preventDefault?.();
  const el = event?.submitter ?? event?.currentTarget;
  if (el?.disabled) return;
  if (el) el.disabled = true;
  try { await run(event); } catch (e) { toast(e.message, true); } finally { if (el) el.disabled = false; }
};
export const day = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : 'date unknown');
/** Where a date comes from that is only likely. */
export const likely = (by) => ({ name: ' (by its file name)', file: ' (last saved)', mail: ' (the day of its email)' })[by] ?? '';
export const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;
export const spaced = (s) => s.replaceAll('_', ' ');
export const top = (title, about, ...actions) => h('header.top', h('div', h('h1', title), about && h('p.soft', about)), actions.length ? h('div.row', actions) : null);
