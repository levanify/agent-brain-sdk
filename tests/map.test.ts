import { expect, it } from 'vitest';

const { groupsOf, ring, spread } = (await import(new URL('../web/map.js', import.meta.url).href)) as {
  groupsOf: (g: Graph) => Map<string, string>; spread: (g: Graph) => Map<string, { x: number; y: number }>; ring: (n: Node, g: Graph) => Map<string, { x: number; y: number }>;
};
interface Node { id: string; type: string; name: string; links: number }
interface Graph { nodes: Node[]; links: { from: string; to: string; sources: number }[] }

const node = (id: string, type = 'person'): Node => ({ id, type, name: id, links: 3 });
/** Two teams of five who all know each other, and one link between the teams. */
const teams: Graph = {
  nodes: Array.from({ length: 10 }, (_, i) => node(`${i < 5 ? 'a' : 'b'}${i % 5}`)),
  links: [...['a', 'b'].flatMap((t) => [0, 1, 2, 3, 4].flatMap((i) => [0, 1, 2, 3, 4].filter((j) => j > i).map((j) => ({ from: `${t}${i}`, to: `${t}${j}`, sources: 2 })))), { from: 'a0', to: 'b0', sources: 1 }],
};
const far = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.hypot(p.x - q.x, p.y - q.y);

it('groups what is linked most, and draws each group together', () => {
  const group = groupsOf(teams);
  expect(new Set(teams.nodes.map((n) => `${n.id[0]} ${group.get(n.id)}`)).size).toBe(2);
  expect(new Set(group.values()).size).toBe(2);
  const at = spread(teams);
  const pairs = teams.nodes.flatMap((n, i) => teams.nodes.slice(i + 1).map((m) => ({ same: n.id[0] === m.id[0], d: far(at.get(n.id)!, at.get(m.id)!) })));
  const mean = (same: boolean) => { const d = pairs.filter((p) => p.same === same).map((p) => p.d); return d.reduce((a, b) => a + b, 0) / d.length; };
  expect(mean(true) * 1.5).toBeLessThan(mean(false));
  expect(Math.min(...pairs.map((p) => p.d))).toBeGreaterThan(10);
});
it('is the same picture every time, and has a place for everything', () => {
  expect([...spread(teams)]).toEqual([...spread(teams)]);
  for (const p of spread({ nodes: [node('x'), node('y')], links: [] }).values()) expect(Number.isFinite(p.x + p.y)).toBe(true);
  expect(spread({ nodes: [], links: [] }).size).toBe(0);
});
it('puts one thing in the middle and none of the others on top of each other', () => {
  for (const n of [1, 12, 13, 24, 25, 28, 34, 36]) {
    const around = Array.from({ length: n }, (_, i) => node(`n${i}`, ['person', 'organisation', 'project', 'place'][i % 4]));
    const at = [...ring(node('me'), { nodes: [node('me'), ...around], links: around.map((x) => ({ from: 'me', to: x.id, sources: 1 })) }).values()];
    expect(at).toHaveLength(n + 1);
    expect(Math.min(...at.flatMap((p, i) => at.slice(i + 1).map((q) => far(p, q))))).toBeGreaterThan(40);
  }
});
