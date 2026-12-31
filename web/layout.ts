/** Where everything on the map stands, laid out once: the well-supported links of the brain, those of one thing, or the way between two. */
import type { Claim, Entity } from '../src/types.js';
import type { Graph, Line, Opened, Thing, Way } from './model.js';
import { kind } from './words.js';

export interface Place { n: Thing; x: number; y: number; r: number }
export type Places = ReadonlyMap<string, Place>;
const TURN = 2.399963;

/** Each thing joins the group that most of its links lead to, so that what belongs together is drawn together. */
export function groupsOf({ nodes, links }: Graph): Map<string, string> {
  const near = new Map<string, [string, number][]>(nodes.map((n) => [n.id, []]));
  const nearOf = (id: string) => near.get(id) ?? [];
  for (const l of links) { const w = Math.min(l.sources, 6); nearOf(l.from).push([l.to, w]); nearOf(l.to).push([l.from, w]); }
  const weight = new Map(nodes.map((n) => [n.id, nearOf(n.id).reduce((sum, [, w]) => sum + w, 0)]));
  const all = [...weight.values()].reduce((sum, w) => sum + w, 0) || 1;
  const [group, total] = [new Map(nodes.map((n) => [n.id, n.id])), new Map(weight)];
  const groupOf = (id: string) => group.get(id) ?? id;
  const totalOf = (id: string) => total.get(id) ?? 0;
  for (let round = 0; round < 12; round++) for (const { id } of nodes) {
    const [mine, own] = [weight.get(id) ?? 0, groupOf(id)];
    const pull = new Map<string, number>();
    for (const [other, w] of nearOf(id)) pull.set(groupOf(other), (pull.get(groupOf(other)) ?? 0) + w);
    total.set(own, totalOf(own) - mine);
    const gain = (g: string) => (pull.get(g) ?? 0) - (totalOf(g) * mine) / all;
    let best = own;
    for (const g of pull.keys()) if (gain(g) > gain(best) + 1e-9) best = g;
    group.set(id, best);
    total.set(best, totalOf(best) + mine);
  }
  return group;
}

interface Moving extends Place { group: string; dx: number; dy: number }
/** Everything, by springs. The start is fixed, so the same brain gives the same picture. */
export function spread(graph: Graph): Places {
  const group = groupsOf(graph);
  const members = Map.groupBy(graph.nodes, (n) => group.get(n.id) ?? n.id);
  const at = new Map<string, Moving>();
  [...members].sort(([, a], [, b]) => b.length - a.length).forEach(([name, list], i) => {
    const [x, y] = [Math.cos(i * TURN) * 119 * Math.sqrt(i), Math.sin(i * TURN) * 95 * Math.sqrt(i)];
    list.forEach((n, j) => at.set(n.id, { n, group: name, r: 5 + Math.min(12, Math.sqrt(n.links) * 1.2), x: x + Math.cos(j * TURN) * 11 * Math.sqrt(j), y: y + Math.sin(j * TURN) * 11 * Math.sqrt(j), dx: 0, dy: 0 }));
  });
  const all = [...at.values()];
  const pairs = graph.links.flatMap((l): [Moving, Moving][] => { const [a, b] = [at.get(l.from), at.get(l.to)]; return a && b ? [[a, b]] : []; });
  const force = (a: Moving, b: Moving, x: number, y: number, by: number) => { a.dx += x * by; a.dy += y * by; b.dx -= x * by; b.dy -= y * by; };
  for (let step = 0; step < 300; step++) {
    const heat = 12 * (1 - step / 300) + 0.2;
    for (const a of all) { a.dx = -a.x * 0.012; a.dy = -a.y * 0.02; }
    for (const [i, a] of all.entries()) for (let j = i + 1; j < all.length; j++) {
      const b = all[j];
      if (!b) break;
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
export function ring(middle: Thing, { nodes, links }: { nodes: readonly Thing[]; links: readonly Line[] }): Places {
  const order = ['person', 'organisation', 'project', 'thing'];
  const by = new Map(links.map((l) => [l.from === middle.id ? l.to : l.from, l.sources]));
  const sourcesOf = (n: Thing) => by.get(n.id) ?? 0;
  const around = nodes.filter((n) => n.id !== middle.id).sort((a, b) => order.indexOf(kind(a.type)) - order.indexOf(kind(b.type)) || sourcesOf(b) - sourcesOf(a));
  const rings = around.length <= 12 ? [210] : around.length <= 24 ? [200, 300] : [190, 270, 350];
  return new Map([[middle.id, { n: middle, x: 0, y: 0, r: 17 }], ...around.map((n, i): [string, Place] => {
    const turn = (i / around.length) * 2 * Math.PI - Math.PI / 2;
    // The last one would stand beside the first.
    const far = rings[i && i === around.length - 1 && i % rings.length === 0 ? rings.length - 1 : i % rings.length] ?? 210;
    return [n.id, { n, x: Math.cos(turn) * far * 1.35, y: Math.sin(turn) * far, r: 5 + Math.min(10, sourcesOf(n) * 1.6) }];
  })]);
}

export const chain = (nodes: readonly Thing[]): Places => new Map(nodes.map((n, i) => [n.id, { n, x: i * 230, y: i % 2 && nodes.length > 2 ? -50 : 0, r: 14 }]));

const things = (c: Claim): Thing[] => [c.subject, c.object, ...c.also].flatMap((x) => x ?? []);
/** From one thing to another: each claim of the way is about the thing before it and the one after it. */
export function stepsOf({ links }: Way, from: Entity, goal: Entity): Thing[] {
  const about = links.map((l) => things(l.claim));
  return [from, ...about.map((a, i) => a.find((x) => about[i + 1]?.some((y) => y.id === x.id) && x.id !== from.id) ?? goal)];
}
export interface Neighbour { x: Thing; claims: Claim[]; by: Set<string> }
/** What one thing is linked to now, the strongest first. */
export function neighbours({ entity, claims }: Opened<'entity'>): Neighbour[] {
  const near = new Map<string, Neighbour>();
  for (const c of claims) if (c.status !== 'past') for (const x of things(c)) if (x.id !== entity.id) {
    const n = near.get(x.id) ?? { x, claims: [], by: new Set() };
    near.set(x.id, n);
    n.claims.push(c);
    for (const e of c.evidence) n.by.add(e.sourceId);
  }
  return [...near.values()].sort((a, b) => b.by.size - a.by.size || b.claims.length - a.claims.length);
}
/** What was typed, as an id. Of two with one name, the better known: the page of either says who else is called that. */
export const idOf = (entities: readonly Entity[], name: string): string => entities.find((e) => e.name.toLowerCase() === name.trim().toLowerCase())?.id ?? name.trim();
export const nameOf = (entities: readonly Entity[], id: string): string => entities.find((e) => e.id === id)?.name ?? id;
