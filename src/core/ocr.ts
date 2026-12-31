/** Optional offline document parser. No shell, paths or command flags from documents. */
import { FileUnreadable, ParserUnavailable, type DocParser, type DocParserFailure, type Parsed } from '@agent-doc-parser/client/effect';
import { Effect, Result, Schema } from 'effect';
import { kindByBytes, pixels } from '../rules/formats.js';
import { runProgram } from './program.js';

type Command = 'tesseract' | 'pdftoppm' | 'convert';
/** What reads files that need eyes: the service, or this. */
export type Parser = DocParser['Service'];
export class UnknownLanguage extends Schema.TaggedError<UnknownLanguage, { readonly brand: unique symbol }>()('UnknownLanguage', { message: Schema.String }) {}
const unreadable = (message: string) => new FileUnreadable({ message });
const supported = /\.(png|jpe?g|webp|tiff?|bmp|pdf)$/i;

const pipe = Effect.fn('ocr.pipe')(function* (command: Command, args: string[], bytes: Uint8Array) {
  const { code, out, tooMuch } = yield* runProgram(command, args, { input: bytes, milliseconds: 25_000, most: command === 'tesseract' ? 4_000_000 : 32_000_000, kill: true })
    .pipe(Effect.catchTag('NotStarted', () => Effect.fail(new ParserUnavailable({ message: 'Cannot start ' + command }))));
  if (code !== 0 || tooMuch) return yield* unreadable(command + ' failed or exceeded the OCR limits');
  return out;
});

const recognize = Effect.fn('ocr.recognize')(function* (bytes: Uint8Array, language: string) {
  const tsv = yield* pipe('tesseract', ['stdin', 'stdout', '-l', language, '--psm', '3', '-c', 'tessedit_create_tsv=1'], bytes);
  const lines: string[] = [];
  let total = 0, count = 0, low = false;
  for (const row of new TextDecoder().decode(tsv).split('\n')) {
    const values = row.split('\t');
    const word = values[11]?.trim();
    if (values[0] !== '5' || !word) continue;
    if (values[5] === '1' || !lines.length) lines.push(word);
    else lines[lines.length - 1] += ' ' + word;
    const confidence = Number(values[10]);
    // A single uncertain glyph changes an invoice number. Never guess a correction.
    low ||= confidence < 60 || (confidence < 90 && /\p{Letter}/u.test(word) && /\p{Number}/u.test(word));
    total += confidence;
    count++;
  }
  return { text: lines.join('\n'), score: total / (count || 1), low };
});

interface Pages { pages: string[]; warnings: string[] }
const pdf = Effect.fn('ocr.pdf')(function* (bytes: Uint8Array, language: string) {
  const { text } = yield* Effect.tryPromise({ try: () => import('unpdf').then(({ extractText }) => extractText(new Uint8Array(bytes), { mergePages: false })), catch: () => unreadable('Invalid or protected PDF') });
  const read: Pages = { pages: [], warnings: [] };
  let scanned = 0;
  for (const [index, page] of text.entries()) {
    if (page.trim()) { read.pages.push(page.trim()); continue; }
    const n = String(index + 1);
    if (++scanned > 24) { read.pages.push(''); continue; }
    const image = yield* pipe('pdftoppm', ['-f', n, '-l', n, '-singlefile', '-scale-to', '2400', '-png', '-'], bytes);
    const result = yield* recognize(image, language);
    if (!result.text || result.low) read.warnings.push('Verify OCR on page ' + n);
    read.pages.push(result.text);
  }
  if (scanned > 24) read.warnings.push(String(scanned - 24) + ' pages exceed the scan budget');
  return read;
});

const picture = Effect.fn('ocr.picture')(function* (bytes: Uint8Array, kind: string, language: string) {
  let best = yield* recognize(bytes, language);
  if (kind === '.png' || kind === '.jpg' || kind === '.webp') {
    const rotations = best.score < 65 ? [90, 270, 180] : best.low ? [0] : [];
    for (const angle of rotations) {
      const turned = yield* Effect.result(pipe('convert', ['-limit', 'memory', '96MiB', '-limit', 'disk', '0',
        kind.slice(1) + ':-', '-rotate', String(angle), '-resize', '200%', '-resize', '2400x2400>', 'png:-'], bytes));
      // What was read of it as it stands is worth keeping.
      if (Result.isFailure(turned) && best.text) break;
      const attempt = yield* recognize(yield* Effect.fromResult(turned), language);
      if (attempt.score > best.score) best = attempt;
      if (best.score >= 85) break;
    }
  }
  const read: Pages = { pages: [best.text], warnings: best.low ? ['Verify low confidence OCR against the image'] : [] };
  return read;
});

/** Requires Tesseract and its language packs. Poppler rasterizes scanned PDF pages.
 * ImageMagick retries small or sideways images. Cap the total work per file. */
export function localOcr(language = 'eng'): Result.Result<Parser, UnknownLanguage> {
  if (!/^[a-zA-Z0-9_]{1,24}(?:\+[a-zA-Z0-9_]{1,24}){0,3}$/.test(language))
    return Result.fail(new UnknownLanguage({ message: 'Use Tesseract language codes such as eng or eng+fra' }));
  const parse: (name: string, bytes: Uint8Array) => Effect.Effect<Parsed, DocParserFailure> = Effect.fn('ocr.parse')(function* (_name, bytes) {
    if (bytes.length > 32_000_000) return yield* unreadable('File exceeds 32 MB local OCR limit');
    const kind = kindByBytes(bytes);
    if (!kind || !supported.test(kind)) return yield* unreadable('Unsupported image signature');
    const [width, height] = pixels(bytes) ?? [0, 0];
    if (width * height > 30_000_000) return yield* unreadable('Image exceeds 30 megapixels');
    const { pages, warnings } = yield* (kind === '.pdf' ? pdf(bytes, language) : picture(bytes, kind, language));
    return { text: pages.join('\n\n'), pages, missing: warnings.join('. ') || null };
  });
  return Result.succeed({
    reads: (name) => supported.test(name), parse,
    ready: pipe('tesseract', ['--list-langs'], new Uint8Array()).pipe(Effect.match({
      onSuccess: (out) => { const has = new TextDecoder().decode(out).split(/\s+/); return language.split('+').every((l) => has.includes(l)); }, onFailure: () => false })),
  });
}
