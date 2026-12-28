import { expect, it } from 'vitest';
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
