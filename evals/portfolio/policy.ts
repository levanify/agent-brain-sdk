/** Model-free reader policies. Only MCP output, never the corpus, reference labels or expected answers. */
import { words } from '../../src/rules/text.js';
import type { ReadTool } from './mcp.js';

export function hits(result: string) {
  const matches = [...result.matchAll(/^(?:--- .*?\(.*?\b|- )(s_[a-f0-9]{16})(?=#|,|\))/gm)];
  const texts = new Map<string, string>();
  for (const [i, m] of matches.entries()) {
    const body = result
      .slice(m.index, matches[i + 1]?.index)
      .split('\nMORE THAT MATCHES')[0]!
      .replace(/s_[0-9a-f]+(#\d+)?/g, '');
    texts.set(m[1]!, (texts.get(m[1]!) ?? '') + body);
  }
  return texts;
}

export function promote(query: string, rows: Map<string, string>) {
  const typed = words(query);
  const pairs = typed.slice(1).map((w, i) => ' ' + typed[i] + ' ' + w + ' ');
  return [...rows]
    .map(([id, body], i) => {
      const text = ' ' + words(body).join(' ') + ' ';
      const bonus = pairs.filter((pair) => text.includes(pair)).length;
      return { id, rank: i - Math.min(6, bonus * 3) };
    })
    .sort((a, b) => a.rank - b.rank)
    .map((r) => r.id);
}

export async function policies(read: ReadTool, query: string, depth = 5) {
  const rows = hits(await read('search', { query }));
  const base = [...rows.keys()];
  const phrase = promote(query, rows);
  // Follow a previously unknown reference on a high-ranked source mentioning a name in the question.
  const names = query.match(/\b[A-Z][a-z]+ [A-Z][a-z]+\b/g) ?? [];
  const candidates = [...rows.values()].slice(0, depth).filter((t) => names.some((n) => t.includes(n)));
  const code = candidates
    .join('\n')
    .match(/\b[A-Z]{2,6}-?\d{2,6}\b/g)
    ?.find((c) => !query.includes(c));
  const merge = (other: string[]) => [...new Set([...base.slice(0, 3), ...other.slice(0, 5), ...base, ...other])].slice(0, 25);
  if (!code) return { base, phrase, follow: base, twoHop: base };
  const extra = [...hits(await read('search', { query: code }))].filter(([, t]) => t.includes(code));
  const next = extra.map(([id]) => id);
  const follow = merge(next);
  const company = extra
    .flatMap(
      ([, t]) =>
        t
          .split('\n')
          .slice(1)
          .join(' ')
          .match(/\b[A-Z][a-z]+ [A-Z][a-z]+\b/g) ?? [],
    )
    .find((n) => !query.includes(n));
  if (!company) return { base, phrase, follow, twoHop: follow };
  const related = [...hits(await read('search', { query: company }))].filter(([, t]) => t.includes(company)).map(([id]) => id);
  return { base, phrase, follow, twoHop: merge([...next, ...related]) };
}

/** Reserve the first ten original documents, then spend up to eight slots on related results.
 * Keep the baseline order when there are no new candidates. Also works on archived rankings. */
export function preserve(base: string[], expanded: string[]) {
  return [...new Set([...base.slice(0, 10), ...expanded.slice(0, 8), ...base, ...expanded])].slice(0, 18);
}
