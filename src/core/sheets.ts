/** Workbooks, and files of the old Office kind. The library for them is large, so it is loaded with the first one. */
import { Effect } from 'effect';
import { momentOf } from '../rules/dates.js';
import { rows, textOf, Unreadable, unreadable, unzip, type Cell } from '../rules/formats.js';
import { oneLine } from '../rules/text.js';

const library = Effect.tryPromise({ try: () => import('@e965/xlsx'), catch: unreadable });
/** Files break libraries in ways of their own. */
const attempt = <T>(work: () => T) => Effect.try({ try: work, catch: unreadable });

/** Every sheet of a workbook, of any program that writes them, also the ones named for text: values as the sheet shows them. */
export const workbook = Effect.fn('sheets.workbook')(function* (bytes: Uint8Array) {
  const { read, utils } = yield* library;
  const text = textOf(bytes);
  const comma = text !== null && !/^\s*</.test(text);
  const book = yield* attempt(() => (comma ? read(text, { type: 'string', raw: true }) : read(bytes, { cellDates: true, cellFormula: true, cellHTML: false, dense: true })));
  return yield* attempt(() => book.SheetNames.map((name, i) => {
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
  }).filter(Boolean).join('\n\n'));
});

/** The files inside a file of the old Office kind. The library has no types for this part. */
interface Ole { read(bytes: Uint8Array, how: { type: 'buffer' }): { FullPaths: string[] }; find(file: { FullPaths: string[] }, name: string): { content?: ArrayLike<number> } | null }
const opened = Effect.fnUntraced(function* (bytes: Uint8Array) {
  // Its own types say nothing about this part.
  const CFB = (yield* library).CFB as Ole;
  const file = yield* attempt(() => CFB.read(bytes, { type: 'buffer' }));
  return { names: file.FullPaths, stream: (name: string) => CFB.find(file, name)?.content };
});

/** What is typed on the slides of an old PowerPoint file: its text records, in the order they stand. */
export const oldSlides = Effect.fn('sheets.oldSlides')(function* (bytes: Uint8Array) {
  const stream = (yield* opened(bytes)).stream('PowerPoint Document');
  return stream ? yield* attempt(() => textOfSlides(stream)) : '';
});
function textOfSlides(stream: ArrayLike<number>): string {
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
export const savedAt = Effect.fn('sheets.savedAt')(function* (bytes: Uint8Array, ending: string) {
  const saved = yield* stamp(bytes, ending);
  // A widely used library puts this one into every document it makes.
  return !saved || Number.isNaN(saved.getTime()) || saved.toISOString().startsWith('2013-12-23T23:15:00') ? null : saved;
});
const stamp = Effect.fn('sheets.stamp')(function* (bytes: Uint8Array, ending: string) {
  const start = new TextDecoder('latin1').decode(bytes.subarray(0, 4));
  if (start.startsWith('PK') && ending !== '.zip') {
    const files = yield* Effect.fromResult(unzip(bytes, (n) => n === 'docProps/core.xml' || n === 'meta.xml'));
    const said = /<(?:dcterms:modified|dc:date)\b[^>]*>([^<]+)</.exec(Object.values(files).map((f) => new TextDecoder().decode(f)).join('\n'))?.[1]?.trim();
    return said ? momentOf(/(?:Z|[+-]\d\d:\d\d)$/.test(said) || said.length <= 10 ? said : `${said}Z`) : null;
  }
  if (ending === '.pdf') {
    const text = new TextDecoder('latin1').decode(bytes);
    const at = (['ModDate', 'CreationDate'] as const).flatMap((k) => new RegExp(`/${k}\\s*\\(D:(\\d{4})(\\d\\d)(\\d\\d)`).exec(text) ?? []);
    return at.length ? momentOf(`${at[1]}-${at[2]}-${at[3]}`) : null;
  }
  if (/^\.(?:jpe?g|tiff?|heic)$/.test(ending)) {
    const at = /(\d{4}):(\d\d):(\d\d) \d\d:\d\d:\d\d/.exec(new TextDecoder('latin1').decode(bytes.subarray(0, 131_072)));
    return at && momentOf(`${at[1]}-${at[2]}-${at[3]}`);
  }
  if (!start.startsWith('\u00d0\u00cf\u0011\u00e0')) return null;
  // A table of numbered properties: 13 is when it was last saved, counted from the year 1601.
  const stream = (yield* opened(bytes)).stream('\u0005SummaryInformation');
  return !stream || stream.length < 56 ? null : yield* attempt(() => lastSaved(stream));
});
function lastSaved(stream: ArrayLike<number>): Date | null {
  const v = new DataView(Uint8Array.from(stream).buffer);
  const table = v.getUint32(44, true);
  for (let i = 0; i < Math.min(100, v.getUint32(table + 4, true)); i++) if (v.getUint32(table + 8 + i * 8, true) === 13) {
    const ms = Number(v.getBigUint64(table + v.getUint32(table + 12 + i * 8, true) + 4, true) / 10_000n) - 11_644_473_600_000;
    return momentOf(ms);
  }
  return null;
}
/** The names of the streams in a file of the old Office kind say which program wrote it. */
export const oleKind = Effect.fn('sheets.oleKind')(function* (bytes: Uint8Array) {
  const names = (yield* opened(bytes)).names.join('\n');
  if (/EncryptedPackage/.test(names)) return yield* new Unreadable({ message: 'it is protected by a password' });
  return /WordDocument/.test(names) ? '.doc' : /PowerPoint Document/.test(names) ? '.ppt' : /\/(?:Workbook|Book)$/m.test(names) ? '.xls' : /__properties_version1/.test(names) ? '.msg' : 'ole';
});
