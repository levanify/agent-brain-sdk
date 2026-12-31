/** Cuts what is waiting into what one call can read: small sources together, a long one a stretch at a time. */
import type { Piece, SourceRow } from './reading.js';
import { clip, oneLine, passages } from './text.js';

const BATCH_CHARS = 9_000;
export const BATCH_SOURCES = 8;
const WINDOW_CHARS = 16_000;
/** A stretch the model cannot answer for is halved, down to this. */
const LEAST_CHARS = 2_000;
const CARRIED_CHARS = 2_500;

/** The sources in order, as many together as fit one call. All of a call are read with the same wishes. */
export function batches(sources: SourceRow[]): SourceRow[][] {
  const out: SourceRow[][] = [];
  let size = 0;
  for (const s of sources) {
    const last = out.at(-1);
    if (last && last[0]!.extract === s.extract && last.length < BATCH_SOURCES && size + s.text.length <= BATCH_CHARS) { last.push(s); size += s.text.length; }
    else { out.push([s]); size = s.text.length; }
  }
  return out;
}

/** Small sources travel together; a long one is read a stretch at a time, on its own, from where the last reading of it ended. */
export function split(batch: SourceRow[]): Piece[][] {
  const small = batch.filter((s) => s.text.length <= WINDOW_CHARS);
  const out: Piece[][] = small.length ? [small.map((source) => ({ source, text: source.text, to: 0, last: true, before: '' }))] : [];
  for (const source of batch.filter((s) => s.text.length > WINDOW_CHARS)) {
    const all = passages(source.text);
    const defined = definitions(all);
    let [from, size] = [Math.min(source.read_to, all.length - 1), 0];
    const windows: [number, number][] = [];
    for (let i = from; i < all.length; i++) {
      if (size && size + all[i]!.text.length > WINDOW_CHARS) { windows.push([from, i]); [from, size] = [i, 0]; }
      size += all[i]!.text.length + 2;
    }
    windows.push([from, all.length]);
    for (const [a, z] of windows) out.push([stretchOf(source, all, defined, a, z)]);
  }
  return out;
}

type Passages = ReturnType<typeof passages>;
function stretchOf(source: SourceRow, all: Passages, defined: Definition[], from: number, to: number): Piece {
  const { heading } = all[from]!;
  const text = `${heading && !all[from]!.text.startsWith('#') ? `[${heading}]\n` : ''}${all.slice(from, to).map((p) => p.text).join('\n\n')}`;
  return { source, text, to, last: to === all.length, before: from ? carried(all, defined, from, text) : '' };
}
/** A stretch as two, or null when it is as small as it may get. */
export function halved(p: Piece): [Piece, Piece] | null {
  if (p.text.length < LEAST_CHARS * 2) return null;
  const all = passages(p.source.text);
  const end = p.last ? all.length : p.to;
  let from = end;
  for (let size = 0; from > 0 && size + all[from - 1]!.text.length <= p.text.length + 2; from--) size += all[from - 1]!.text.length + 2;
  if (end - from < 2) return null;
  const middle = Math.ceil((from + end) / 2);
  const defined = definitions(all);
  return [stretchOf(p.source, all, defined, from, middle), stretchOf(p.source, all, defined, middle, end)];
}

interface Definition { at: number; term: string; says: string }
const DEFINED = [/\([^()"“”]{0,40}["“]([^"“”]{2,60})["”][^()"“”]{0,20}\)/g, /["“]([^"“”]{2,60})["”]\s+(?:means|shall mean|refers to|is defined as|stands for)\b/g, /\(([A-Z][A-Z0-9&.-]{1,9})\)/g];
/** Where a long document says what it will call something: `Kestrel Robotics (the "Supplier")`, `"Services" means ...`, `Harbour Trust (HT)`. */
function definitions(all: Passages): Definition[] {
  return all.flatMap((p, at) => DEFINED.flatMap((form) => [...p.text.matchAll(form)].map((m) => {
    const start = Math.max(0, p.text.lastIndexOf('. ', m.index - 1) + 1, p.text.lastIndexOf('\n', m.index) + 1, m.index - 160);
    return { at, term: m[1]!, says: oneLine(p.text.slice(start, m.index + m[0].length + 80), 260) };
  })));
}
/** What a later stretch needs of the earlier ones: how the document begins, and the names it was given there and uses here. */
function carried(all: Passages, defined: Definition[], from: number, text: string): string {
  const used = new Map(defined.filter((d) => d.at < from && text.includes(d.term)).map((d) => [d.term, d.says]));
  return clip(`This document begins:\n${clip(all[0]!.text, 700)}${used.size ? `\n\nEarlier in it:\n${[...used.values()].map((d) => `- ${d}`).join('\n')}` : ''}`, CARRIED_CHARS);
}
