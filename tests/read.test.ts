import { utils, write } from '@e965/xlsx';
import { readFile } from 'node:fs/promises';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { mailKey } from '../src/core/feed.js';
import { readFileAs } from '../src/core/read.js';

const corpus = (f: string) => readFile(new URL(`../evals/corpus/${f}`, import.meta.url));
const bytes = (s: string) => strToU8(s);

describe('reading files', () => {
  it('shows a formula and its cell independently from its cached value', async () => {
    const wb = utils.book_new();
    const ws = utils.aoa_to_sheet([['Forecast', 'Actual', 'Miss'], [8, 3, 5]]);
    ws.C2 = { v: 5, t: 'n', f: 'A2-B2' };
    utils.book_append_sheet(wb, ws, 'Audit');
    const result = await readFileAs('audit.xlsx', new Uint8Array(write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer));
    expect(result.text).toContain('Miss: 5');
    expect(result.text).toContain('C2 =A2-B2');
  });
  it('reads an email, keyed by its message id', async () => {
    const m = await readFileAs('x/01-kestrel-intro.eml', await corpus('01-kestrel-intro.eml'));
    expect(m).toMatchObject({ kind: 'email', key: 'mail:k1@kestrel-robotics.example', title: 'Kestrel Robotics intro', author: 'Priya Nair <priya@kestrel-robotics.example>' });
    expect((m.at as Date).toISOString()).toBe('2026-01-12T01:14:00.000Z');
    expect(m.text).toContain('US$18 million');
    expect(mailKey(' <k1@kestrel-robotics.example> ')).toBe(m.key);
  });
  it('reads a meeting transcript with its speakers', async () => {
    const m = await readFileAs('03-lantern-kickoff.vtt', await corpus('03-lantern-kickoff.vtt'));
    expect(m).toMatchObject({ kind: 'meeting', title: 'Project Lantern kickoff', people: ['Mei Lin Tan', 'Arjun Rao', 'Daniel Wong', 'Sofia Marquez'] });
    expect((m.at as Date).toISOString().slice(0, 10)).toBe('2026-01-19');
    expect(m.text).toContain('Arjun Rao: I will lead it day to day.');
    expect(m.text).not.toContain('-->');
  });
  it('reads "Name: words" transcripts and joins one speaker\'s lines', async () => {
    const m = await readFileAs('a.srt', bytes('1\n00:00:01,000 --> 00:00:02,000\nAnn: Hello\n\n2\n00:00:02,000 --> 00:00:03,000\nAnn: again\n'));
    expect(m.text).toBe('Ann: Hello again');
  });
  it('takes title, author and date from a document', async () => {
    const m = await readFileAs('07-lantern-weekly-mar.md', await corpus('07-lantern-weekly-mar.md'));
    expect(m.title).toBe('Lantern weekly, 9 March 2026');
    expect((m.at as Date).toISOString().slice(0, 10)).toBe('2026-03-09');
    expect(await readFileAs('05.md', await corpus('05-vendor-dd-kestrel.md'))).toMatchObject({ author: 'Arjun Rao' });
  });
  it('reads HTML without its scripts, and marks it as from the web', async () => {
    const m = await readFileAs('p.html', bytes('<html><head><title>News</title><script>evil()</script></head><body><h1>Hi</h1><p>Body</p></body></html>'));
    expect(m).toMatchObject({ kind: 'web', title: 'News' });
    expect(m.text).toBe('# Hi\n\nBody');
  });
  it('keeps each row of a table in HTML on one line, and takes a table that only lays out a page as text', async () => {
    const table = await readFileAs('p.html', bytes('<p>Hello</p><table><thead><tr><th>Part</th><th>Qty</th></tr></thead><tbody><tr><td><p>Winch</p><p>new</p></td><td>4</td></tr><tr><td>Hook</td><td></td></tr></tbody></table><p>Bye</p>'));
    expect(table.text).toBe('Hello\n\nPart | Qty\nWinch new | 4\nHook |\n\nBye');
    const page = await readFileAs('p.html', bytes(`<table><tr><td><table><tr><td><p>Dear Mei,</p><p>${'The crane is late. '.repeat(20)}</p></td></tr></table></td><td><blockquote>old</blockquote></td></tr></table>`));
    expect(page.text).toMatch(/^Dear Mei,\n\nThe crane is late\.[^|]*\n\n> old$/);
  });
  it('reads Word', async () => {
    const doc = zipSync({
      '[Content_Types].xml': bytes('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
      '_rels/.rels': bytes('<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
      'word/header1.xml': bytes('<w:hdr><w:p><w:r><w:t>Kestrel </w:t></w:r><w:r><w:t>Pte Ltd</w:t></w:r></w:p></w:hdr>'), 'word/header2.xml': bytes('<w:hdr><w:p><w:r><w:t>Kestrel Pte Ltd</w:t></w:r></w:p></w:hdr>'),
      'word/footer1.xml': bytes('<w:ftr><w:p><w:r><w:t>1</w:t></w:r></w:p></w:ftr>'), 'word/comments.xml': bytes('<w:comments><w:comment w:author="Mei"><w:p><w:r><w:t>Too much?</w:t></w:r></w:p></w:comment></w:comments>'),
      'word/document.xml': bytes('<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Budget is S$2m.</w:t></w:r></w:p></w:body></w:document>'),
    });
    expect((await readFileAs('budget-note.docx', doc))).toMatchObject({ title: 'budget note', text: 'Budget is S$2m.\n\nOn every page: Kestrel Pte Ltd\n\nComment by Mei: Too much?' });
  });
  it('reads slides in order, with notes', async () => {
    const slide = (t: string) => bytes(`<p:sld><a:p><a:r><a:t>${t}</a:t></a:r></a:p></p:sld>`);
    const deck = zipSync({ 'ppt/slides/slide10.xml': slide('Last'), 'ppt/slides/slide2.xml': slide('R&amp;D'), 'ppt/notesSlides/notesSlide2.xml': slide('Say hello') });
    expect((await readFileAs('deck.pptx', deck)).text).toBe('## Slide 2\n\nR&D\n\nNotes: Say hello\n\n## Slide 10\n\nLast');
  });
  it('reads PDF', async () => {
    const stream = 'BT /F1 12 Tf 20 100 Td (Quay crane report) Tj ET';
    const objects = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>', `<</Length ${stream.length}>>stream\n${stream}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
    let out = '%PDF-1.4\n';
    const at = objects.map((o, i) => { const pos = out.length; out += `${i + 1} 0 obj${o}endobj\n`; return pos; });
    const xref = out.length;
    out += `xref\n0 6\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;
    expect((await readFileAs('r.pdf', bytes(out))).text).toBe('## Page 1\n\nQuay crane report');
    // What Node reads from disk is a Buffer, whose slice() is no copy: the reader empties what it is given, and the original was gone.
    const buffer = Buffer.from(Uint8Array.from(bytes(out)).buffer);
    await readFileAs('r.pdf', buffer);
    expect(buffer.length).toBe(bytes(out).length);
  });
  it('keeps what it cannot read, and says plainly why it has no text', async () => {
    expect(await readFileAs('a.md', bytes('  '))).toMatchObject({ text: '', unread: 'It holds no text.' });
    expect(await readFileAs('a.md', bytes(''))).toMatchObject({ unread: 'The file is empty.' });
    expect((await readFileAs('a.docx', new Uint8Array([0x50, 0x4b, 3, 4, 1, 2, 3])))).toMatchObject({ text: '', unread: expect.stringMatching(/could not be read/) as string });
    expect(await readFileAs('setup.exe', new Uint8Array([0x4d, 0x5a, 0, 0, 1, 0, 0, 0, 2]))).toMatchObject({ title: 'setup.exe', unread: 'Nothing here can read ".exe" files.' });
  });
  it('takes a date for a day only if it can be read one way, wherever the server is', async () => {
    const at = async (date: string) => [(await readFileAs('a.md', bytes(`# Lease\n\nDate: ${date}\n\nThe rent is 5,000.`))).at, (await readFileAs('b.vtt', bytes(`WEBVTT\n\nNOTE\ndate: ${date}\n\n00:01.000 --> 00:02.000\nMei: Hello.`))).at].map((d) => (d as Date | undefined)?.toISOString());
    expect(await at('02/03/2026')).toEqual([undefined, undefined]);
    expect(await at('2 March 2026')).toEqual(['2026-03-02T00:00:00.000Z', '2026-03-02T00:00:00.000Z']);
    expect(await at('2026-03-02T09:30:00+08:00')).toEqual(['2026-03-02T01:30:00.000Z', '2026-03-02T01:30:00.000Z']);
    expect(await at('2 March 2026 09:30')).toEqual(['2026-03-02T09:30:00.000Z', '2026-03-02T09:30:00.000Z']);
  });
  it('does not take a packed website for a document of an office', async () => {
    const packed = zipSync({ 'index.html': bytes('<html><title>Lantern</title><body><p>The gate opens at nine.</p></body></html>') });
    const read = await readFileAs('site.docx', packed);
    expect(read.unread ?? read.text).not.toMatch(/could not be read/);
    expect(JSON.stringify(read.inside?.map((f) => f.name))).toContain('index.html');
  });
  it('tells files of one name in two folders apart', async () => {
    expect((await readFileAs('lantern/notes.md', bytes('a'))).key).not.toBe((await readFileAs('atlas/notes.md', bytes('b'))).key);
    expect((await readFileAs('./notes.md', bytes('a'))).key).toBe('file:notes.md');
  });
});
