/** Optional offline document parser. No shell, paths or command flags from documents. */
import { spawn } from 'node:child_process';
import { DocParserError, type DocParser } from '@agent-doc-parser/client';
import { kindByBytes, pixels } from './formats.js';

type Command = 'tesseract' | 'pdftoppm' | 'convert';
const unreadable = (message: string) => new DocParserError('unreadable', message);
const supported = /\.(png|jpe?g|webp|tiff?|bmp|pdf)$/i;

function pipe(command: Command, args: string[], bytes: Uint8Array, signal?: AbortSignal): Promise<Buffer> {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { signal, timeout: 25_000, killSignal: 'SIGKILL', stdio: ['pipe', 'pipe', 'ignore'] });
    const chunks: Buffer[] = [];
    const limit = command === 'tesseract' ? 4_000_000 : 32_000_000;
    let size = 0;
    child.on('error', () => reject(signal?.reason ?? new DocParserError('unavailable', 'Cannot start ' + command)));
    child.stdout.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size <= limit) chunks.push(chunk);
      else child.kill('SIGKILL');
    });
    child.on('close', code => {
      if (code === 0 && size <= limit) resolve(Buffer.concat(chunks));
      else reject(unreadable(command + ' failed or exceeded the OCR limits'));
    });
    // An early exit with a bad input can close stdin before the write finishes.
    child.stdin.on('error', () => child.kill());
    child.stdin.end(bytes);
  });
}

async function recognize(bytes: Uint8Array, language: string, signal?: AbortSignal) {
  const tsv = await pipe('tesseract', ['stdin', 'stdout', '-l', language, '--psm', '3', '-c', 'tessedit_create_tsv=1'], bytes, signal);
  const lines: string[] = [];
  let total = 0, count = 0, low = false;
  for (const row of tsv.toString('utf8').split('\n')) {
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
}

/** Requires Tesseract and its language packs. Poppler rasterizes scanned PDF pages.
 * ImageMagick retries small or sideways images. Cap the total work per file. */
export function localOcr(language = 'eng'): DocParser {
  if (!/^[a-zA-Z0-9_]{1,24}(?:\+[a-zA-Z0-9_]{1,24}){0,3}$/.test(language))
    throw new Error('Use Tesseract language codes such as eng or eng+fra');
  return {
    reads: name => supported.test(name),
    async ready() {
      return pipe('tesseract', ['--list-langs'], new Uint8Array()).then(
        b => language.split('+').every(l => b.toString().split(/\s+/).includes(l)), () => false);
    },
    async parse(_name, bytes, signal) {
      if (bytes.length > 32_000_000) throw unreadable('File exceeds 32 MB local OCR limit');
      const kind = kindByBytes(bytes);
      if (!kind || !supported.test(kind)) throw unreadable('Unsupported image signature');
      const [width, height] = pixels(bytes) ?? [0, 0];
      if (width * height > 30_000_000) throw unreadable('Image exceeds 30 megapixels');
      const pages: string[] = [];
      const warnings: string[] = [];
      if (kind === '.pdf') {
        const { extractText } = await import('unpdf');
        const { text } = await extractText(new Uint8Array(bytes), { mergePages: false })
          .catch(() => { throw unreadable('Invalid or protected PDF'); });
        let scanned = 0;
        for (const [index, page] of text.entries()) {
          signal?.throwIfAborted();
          if (page.trim()) { pages.push(page.trim()); continue; }
          const n = String(index + 1);
          if (++scanned > 24) { pages.push(''); continue; }
          const image = await pipe('pdftoppm', ['-f', n, '-l', n, '-singlefile', '-scale-to', '2400', '-png', '-'], bytes, signal);
          const result = await recognize(image, language, signal);
          if (!result.text || result.low) warnings.push('Verify OCR on page ' + n);
          pages.push(result.text);
        }
        if (scanned > 24) warnings.push(String(scanned - 24) + ' pages exceed the scan budget');
      } else {
        let best = await recognize(bytes, language, signal);
        if (kind === '.png' || kind === '.jpg' || kind === '.webp') {
          const rotations = best.score < 65 ? [90, 270, 180] : best.low ? [0] : [];
          for (const angle of rotations) {
            const image = await pipe('convert', ['-limit', 'memory', '96MiB', '-limit', 'disk', '0',
              kind.slice(1) + ':-', '-rotate', String(angle), '-resize', '200%', '-resize', '2400x2400>', 'png:-'], bytes, signal)
              .catch(e => { if (signal?.aborted || !best.text) throw e; return null; });
            if (!image) break;
            const attempt = await recognize(image, language, signal);
            if (attempt.score > best.score) best = attempt;
            if (best.score >= 85) break;
          }
        }
        if (best.low) warnings.push('Verify low confidence OCR against the image');
        pages.push(best.text);
      }
      return { text: pages.join('\n\n'), pages, missing: warnings.join('. ') || null };
    },
  };
}
