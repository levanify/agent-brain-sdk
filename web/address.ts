/** The address after `#` says which brain and page is open, so that the way back works. */
import type { Address, Looking } from './model.js';

/** Null if it cannot be read. */
export function read(hash: string): Address | null {
  const [path = '', search] = hash.replace(/^#\/?/, '').split('?');
  try {
    const [place = '', page = '', id] = path.split('/').map(decodeURIComponent);
    // Of a name that stands there twice, the first counts.
    return { place, page, id, asked: new Map([...new URLSearchParams(search)].reverse()) };
  } catch { return null; }
}
export const home = (brain: string): string => `#/${brain}/`;
/** Only what is not empty stands in it. */
export const asked = (all: Record<string, string>): string => new URLSearchParams(Object.entries(all).filter(([, value]) => value)).toString();
export const sources = ({ show, mine, words }: Looking, change: Partial<Looking>): string => {
  const next = { show, mine, words, from: 0, ...change };
  return `sources?${asked({ show: next.show, mine: next.mine ? '1' : '', words: next.words, from: next.from ? String(next.from) : '' })}`;
};
export const near = (of: string, to = ''): string => `map?of=${encodeURIComponent(of)}${to ? `&to=${encodeURIComponent(to)}` : ''}`;
