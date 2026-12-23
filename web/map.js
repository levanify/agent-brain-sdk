/** The map: the best-connected part of the graph, laid out by springs once, then still. */
import { h } from './dom.js';

const W = 1000;
const H = 680;

export function layout({ nodes, links }) {
  const at = new Map(nodes.map((n, i) => {
    // A fixed spiral start gives the same picture every time.
    const [a, r] = [i * 2.399963, 24 * Math.sqrt(i + 1)];
    return [n.id, { n, x: Math.cos(a) * r, y: Math.sin(a) * r, dx: 0, dy: 0 }];
  }));
  const all = [...at.values()];
  const pairs = links.map((l) => [at.get(l.from), at.get(l.to)]);
  for (let step = 0; step < 400; step++) {
    const heat = 14 * (1 - step / 400) + 0.3;
    for (const a of all) { a.dx = -a.x * 0.012; a.dy = -a.y * 0.02; }
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const [a, b] = [all[i], all[j]];
      const [x, y] = [a.x - b.x || 0.1, a.y - b.y || 0.1];
      const push = 5200 / (x * x + y * y + 60);
      const d = Math.hypot(x, y);
      a.dx += (x / d) * push; a.dy += (y / d) * push; b.dx -= (x / d) * push; b.dy -= (y / d) * push;
    }
    for (const [a, b] of pairs) {
      const [x, y] = [b.x - a.x, b.y - a.y];
      const d = Math.hypot(x, y) || 1;
      const pull = (d - 105) * 0.045;
      a.dx += (x / d) * pull; a.dy += (y / d) * pull; b.dx -= (x / d) * pull; b.dy -= (y / d) * pull;
    }
    for (const a of all) { const d = Math.hypot(a.dx, a.dy) || 1; const go = Math.min(d, heat); a.x += (a.dx / d) * go; a.y += (a.dy / d) * go; }
  }
  const [xs, ys] = [all.map((a) => a.x), all.map((a) => a.y)];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const k = Math.min((W - 200) / (x1 - x0 || 1), (H - 90) / (y1 - y0 || 1), 1.7);
  for (const a of all) { a.x = W / 2 + (a.x - (x0 + x1) / 2) * k; a.y = H / 2 + (a.y - (y0 + y1) / 2) * k; }
  return at;
}

export function map(graph, open) {
  const at = layout(graph);
  const near = new Map(graph.nodes.map((n) => [n.id, new Set([n.id])]));
  for (const l of graph.links) { near.get(l.from).add(l.to); near.get(l.to).add(l.from); }
  const lines = graph.links.map((l) => {
    const [a, b] = [at.get(l.from), at.get(l.to)];
    const el = h('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y }, h('title', `${a.n.name}: ${l.relation.replaceAll('_', ' ')}: ${b.n.name}`));
    return [l, el];
  });
  const spots = [...at.values()].map((a) => {
    const r = 4 + Math.min(11, Math.sqrt(a.n.weight) * 2);
    const el = h(`g.spot.${kind(a.n.type)}`, {
      transform: `translate(${a.x} ${a.y})`, tabindex: 0, role: 'link', 'aria-label': `${a.n.name}, ${a.n.type}`,
      onclick: () => open(a.n.id), onkeydown: (e) => { if (e.key === 'Enter') open(a.n.id); },
      onpointerenter: () => focus(a.n.id), onpointerleave: () => focus(null), onfocus: () => focus(a.n.id), onblur: () => focus(null),
    }, h('circle', { r }), h('text', { y: r + 13, 'text-anchor': 'middle' }, a.n.name.length > 26 ? `${a.n.name.slice(0, 25)}…` : a.n.name));
    return [a.n.id, el];
  });
  function focus(id) {
    for (const [n, el] of spots) el.classList.toggle('dim', id !== null && !near.get(id).has(n));
    for (const [l, el] of lines) { el.classList.toggle('lit', id !== null && (l.from === id || l.to === id)); el.classList.toggle('dim', id !== null && l.from !== id && l.to !== id); }
  }
  return h('svg.map', { viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': 'Map of how things are linked' }, h('g', lines.map(([, el]) => el)), spots.map(([, el]) => el));
}
export const kind = (type) => (['person', 'organisation', 'project'].includes(type) ? type : 'thing');
