/** The picture of the map. It moves, zooms and lights up by itself, and says only which thing was opened. */
import { made } from './dom.js';
import type { Place, Places } from './layout.js';
import type { Line } from './model.js';
import { kind } from './words.js';

const short = (name: string) => (name.length > 28 ? `${name.slice(0, 27)}…` : name);
function put(tag: string, attributes: Record<string, string | number>, ...children: (Element | string)[]) {
  const el = made(tag);
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, String(value));
  el.append(...children);
  return el;
}
type Box = readonly [left: number, top: number, right: number, bottom: number];
const touch = (a: Box, b: Box) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

interface Spot { a: Place; circle: Element & ElementCSSInlineStyle; text: Element & ElementCSSInlineStyle; el: Element }
interface Drawn { l: Line; el: Element & ElementCSSInlineStyle }

/** `names`: 'all', or 'some' where they fit. On a small screen it is always some. */
export function draw(at: Places, links: readonly Line[], open: (id: string) => void, names: 'all' | 'some'): Element {
  const all = [...at.values()].sort((a, b) => a.r - b.r);
  const [xs, ys, side] = [all.map((a) => a.x), all.map((a) => a.y), names === 'all' ? 110 : 45];
  const [x0, x1, y0, y1] = [Math.min(...xs) - side, Math.max(...xs) + side, Math.min(...ys) - 45, Math.max(...ys) + 45];
  const near = new Map(all.map((a) => [a.n.id, new Set([a.n.id])]));
  for (const l of links) { near.get(l.from)?.add(l.to); near.get(l.to)?.add(l.from); }

  const lines = links.flatMap((l): Drawn[] => {
    const [a, b] = [at.get(l.from), at.get(l.to)];
    return a && b ? [{ l, el: put('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y }, put('title', {}, `${a.n.name} and ${b.n.name}: ${l.sources} ${l.sources === 1 ? 'source' : 'sources'}`)) }] : [];
  });
  let dragged = false;
  const spots = all.map((a): Spot => {
    const [circle, text] = [put('circle', { cx: a.x, cy: a.y, r: a.r }), put('text', { x: a.x, y: a.y, 'text-anchor': 'middle' }, short(a.n.name))];
    const el = put(`g.spot.${kind(a.n.type)}`, { tabindex: 0, role: 'link', 'aria-label': `${a.n.name}, ${a.n.type}` }, put('title', {}, `${a.n.name}, ${a.n.type}`), circle, text);
    el.addEventListener('click', () => { if (!dragged) open(a.n.id); });
    el.addEventListener('keydown', (e) => { if (e instanceof KeyboardEvent && e.key === 'Enter') open(a.n.id); });
    for (const [event, id] of [['pointerenter', a.n.id], ['pointerleave', null], ['focus', a.n.id], ['blur', null]] as const) el.addEventListener(event, () => { light(id); });
    return { a, circle, text, el };
  });
  function light(id: string | null) {
    for (const { a, el } of spots) el.classList.toggle('dim', id !== null && !near.get(id)?.has(a.n.id));
    for (const { l, el } of lines) { const on = l.from === id || l.to === id; el.classList.toggle('lit', on); el.classList.toggle('dim', id !== null && !on); }
  }

  const svg = put('svg.map', { role: 'group', 'aria-label': 'Map of how things are linked' }, put('g', {}, ...lines.map((l) => l.el)), ...spots.map((s) => s.el));
  let [middle, zoom, one]: [readonly [number, number], number, number] = [[(x0 + x1) / 2, (y0 + y1) / 2], 1, 1];
  /** Lines and words keep their size on the screen, whatever the zoom. A name that would cover that of something larger waits until there is room. */
  function frame() {
    const { width, height } = svg.getBoundingClientRect();
    if (!width) return;
    one = Math.max((x1 - x0) / width, (y1 - y0) / height, 0.45) / zoom;
    svg.setAttribute('viewBox', `${middle[0] - (width * one) / 2} ${middle[1] - (height * one) / 2} ${width * one} ${height * one}`);
    for (const { l, el } of lines) el.style.strokeWidth = `${Math.min(5, 0.6 + l.sources * 0.55) * one}px`;
    const taken: Box[] = [];
    for (const { a, circle, text } of spots.toReversed()) {
      const px = (a.r > 13 ? 13.5 : 12) * one;
      const [half, y] = [text.textContent.length * px * 0.27, a.y + a.r + px * 1.05];
      const box: Box = [a.x - half, y - px, a.x + half, y + px * 0.25];
      const fits = (names === 'all' && width > 700) || !taken.some((t) => touch(box, t));
      if (fits) taken.push(box);
      // What is smaller lies under this one, so its name may not run beneath it.
      taken.push([a.x - a.r, a.y - a.r, a.x + a.r, a.y + a.r]);
      text.setAttribute('y', String(y));
      text.style.display = fits ? '' : 'none';
      text.style.fontSize = `${px}px`;
      text.style.strokeWidth = `${3.5 * one}px`;
      circle.style.strokeWidth = `${1.5 * one}px`;
    }
  }
  const closer = (by: number) => { zoom = Math.min(12, Math.max(0.5, zoom * by)); frame(); };
  let from: { x: number; y: number; middle: readonly [number, number] } | null = null;
  // A finger scrolls the page, as everywhere else. A mouse moves the map.
  const pointer = (event: string, then: (e: PointerEvent) => void) => { svg.addEventListener(event, (e) => { if (e instanceof PointerEvent) then(e); }); };
  pointer('pointerdown', (e) => { dragged = false; if (e.pointerType !== 'touch') from = { x: e.clientX, y: e.clientY, middle }; });
  pointer('pointermove', (e) => {
    if (!from || !e.buttons) return;
    const [x, y] = [e.clientX - from.x, e.clientY - from.y];
    if (!dragged && Math.hypot(x, y) < 5) return;
    if (!dragged) svg.setPointerCapture(e.pointerId);
    dragged = true;
    middle = [from.middle[0] - x * one, from.middle[1] - y * one];
    frame();
  });
  pointer('pointerup', () => { from = null; });
  // Two fingers on a trackpad scroll the page; a pinch, or the wheel with Ctrl, zooms.
  svg.addEventListener('wheel', (e) => { if (!(e instanceof WheelEvent) || (!e.ctrlKey && !e.metaKey)) return; e.preventDefault(); closer(Math.exp(-e.deltaY * 0.004)); }, { passive: false });
  new ResizeObserver(frame).observe(svg);
  const zooms = ([['Closer', '+', 1.4], ['Further away', '−', 1 / 1.4]] as const).map(([label, sign, by]) => {
    const button = put('button', { type: 'button', 'aria-label': label }, sign);
    button.addEventListener('click', () => { closer(by); });
    return button;
  });
  return put('div.drawing', {}, svg, put('div.zoom', {}, ...zooms));
}
