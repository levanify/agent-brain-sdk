/** The map: the well-supported links of the brain, the links of one thing, or the way between two. Laid out once, then still. */
import { h } from './dom.js';

export const kind = (type) => (['person', 'organisation', 'project'].includes(type) ? type : 'thing');
const TURN = 2.399963;

/** Each thing joins the group that most of its links lead to, so that what belongs together is drawn together. */
export function groupsOf({ nodes, links }) {
  const near = new Map(nodes.map((n) => [n.id, []]));
  for (const l of links) { const w = Math.min(l.sources, 6); near.get(l.from).push([l.to, w]); near.get(l.to).push([l.from, w]); }
  const weight = new Map(nodes.map((n) => [n.id, near.get(n.id).reduce((sum, [, w]) => sum + w, 0)]));
  const all = [...weight.values()].reduce((sum, w) => sum + w, 0) || 1;
  const [group, total] = [new Map(nodes.map((n) => [n.id, n.id])), new Map(weight)];
  for (let round = 0; round < 12; round++) for (const { id } of nodes) {
    const [mine, own] = [weight.get(id), group.get(id)];
    const pull = new Map();
    for (const [other, w] of near.get(id)) pull.set(group.get(other), (pull.get(group.get(other)) ?? 0) + w);
    total.set(own, total.get(own) - mine);
    const gain = (g) => (pull.get(g) ?? 0) - (total.get(g) * mine) / all;
    let best = own;
    for (const g of pull.keys()) if (gain(g) > gain(best) + 1e-9) best = g;
    group.set(id, best);
    total.set(best, total.get(best) + mine);
  }
  return group;
}

/** Everything, by springs. The start is fixed, so the same brain gives the same picture. */
export function spread(graph) {
  const group = groupsOf(graph);
  const members = new Map();
  for (const n of graph.nodes) members.set(group.get(n.id), [...(members.get(group.get(n.id)) ?? []), n]);
  const at = new Map();
  [...members.values()].sort((a, b) => b.length - a.length).forEach((list, i) => {
    const [x, y] = [Math.cos(i * TURN) * 119 * Math.sqrt(i), Math.sin(i * TURN) * 95 * Math.sqrt(i)];
    list.forEach((n, j) => at.set(n.id, { n, group: group.get(n.id), r: 5 + Math.min(12, Math.sqrt(n.links) * 1.2), x: x + Math.cos(j * TURN) * 11 * Math.sqrt(j), y: y + Math.sin(j * TURN) * 11 * Math.sqrt(j), dx: 0, dy: 0 }));
  });
  const all = [...at.values()];
  const pairs = graph.links.map((l) => [at.get(l.from), at.get(l.to)]);
  for (let step = 0; step < 300; step++) {
    const heat = 12 * (1 - step / 300) + 0.2;
    for (const a of all) { a.dx = -a.x * 0.012; a.dy = -a.y * 0.02; }
    const force = (a, b, x, y, by) => { a.dx += x * by; a.dy += y * by; b.dx -= x * by; b.dy -= y * by; };
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const [a, b] = [all[i], all[j]];
      const [x, y] = [a.x - b.x || 0.1, a.y - b.y || 0.1];
      const far = x * x + y * y;
      if (far > 90_000) continue;
      const d = Math.sqrt(far);
      force(a, b, x / d, y / d, (a.group === b.group ? 900 : 2600) / (far + 40) + (d < a.r + b.r + 7 ? 3 : 0));
    }
    for (const [a, b] of pairs) {
      const [x, y] = [b.x - a.x, b.y - a.y];
      const d = Math.hypot(x, y) || 1;
      force(a, b, x / d, y / d, a.group === b.group ? (d - 42) * 0.05 : (d - 120) * 0.012);
    }
    for (const a of all) { const d = Math.hypot(a.dx, a.dy) || 1; const go = Math.min(d, heat); a.x += (a.dx / d) * go; a.y += (a.dy / d) * go; }
  }
  return at;
}

/** One thing in the middle, and what it is linked to around it: people together, then organisations and so on. */
export function ring(middle, { nodes, links }) {
  const order = ['person', 'organisation', 'project', 'thing'];
  const by = new Map(links.map((l) => [l.from === middle.id ? l.to : l.from, l.sources]));
  const around = nodes.filter((n) => n.id !== middle.id).sort((a, b) => order.indexOf(kind(a.type)) - order.indexOf(kind(b.type)) || by.get(b.id) - by.get(a.id));
  const rings = around.length <= 12 ? [210] : around.length <= 24 ? [200, 300] : [190, 270, 350];
  return new Map([[middle.id, { n: middle, x: 0, y: 0, r: 17 }], ...around.map((n, i) => {
    const [turn, far] = [(i / around.length) * 2 * Math.PI - Math.PI / 2, rings[i && i === around.length - 1 && i % rings.length === 0 ? rings.length - 1 : i % rings.length]];
    return [n.id, { n, x: Math.cos(turn) * far * 1.35, y: Math.sin(turn) * far, r: 5 + Math.min(10, by.get(n.id) * 1.6) }];
  })]);
}

export const chain = ({ nodes }) => new Map(nodes.map((n, i) => [n.id, { n, x: i * 230, y: i % 2 && nodes.length > 2 ? -50 : 0, r: 14 }]));

const short = (name) => (name.length > 28 ? `${name.slice(0, 27)}…` : name);

/** `names`: 'all', or 'some' where they fit. On a small screen it is always some. */
export function draw(at, links, open, names = 'some') {
  const all = [...at.values()].sort((a, b) => a.r - b.r);
  const [xs, ys, side] = [all.map((a) => a.x), all.map((a) => a.y), names === 'all' ? 110 : 45];
  const [x0, x1, y0, y1] = [Math.min(...xs) - side, Math.max(...xs) + side, Math.min(...ys) - 45, Math.max(...ys) + 45];
  const near = new Map(all.map((a) => [a.n.id, new Set([a.n.id])]));
  for (const l of links) { near.get(l.from).add(l.to); near.get(l.to).add(l.from); }

  const lines = links.map((l) => {
    const [a, b] = [at.get(l.from), at.get(l.to)];
    return { l, el: h('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y }, h('title', `${a.n.name} and ${b.n.name}: ${l.sources} ${l.sources === 1 ? 'source' : 'sources'}`)) };
  });
  let dragged = false;
  const spots = all.map((a) => {
    const [circle, text] = [h('circle', { cx: a.x, cy: a.y, r: a.r }), h('text', { x: a.x, y: a.y, 'text-anchor': 'middle' }, short(a.n.name))];
    return { a, circle, text, el: h(`g.spot.${kind(a.n.type)}`, {
      tabindex: 0, role: 'link', 'aria-label': `${a.n.name}, ${a.n.type}`,
      onclick: () => { if (!dragged) open(a.n.id); }, onkeydown: (e) => { if (e.key === 'Enter') open(a.n.id); },
      onpointerenter: () => light(a.n.id), onpointerleave: () => light(null), onfocus: () => light(a.n.id), onblur: () => light(null),
    }, h('title', `${a.n.name}, ${a.n.type}`), circle, text) };
  });
  function light(id) {
    for (const { a, el } of spots) el.classList.toggle('dim', id !== null && !near.get(id).has(a.n.id));
    for (const { l, el } of lines) { const on = l.from === id || l.to === id; el.classList.toggle('lit', on); el.classList.toggle('dim', id !== null && !on); }
  }

  const svg = h('svg.map', { role: 'group', 'aria-label': 'Map of how things are linked' }, h('g', lines.map((l) => l.el)), spots.map((s) => s.el));
  let [middle, zoom, one] = [[(x0 + x1) / 2, (y0 + y1) / 2], 1, 1];
  /** Lines and words keep their size on the screen, whatever the zoom. A name that would cover that of something larger waits until there is room. */
  function frame() {
    const { width, height } = svg.getBoundingClientRect();
    if (!width) return;
    one = Math.max((x1 - x0) / width, (y1 - y0) / height, 0.45) / zoom;
    svg.setAttribute('viewBox', `${middle[0] - (width * one) / 2} ${middle[1] - (height * one) / 2} ${width * one} ${height * one}`);
    for (const { l, el } of lines) el.style.strokeWidth = `${Math.min(5, 0.6 + l.sources * 0.55) * one}px`;
    const taken = [];
    for (const { a, circle, text } of spots.toReversed()) {
      const size = (a.r > 13 ? 13.5 : 12) * one;
      const [half, y] = [text.textContent.length * size * 0.27, a.y + a.r + size * 1.05];
      const box = [a.x - half, y - size, a.x + half, y + size * 0.25];
      const fits = (names === 'all' && width > 700) || !taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1]);
      if (fits) taken.push(box);
      // What is smaller lies under this one, so its name may not run beneath it.
      taken.push([a.x - a.r, a.y - a.r, a.x + a.r, a.y + a.r]);
      text.setAttribute('y', y);
      text.style.display = fits ? '' : 'none';
      text.style.fontSize = `${size}px`;
      text.style.strokeWidth = `${3.5 * one}px`;
      circle.style.strokeWidth = `${1.5 * one}px`;
    }
  }
  const closer = (by) => { zoom = Math.min(12, Math.max(0.5, zoom * by)); frame(); };
  let from = null;
  // A finger scrolls the page, as everywhere else. A mouse moves the map.
  svg.addEventListener('pointerdown', (e) => { dragged = false; if (e.pointerType !== 'touch') from = [e.clientX, e.clientY, ...middle]; });
  svg.addEventListener('pointermove', (e) => {
    if (!from || !e.buttons) return;
    const [x, y] = [e.clientX - from[0], e.clientY - from[1]];
    if (!dragged && Math.hypot(x, y) < 5) return;
    if (!dragged) svg.setPointerCapture(e.pointerId);
    dragged = true;
    middle = [from[2] - x * one, from[3] - y * one];
    frame();
  });
  svg.addEventListener('pointerup', () => { from = null; });
  // Two fingers on a trackpad scroll the page; a pinch, or the wheel with Ctrl, zooms.
  svg.addEventListener('wheel', (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); closer(Math.exp(-e.deltaY * 0.004)); }, { passive: false });
  new ResizeObserver(frame).observe(svg);
  return h('div.drawing', svg, h('div.zoom', h('button', { type: 'button', 'aria-label': 'Closer', onclick: () => closer(1.4) }, '+'), h('button', { type: 'button', 'aria-label': 'Further away', onclick: () => closer(1 / 1.4) }, '−')));
}
