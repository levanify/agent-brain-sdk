/** Quick offline OCR diagnostic using the five real picture inputs from evals/messy/make.py. */
import { readFile } from 'node:fs/promises';
import { localOcr, readFileAs } from '../../src/index.js';
import { pixels } from '../../src/rules/formats.js';

const parser = localOcr('eng');
if (!await parser.ready()) throw new Error('Install Tesseract 5 with English data');
const get = (name: string) => readFile(new URL('../data/messy/' + name, import.meta.url));
const inline = (await readFileAs('picture.eml', await get('picture.eml'))).inside[0]!;
const photo = await get('photo.jpg');
const cases = [
  ['photo.jpg', photo, 'ZEBRA08'],
  ['scan.tiff', await get('scan.tiff'), 'ZEBRA09'],
  ['shot.webp', await get('shot.webp'), 'ZEBRA10'],
  ['turned.png', await get('turned.png'), 'ZEBRA11'],
  [inline.name, inline.bytes, 'ZEBRA29'],
] as const;
const results = [];
for (const [name, bytes, target] of cases) {
  const { text, missing } = await parser.parse(name, bytes);
  results.push({ name, target, exact: text.includes(target), warned: Boolean(missing), text });
}

// Put the same JPEG in an image-only page to exercise the rasterizer as well.
const [w, h] = pixels(photo)!;
const page = 'q ' + w + ' 0 0 ' + h + ' 0 0 cm /P Do Q';
const objects = [
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + w + ' ' + h + '] /Resources << /XObject << /P 4 0 R >> >> /Contents 5 0 R >>',
  '<< /Type /XObject /Subtype /Image /Width ' + w + ' /Height ' + h +
    ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + photo.length + ' >>\nstream\n' + photo.toString('latin1') + '\nendstream',
  '<< /Length ' + page.length + ' >>\nstream\n' + page + '\nendstream',
];
let pdf = '%PDF-1.4\n';
let offsets = 'xref\n0 6\n0000000000 65535 f \n';
for (const [i, content] of objects.entries()) {
  offsets += String(pdf.length).padStart(10, '0') + ' 00000 n \n';
  pdf += (i + 1) + ' 0 obj\n' + content + '\nendobj\n';
}
pdf += offsets + 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + pdf.length + '\n%%EOF\n';
const scan = await parser.parse('page.pdf', Buffer.from(pdf, 'latin1'));
if (!scan.text.includes('4415')) throw new Error('Missing scan reading');
console.log(JSON.stringify({ results, pdf: scan }, null, 2));
