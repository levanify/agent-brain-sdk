/** What a file really is, and the formats that take more than a line to read. Pure: bytes in, text out. */
import { oneLine } from './text.js';

export interface Inside { name: string; bytes: Uint8Array }
const MAX_UNZIPPED = 400_000_000;

const starts = (b: Uint8Array, ...head: number[]) => head.every((v, i) => b[i] === v);
const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));

/**
 * The ending a file should have, by its first bytes. Names lie: a ".doc" is often RTF or a web page, and what
 * comes off a phone has no ending at all. Null when the bytes do not say.
 */
export function kindByBytes(b: Uint8Array): string | null {
  if (ascii(b.subarray(0, 1024), 0, 1024).includes('%PDF-')) return '.pdf';
  if (starts(b, 0x50, 0x4b, 0x03, 0x04) || starts(b, 0x50, 0x4b, 0x05, 0x06)) return 'zip';
  if (starts(b, 0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)) return 'ole';
  if (ascii(b, 0, 5) === '{\\rtf') return '.rtf';
  if (starts(b, 0x89, 0x50, 0x4e, 0x47)) return '.png';
  if (starts(b, 0xff, 0xd8, 0xff)) return '.jpg';
  if (ascii(b, 0, 4) === 'GIF8') return '.gif';
  if (ascii(b, 0, 4) === 'RIFF') return ascii(b, 8, 12) === 'WEBP' ? '.webp' : '.wav';
  if (starts(b, 0x49, 0x49, 0x2a, 0x00) || starts(b, 0x4d, 0x4d, 0x00, 0x2a)) return '.tiff';
  if (ascii(b, 0, 2) === 'BM' && b.length > 26 && b[6] === 0 && b[7] === 0) return '.bmp';
  if (ascii(b, 4, 8) === 'ftyp') return /hei|mif1|avif/.test(ascii(b, 8, 12)) ? '.heic' : /M4A/.test(ascii(b, 8, 12)) ? '.m4a' : '.mp4';
  if (ascii(b, 0, 3) === 'ID3' || (b[0] === 0xff && (b[1]! & 0xe6) === 0xe2)) return '.mp3';
  if (starts(b, 0x1f, 0x8b)) return '.gz';
  if (starts(b, 0x78, 0x9f, 0x3e, 0x22)) return '.tnef';
  if (ascii(b, 257, 262) === 'ustar') return '.tar';
  return null;
}

/** Width and height of a picture, from its first bytes. Null when it is of another kind. */
export function pixels(b: Uint8Array): [number, number] | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const kind = kindByBytes(b);
  if (kind === '.png' && b.length > 24) return [v.getUint32(16), v.getUint32(20)];
  if (kind === '.gif' && b.length > 10) return [v.getUint16(6, true), v.getUint16(8, true)];
  if (kind === '.jpg') for (let at = 2; at + 9 < b.length && b[at] === 0xff; at += 2 + v.getUint16(at + 2)) {
    const mark = b[at + 1]!;
    if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) return [v.getUint16(at + 7), v.getUint16(at + 5)];
  }
  return null;
}

/** Bytes as text in whatever encoding they are, or null when they are no text at all. */
export function textOf(b: Uint8Array): string | null {
  if (starts(b, 0xff, 0xfe) || starts(b, 0xfe, 0xff)) return new TextDecoder(b[0] === 0xff ? 'utf-16le' : 'utf-16be').decode(b.subarray(2));
  const head = b.subarray(0, 8000);
  const zeros = head.filter((x) => x === 0).length;
  if (zeros) {
    // Every other byte zero is UTF-16 without its mark. Zeros anywhere else are no text.
    const odd = head.filter((x, i) => x === 0 && i % 2 === 1).length;
    if (odd > head.length * 0.4) return new TextDecoder('utf-16le').decode(b);
    if (zeros - odd > head.length * 0.4) return new TextDecoder('utf-16be').decode(b);
    return null;
  }
  if (head.filter((x) => x < 9 || (x > 13 && x < 27) || x === 127).length > head.length * 0.02) return null;
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { /* An older encoding. */ }
  // A cut-off last character is no reason to doubt the rest.
  const loose = new TextDecoder().decode(b);
  if ((loose.match(/\uFFFD/g)?.length ?? 0) <= 2) return loose;
  const high = b.reduce((n, x) => n + Number(x > 127), 0);
  try {
    const chinese = new TextDecoder('gb18030', { fatal: true }).decode(b);
    if ((chinese.match(/[\u4e00-\u9fff]/g)?.length ?? 0) * 2 > high * 0.8) return chinese;
  } catch { /* Not that. */ }
  return new TextDecoder('windows-1252').decode(b);
}

export async function unzip(bytes: Uint8Array, wanted: (name: string) => boolean = () => true): Promise<Record<string, Uint8Array>> {
  const { unzipSync } = await import('fflate');
  let total = 0;
  return unzipSync(bytes, { filter: (f) => {
    if (f.name.endsWith('/') || !wanted(f.name)) return false;
    total += f.originalSize;
    if (total > MAX_UNZIPPED) throw new Error(`it unpacks to more than ${MAX_UNZIPPED / 1e6} MB`);
    return true;
  } });
}

const ENTITY: Record<string, string> = { lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', amp: '&' };
export const unescapeXml = (s: string): string => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(lt|gt|quot|apos|nbsp|amp));/gi, (_, hex, dec, name) => (name ? ENTITY[(name as string).toLowerCase()]! : String.fromCodePoint(Math.min(0x10ffff, hex ? parseInt(hex as string, 16) : Number(dec)))));
/** The words of an XML text format: one line for each element that is a paragraph there. */
export const xmlText = (xml: string, paragraph: RegExp): string => unescapeXml(xml.replace(paragraph, '\n').replace(/<text:(?:s|tab)\b[^>]*>/g, ' ').replace(/<text:line-break\/>/g, '\n').replace(/<[^>]+>/g, '')).replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

/** Rich text, as old programs and some mail systems write it. Tables of fonts, colours and pictures are skipped. */
export function rtf(bytes: Uint8Array): string {
  const s = new TextDecoder('latin1').decode(bytes);
  const SKIP = /^(?:fonttbl|colortbl|stylesheet|info|pict|object|themedata|datastore|latentstyles|listtable|listoverridetable|rsidtbl|generator|xmlnstbl|header|footer|headerl|headerr|headerf|footerl|footerr|footerf|filetbl|revtbl|fldinst)$/;
  const codepage = /\\ansicpg(\d+)/.exec(s)?.[1];
  const decoder = (() => { try { return new TextDecoder(codepage === '936' ? 'gb18030' : codepage === '932' ? 'shift_jis' : codepage === '950' ? 'big5' : `windows-${codepage ?? '1252'}`); } catch { return new TextDecoder('windows-1252'); } })();
  let out = '';
  let held: number[] = [];
  const flush = () => { if (held.length) { out += decoder.decode(Uint8Array.from(held)); held = []; } };
  const stack: { skip: boolean; uc: number }[] = [];
  let now = { skip: false, uc: 1 };
  let ignore = 0;
  for (const m of s.matchAll(/\\([a-z]+)(-?\d+)? ?|\\'([0-9a-f]{2})|\\([^a-z])|([{}])|[\r\n]+|([^\\{}\r\n]+)/gi)) {
    const [, word, number, hex, sign, brace, plain] = m;
    if (hex && !now.skip) { if (ignore) ignore--; else held.push(parseInt(hex, 16)); continue; }
    flush();
    if (brace === '{') { stack.push(now); now = { ...now }; } else if (brace === '}') { now = stack.pop() ?? now; ignore = 0; } else if (sign === '*') now.skip = true;
    else if (word && SKIP.test(word)) now.skip = true;
    else if (now.skip) continue;
    else if (word === 'u') { out += String.fromCharCode((Number(number) + 65_536) % 65_536); ignore = now.uc; } else if (word === 'uc') now.uc = Number(number);
    else if (word === 'par' || word === 'line' || word === 'row' || word === 'sect' || word === 'page') out += '\n';
    else if (word === 'tab' || word === 'cell') out += '\t';
    else if (word && /^[lr]?(?:dbl)?quote$/.test(word)) out += word.includes('dbl') ? '"' : "'";
    else if (word === 'emdash' || word === 'endash' || word === 'bullet') out += word === 'bullet' ? '- ' : ' - ';
    else if (sign && /[\\{}~_]/.test(sign)) out += sign === '~' ? ' ' : sign === '_' ? '-' : sign;
    else if (plain) { out += plain.slice(ignore); ignore = Math.max(0, ignore - plain.length); }
  }
  flush();
  return out.replace(/\n{3,}/g, '\n\n').trim();
}

/** `winmail.dat`: how Outlook packs a mail and its files for others who also have Outlook. */
export function tnef(b: Uint8Array): { text: string; files: Inside[] } {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const files: Inside[] = [];
  let text = '';
  for (let at = 6; at + 9 <= b.length;) {
    const id = v.getUint32(at + 1, true);
    const size = v.getUint32(at + 5, true);
    const data = b.subarray(at + 9, at + 9 + size);
    const words = () => new TextDecoder('windows-1252').decode(data).replace(/\0+$/, '');
    if (id === 0x0002800c) text = words();
    else if (id === 0x00069002) files.push({ name: `file ${files.length + 1}`, bytes: new Uint8Array() });
    else if (id === 0x00018010 && files.length) files.at(-1)!.name = words();
    else if (id === 0x0006800f && files.length) files.at(-1)!.bytes = data.slice();
    at += 9 + size + 2;
  }
  return { text, files: files.filter((f) => f.bytes.length) };
}

export function untar(b: Uint8Array): Inside[] {
  const out: Inside[] = [];
  for (let at = 0; at + 512 <= b.length && b[at];) {
    const field = (from: number, size: number) => ascii(b, at + from, at + from + size).replace(/\0.*$/s, '');
    const size = parseInt(field(124, 12).trim(), 8) || 0;
    if (field(156, 1) === '0' || !field(156, 1)) out.push({ name: `${field(345, 155) && `${field(345, 155)}/`}${field(0, 100)}`, bytes: b.slice(at + 512, at + 512 + size) });
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return out;
}

/** A mailbox file: every message begins with a line that starts "From ". */
export function messages(b: Uint8Array): Uint8Array[] {
  const s = new TextDecoder('latin1').decode(b);
  const at = [...s.matchAll(/^From [^\n]*\d{4}[^\n]*\r?\n(?=[\w-]+:)/gm)];
  return at.map((m, i) => b.slice(m.index + m[0].length, at[i + 1]?.index ?? b.length));
}

export type Cell = string | number | null;
/**
 * Rows as lines that make sense alone: "Item: Crane; Price: 500". A search hit or a claim shows one row, and by then
 * the headings are far away. A sheet can hold several tables; each has its own headings.
 */
export function rows(sheet: Cell[][]): string {
  const out: string[] = [];
  let block: Cell[][] = [];
  const said = (c: Cell) => (c === null ? '' : oneLine(String(c)));
  const isNumber = (c: Cell) => typeof c === 'number' || (typeof c === 'string' && /^[^\p{L}]*\d[^\p{L}]*$|^\p{Sc}|^\d[\d,.]*\s?\p{L}{1,3}$|^\p{L}{0,3}\p{Sc}?\s?-?\d[\d,.]*%?$/u.test(c.trim()));
  let headings: string[] = [];
  const flush = () => {
    // Titles and remarks above a table stand alone in their row.
    while (block.length && block[0]!.filter((c) => said(c)).length === 1) { out.push(said(block.shift()!.find((c) => said(c))!)); }
    if (!block.length) return;
    const [first, ...rest] = block as [Cell[], ...Cell[][]];
    const filled = first.flatMap((c, i) => (said(c) ? [i] : []));
    const words = filled.every((i) => !isNumber(first[i]!));
    const typed = filled.some((i) => rest.length > 0 && rest.filter((r) => said(r[i] ?? null)).every((r) => isNumber(r[i]!)) && rest.some((r) => said(r[i] ?? null)));
    const isHead = words && rest.length > 0 && (typed || (!headings.length && filled.length > 2));
    if (isHead) headings = first.map(said);
    // What was below the last headings may go on after an empty row. Wider than those, it is something new.
    else if (filled.some((i) => !headings[i])) headings = [];
    if (isHead) out.push(`Columns: ${headings.filter(Boolean).join(', ')}`);
    for (const r of isHead ? rest : block) {
      const cells = r.flatMap((c, i) => (said(c) ? [[headings[i], said(c)] as const] : []));
      if (!cells.length) continue;
      // Two cells without headings are a name and its value: "Owner | Mei".
      out.push(headings.length ? cells.map(([h, c]) => (h && h !== c ? `${h}: ${c}` : c)).join('; ') : cells.length === 2 ? `${cells[0]![1].replace(/:$/, '')}: ${cells[1]![1]}` : cells.map(([, c]) => c).join(' | '));
    }
    out.push('');
  };
  for (const r of sheet) {
    if (r.some((c) => said(c))) block.push(r);
    else { flush(); block = []; }
  }
  flush();
  return out.join('\n').replace(/\n{2,}/g, '\n\n').trim();
}

/** Every sheet of a workbook, of any program that writes them, also the ones named for text: values as the sheet shows them. */
export async function workbook(bytes: Uint8Array): Promise<string> {
  const { read, utils } = await import('@e965/xlsx');
  const text = textOf(bytes);
  const comma = text !== null && !/^\s*</.test(text);
  const book = comma ? read(text, { type: 'string', raw: true }) : read(bytes, { cellDates: true, cellFormula: true, cellHTML: false, dense: true });
  return book.SheetNames.map((name, i) => {
    const sheet = book.Sheets[name];
    if (!sheet?.['!ref']) return '';
    // Blank rows are kept, since they part one table from the next. A sheet that claims a million empty columns is cut to what is there.
    const cells = utils.sheet_to_json<(string | number | boolean | Date | null)[]>(sheet, { header: 1, raw: true, defval: null, blankrows: true });
    const shown = utils.sheet_to_json<(string | null)[]>(sheet, { header: 1, raw: false, defval: null, blankrows: true });
    const table = cells.map((r, y) => r.map((c, x): Cell => {
      if (c instanceof Date) return c.toISOString().replace(/T00:00:00\.000Z$/, '').replace(/T(\d\d:\d\d).*$/, ' $1');
      const as = shown[y]?.[x];
      // A number keeps its sign, as in "S$1,200" or "25%". One the program shows as "####" or in short is given in full.
      return typeof c === 'number' ? (as && /[^\d.,\s-]/.test(as) && !/#|E[+-]/.test(as) ? as.trim() : Number(c.toPrecision(15))) : typeof c === 'boolean' ? (c ? 'yes' : 'no') : c;
    }));
    // SheetJS never evaluates formulae. Keep coordinates so cached values can be checked.
    const formulas: string[] = [];
    if (!comma) {
      const dense = sheet['!data'] as ({ f?: string } | undefined)[][] | undefined;
      dense?.forEach((row, r) => row?.forEach((cell, c) => {
        if (cell?.f) formulas.push(utils.encode_cell({ r, c }) + ' =' + oneLine(cell.f));
      }));
    }
    const body = [rows(table), formulas.length ? 'Formulas (values are cached)\n' + formulas.join('\n') : ''].filter(Boolean).join('\n\n');
    const hidden = book.Workbook?.Sheets?.[i]?.Hidden ? ' (hidden)' : '';
    return !body ? '' : comma ? body : `# Sheet: ${name}${hidden}\n\n${body}`;
  }).filter(Boolean).join('\n\n');
}

/** The files inside a file of the old Office kind. The library has no types for this part. */
interface Ole { read(bytes: Uint8Array, how: { type: 'buffer' }): { FullPaths: string[] }; find(file: { FullPaths: string[] }, name: string): { content?: ArrayLike<number> } | null }
const ole = async (): Promise<Ole> => (await import('@e965/xlsx') as unknown as { CFB: Ole }).CFB;

/** What is typed on the slides of an old PowerPoint file: its text records, in the order they stand. */
export async function oldSlides(bytes: Uint8Array): Promise<string> {
  const files = await ole();
  const stream = files.find(files.read(bytes, { type: 'buffer' }), 'PowerPoint Document')?.content;
  if (!stream) return '';
  const b = Uint8Array.from(stream);
  const v = new DataView(b.buffer);
  const out: string[] = [];
  const walk = (from: number, to: number) => {
    for (let at = from; at + 8 <= to;) {
      const [head, type, size] = [v.getUint16(at, true), v.getUint16(at + 2, true), v.getUint32(at + 4, true)];
      const end = Math.min(to, at + 8 + size);
      if ((head & 0xf) === 0xf) walk(at + 8, end);
      else if (type === 0x0fa0) out.push(new TextDecoder('utf-16le').decode(b.subarray(at + 8, end)));
      else if (type === 0x0fa8) out.push(new TextDecoder('latin1').decode(b.subarray(at + 8, end)));
      at = end > at ? end : to;
    }
  };
  walk(0, b.length);
  return [...new Set(out.map((t) => t.replace(/[\r\v]/g, '\n').trim()))].filter((t) => t && !t.startsWith('Click to edit Master') && t !== '*').join('\n\n');
}
/** When a file was last saved, as the program that saved it wrote into it. */
export async function savedAt(bytes: Uint8Array, ending: string): Promise<Date | null> {
  const saved = await stamp(bytes, ending);
  // A widely used library puts this one into every document it makes.
  return !saved || Number.isNaN(saved.getTime()) || saved.toISOString().startsWith('2013-12-23T23:15:00') ? null : saved;
}
async function stamp(bytes: Uint8Array, ending: string): Promise<Date | null> {
  const start = new TextDecoder('latin1').decode(bytes.subarray(0, 4));
  if (start.startsWith('PK') && ending !== '.zip') {
    const files = await unzip(bytes, (n) => n === 'docProps/core.xml' || n === 'meta.xml');
    const said = /<(?:dcterms:modified|dc:date)\b[^>]*>([^<]+)</.exec(Object.values(files).map((f) => new TextDecoder().decode(f)).join('\n'))?.[1]?.trim();
    return said ? new Date(/(?:Z|[+-]\d\d:\d\d)$/.test(said) || said.length <= 10 ? said : `${said}Z`) : null;
  }
  if (ending === '.pdf') {
    const text = new TextDecoder('latin1').decode(bytes);
    const at = (['ModDate', 'CreationDate'] as const).flatMap((k) => new RegExp(`/${k}\\s*\\(D:(\\d{4})(\\d\\d)(\\d\\d)`).exec(text) ?? []);
    return at.length ? new Date(`${at[1]}-${at[2]}-${at[3]}`) : null;
  }
  if (/^\.(?:jpe?g|tiff?|heic)$/.test(ending)) {
    const at = /(\d{4}):(\d\d):(\d\d) \d\d:\d\d:\d\d/.exec(new TextDecoder('latin1').decode(bytes.subarray(0, 131_072)));
    return at && new Date(`${at[1]}-${at[2]}-${at[3]}`);
  }
  if (!start.startsWith('\u00d0\u00cf\u0011\u00e0')) return null;
  // A table of numbered properties: 13 is when it was last saved, counted from the year 1601.
  const files = await ole();
  const stream = files.find(files.read(bytes, { type: 'buffer' }), '\u0005SummaryInformation')?.content;
  if (!stream || stream.length < 56) return null;
  const v = new DataView(Uint8Array.from(stream).buffer);
  const table = v.getUint32(44, true);
  for (let i = 0; i < Math.min(100, v.getUint32(table + 4, true)); i++) if (v.getUint32(table + 8 + i * 8, true) === 13) {
    const ms = Number(v.getBigUint64(table + v.getUint32(table + 12 + i * 8, true) + 4, true) / 10_000n) - 11_644_473_600_000;
    return new Date(ms);
  }
  return null;
}
/** The names of the streams in a file of the old Office kind say which program wrote it. */
export async function oleKind(bytes: Uint8Array): Promise<string> {
  const files = await ole();
  const names = files.read(bytes, { type: 'buffer' }).FullPaths.join('\n');
  if (/EncryptedPackage/.test(names)) throw new Error('it is protected by a password');
  return /WordDocument/.test(names) ? '.doc' : /PowerPoint Document/.test(names) ? '.ppt' : /\/(?:Workbook|Book)$/m.test(names) ? '.xls' : /__properties_version1/.test(names) ? '.msg' : 'ole';
}
