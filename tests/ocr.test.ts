import { chmod, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { localOcr } from '../src/index.js';

it('rejects unsafe language names, invalid input and oversized dimensions before invoking OCR', async () => {
  expect(() => localOcr('eng --psm 7')).toThrow(/language/);
  const local = localOcr('eng+fra');
  expect(local.reads('sheet.xls')).toBe(false);
  expect(local.reads('scan.PDF')).toBe(true);
  await expect(local.parse('scan.png', Buffer.from('a file name'))).rejects.toMatchObject({ code: 'unreadable' });
  const huge = Buffer.alloc(32);
  huge.set([0x89, 0x50, 0x4e, 0x47]);
  huge.writeUInt32BE(99999, 16);
  huge.writeUInt32BE(99999, 20);
  await expect(local.parse('scan.png', huge)).rejects.toThrow(/megapixels/);
});

it('reads a picture with the program on this computer, and says which words are not sure', async () => {
  // Stands in for Tesseract: it takes the picture, and prints a line for each word as Tesseract does.
  const folder = await mkdtemp(join(tmpdir(), 'brain-ocr-'));
  const word = (n: number, sure: number, text: string) => ['5', '1', '1', '1', '1', String(n), '0', '0', '9', '9', String(sure), text].join('\\t');
  await writeFile(join(folder, 'tesseract'), `#!/bin/sh\nif [ "$1" = --list-langs ]; then echo eng; exit; fi\ncat > /dev/null\nprintf '${word(1, 96, 'Invoice')}\\n${word(2, 80, 'INV-7O1')}\\n'\n`);
  await chmod(join(folder, 'tesseract'), 0o755);
  vi.stubEnv('PATH', `${folder}:/bin:/usr/bin`);
  try {
    expect([await localOcr('eng').ready(), await localOcr('fra').ready()]).toEqual([true, false]);
    const bmp = Buffer.alloc(64);
    bmp.write('BM');
    expect(await localOcr().parse('scan.bmp', bmp)).toEqual({ text: 'Invoice INV-7O1', pages: ['Invoice INV-7O1'], missing: 'Verify low confidence OCR against the image' });
  } finally { vi.unstubAllEnvs(); }
});
