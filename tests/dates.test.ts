/** A fact is as old as what says it. The day somebody fed it says nothing. */
import { strToU8, zipSync } from 'fflate';
import { utils, write } from '@e965/xlsx';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Brain } from '../src/index.js';
import { dateAtTop, dateInName, saysDay } from '../src/rules/dates.js';
import type { Db } from '../src/index.js';
import type { Opened } from '../src/types.js';
import { readFileAs } from '../src/index.js';
import type { Claim, SourceId } from '../src/types.js';
import { answer, newBrain, refOf, Scripted, testDb } from './helpers.js';

const on = (iso: string) => new Date(`${iso}T00:00:00Z`);
const ymd = (d: unknown) => (d ? new Date(d as string).toISOString().slice(0, 10) : null);

describe('a day in words', () => {
  it.each([
    ['Singapore, 12 March 2023', '2023-03-12'], ['March 12th, 2023', '2023-03-12'], ['12/03/2023', '2023-03-12'], ['03/12/2023', '2023-03-12'], ['12.3.23', '2023-03-12'], ['2023年3月12日', '2023-03-12'],
    ['den 12. März 2023', '2023-03-12'], ['le 12 mars 2023', '2023-03-12'], ['12 de marzo de 2023', '2023-03-12'], ['As of March 2023', '2023-03-01'],
  ])('%s says it', (text, day) => { expect(saysDay(text, on(day))).toBe(true); });
  it('is not said by numbers that only look like it, or without a year nobody knows', () => {
    expect(saysDay('Pay 12 of the 2023 invoices in March', on('2023-03-12'))).toBe(false);
    expect(saysDay('12 March: Ben joined', on('2023-03-12'))).toBe(false);
    expect(saysDay('12 March: Ben joined', on('2023-03-12'), 2023)).toBe(true);
    expect(saysDay('Dated 13 March 2023', on('2023-03-12'))).toBe(false);
  });
  it('is found at the top of a document where only a date can stand', () => {
    expect(ymd(dateAtTop('Kestrel Pte Ltd\n\n12 March 2023\n\nDear Mei,', new Date()))).toBe('2023-03-12');
    expect(ymd(dateAtTop('# Notes\n\n**Date:** 2023-03-12\nBy Mei', new Date()))).toBe('2023-03-12');
    expect(dateAtTop('The rent is due on 12 March 2023.\n\nDate: 02/03/2023', new Date())).toBeNull();
  });
  it('is found in the name of a file', () => {
    expect(['Budget 2023-03-12.xlsx', '20230312_minutes.docx', 'Minutes 12 March 2023.pdf', 'budget 2023.xlsx', 'invoice 20239912.pdf', 'plan_v2.docx'].map((n) => ymd(dateInName(n, new Date())))).toEqual(['2023-03-12', '2023-03-12', '2023-03-12', null, null, null]);
  });
});

const docx = (text: string, saved?: string) => zipSync({
  '[Content_Types].xml': strToU8('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
  '_rels/.rels': strToU8('<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
  ...(saved ? { 'docProps/core.xml': strToU8(`<cp:coreProperties><dcterms:created xsi:type="dcterms:W3CDTF">2001-01-01T00:00:00Z</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${saved}</dcterms:modified></cp:coreProperties>`) } : {}),
  'word/document.xml': strToU8(`<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${text.split('\n').map((t) => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`).join('')}</w:body></w:document>`),
});

describe('the date of a file', () => {
  it('is what stands in it, then in its name, then when it was last saved', async () => {
    const saved = docx('The rent is S$9,000.', '2023-05-01T10:00:00Z');
    expect(await readFileAs('rent.docx', saved)).toMatchObject({ at: new Date('2023-05-01T10:00:00Z'), datedBy: 'file' });
    expect(await readFileAs('rent 2023-04-02.docx', saved)).toMatchObject({ at: on('2023-04-02'), datedBy: 'name' });
    expect(await readFileAs('rent 2023-04-02.docx', docx('Lease\n12 March 2023\nThe rent is S$9,000.', '2023-05-01T10:00:00Z'))).toMatchObject({ at: on('2023-03-12'), datedBy: 'text' });
    expect((await readFileAs('rent.docx', docx('The rent is S$9,000.'))).at).toBeUndefined();
  });
  it('is not the one a program puts in every file it makes, or one that is still to come', async () => {
    expect((await readFileAs('rent.docx', docx('The rent is S$9,000.', '2013-12-23T23:15:00Z'))).at).toBeUndefined();
    expect((await readFileAs('rent 2999-01-01.docx', docx('The rent is S$9,000.'))).at).toBeUndefined();
  });
  it('is known for sheets old and new, OpenDocument and PDF', async () => {
    const book = { ...utils.book_new(), Props: { ModifiedDate: new Date('2023-05-01T10:00:00Z'), CreatedDate: new Date('2020-01-01T00:00:00Z') } };
    utils.book_append_sheet(book, utils.aoa_to_sheet([['Item', 'Price'], ['Crane', 5]]), 'A');
    for (const type of ['xlsx', 'biff8'] as const) expect(ymd((await readFileAs(`a.${type === 'xlsx' ? 'xlsx' : 'xls'}`, new Uint8Array(write(book, { type: 'buffer', bookType: type }) as Buffer))).at)).toBe('2023-05-01');
    expect(ymd((await readFileAs('a.odt', zipSync({ mimetype: strToU8('application/vnd.oasis.opendocument.text'), 'content.xml': strToU8('<text:p>Crane</text:p>'), 'meta.xml': strToU8('<dc:date>2023-05-01T10:00:00</dc:date>') }))).at)).toBe('2023-05-01');
    expect(ymd((await readFileAs('a.pdf', strToU8('%PDF-1.4\n1 0 obj<</CreationDate(D:20200101100000Z)/ModDate(D:20230501100000Z)>>endobj'))).at)).toBe('2023-05-01');
  });
});

let db: Db;
let model: Scripted;
let brain: Brain;
beforeAll(async () => { db = await testDb(); });
afterAll(() => db.close());
beforeEach(async () => { model = new Scripted(); ({ brain } = await newBrain(db, { organiser: model })); });
const facts = async (): Promise<Claim[]> => (await brain.look({ show: 'facts' })).claims;
const dates = async () => Object.fromEntries((await facts()).map((c) => [c.text, ymd(c.date)]));
const source = async (id: SourceId | null) => ((await brain.open(id!)) as Extract<Opened, { kind: 'source' }>).source;
const RENT = 'The rent of the yard is S$9,000.';
const yard = { ref: 'E1', name: 'The yard', type: 'place' };

describe('the date of a fact', () => {
  it('is that of the document, as the document says it, not the day it was fed', async () => {
    const r = await brain.feed({ key: 'lease', title: 'Lease', text: `This agreement was made at Singapore on 12 March 2023 and ends on 11 March 2026. ${RENT}` });
    model.say({ ...answer([yard], [{ ref: 'C1', subject: 'E1', text: RENT, quote: RENT, date: '2023-03-12' }]), written: [{ source: 'S1', date: '2023-03-12', quote: 'made at Singapore on 12 March 2023' }] });
    await brain.tend({ skills: false });
    expect(model.asked[0]!.user).toContain('date="unknown"');
    expect(await source(r.id)).toMatchObject({ at: '2023-03-12T00:00:00.000Z', datedBy: 'text' });
    expect(await dates()).toEqual({ [RENT]: '2023-03-12' });
  });
  it('is its own where one document holds many days', async () => {
    await brain.feed({ key: 'log', title: 'Yard log 2025', at: '2025-12-31', text: '3 February: The gate broke.\n\n9 June: The gate works again.\n\nThe yard has 12 cranes.' });
    model.say(answer([yard], [
      { ref: 'C1', subject: 'E1', text: 'The gate of the yard broke.', quote: 'The gate broke.', date: '2025-02-03' },
      { ref: 'C2', subject: 'E1', text: 'The gate of the yard works again.', quote: 'The gate works again.', date: '2025-06-09', replaces: ['C1'] },
      { ref: 'C3', subject: 'E1', text: 'The yard has 12 cranes.', quote: 'The yard has 12 cranes.' }]));
    await brain.tend({ skills: false });
    expect(await dates()).toEqual({ 'The gate of the yard broke.': '2025-02-03', 'The gate of the yard works again.': '2025-06-09', 'The yard has 12 cranes.': '2025-12-31' });
    expect(Object.fromEntries((await facts()).map((c) => [c.text, c.status]))).toMatchObject({ 'The gate of the yard broke.': 'past', 'The gate of the yard works again.': 'current' });
  });
  it('is not one the model made up, nor one after the text was written', async () => {
    await brain.feed({ key: 'mail:1', kind: 'email', title: 'Yard', author: 'Mei <mei@acme.example>', at: '2025-05-05', text: `${RENT} It goes up on 1 August 2025.` });
    const r = await brain.feed({ key: 'x', title: 'Yard paper', text: 'The yard has 12 cranes.' });
    model.say((p: string) => ({ ...answer([yard], [
      { ref: 'C1', source: /ref="(S\d)" kind="email"/.exec(p)![1]!, subject: 'E1', text: RENT, quote: RENT, date: '2025-08-01' },
      { ref: 'C2', source: /ref="(S\d)" kind="document"/.exec(p)![1]!, subject: 'E1', text: 'The yard has 12 cranes.', quote: 'The yard has 12 cranes.', date: '2021-01-01' }]),
      written: [{ source: /ref="(S\d)" kind="document"/.exec(p)![1]!, date: '2021-01-01', quote: 'The yard has 12 cranes.' }] }));
    await brain.tend({ skills: false });
    expect(await dates()).toEqual({ [RENT]: '2025-05-05', 'The yard has 12 cranes.': null });
    expect(await source(r.id)).toMatchObject({ at: null, datedBy: 'added' });
  });
  it('decides which of two is out of date, whatever was fed last', async () => {
    const say = (amount: string, more: object = {}) => (p: string) => ({ ...answer([{ ...yard, known: /^K1\. The yard/m.test(p) ? 'K1' : null }], [{ ref: 'C1', subject: 'E1', text: `The rent of the yard is ${amount}.`, quote: `The rent of the yard is ${amount}.`, replaces: [refOf(p, 'O', 'The rent')] }]), ...more });
    await brain.feed({ key: 'mail:2', kind: 'email', title: 'Yard', author: 'Mei <mei@acme.example>', at: '2025-05-05', text: 'The rent of the yard is S$9,500.' });
    model.say(say('S$9,500'));
    await brain.tend({ skills: false });
    await brain.feed({ key: 'old', title: 'Old lease', text: 'Signed on 12 March 2023. The rent of the yard is S$9,000.' });
    model.say(say('S$9,000', { written: [{ source: 'S1', date: '2023-03-12', quote: 'Signed on 12 March 2023' }] }));
    await brain.tend({ skills: false });
    expect(Object.fromEntries((await facts()).map((c) => [c.text, c.status]))).toEqual({ 'The rent of the yard is S$9,000.': 'past', 'The rent of the yard is S$9,500.': 'current' });
    // Nobody knows when this was written, so it cannot be called newer or older. Whoever asks sees both, and that.
    await brain.feed({ key: 'undated', title: 'Loose page', text: 'The rent of the yard is S$7,000.' });
    model.say(say('S$7,000'));
    await brain.tend({ skills: false });
    expect(Object.fromEntries((await facts()).map((c) => [c.text, [c.status, ymd(c.date)]]))).toMatchObject({ 'The rent of the yard is S$7,000.': ['current', null], 'The rent of the yard is S$9,500.': ['current', '2025-05-05'] });
  });
  it('is that of the latest who said it', async () => {
    for (const [key, at] of [['a', '2025-02-01'], ['b', '2025-01-01']] as const) await brain.feed({ key, title: `Note ${key}`, at, text: RENT });
    model.say(answer([yard], [{ ref: 'C1', source: 'S1', subject: 'E1', text: RENT, quote: RENT }, { ref: 'C2', source: 'S2', subject: 'E1', text: RENT, quote: RENT, same_as: 'C1' }]));
    await brain.tend({ skills: false });
    const [claim] = await facts();
    expect([ymd(claim!.date), claim!.evidence.map((e) => ymd(e.at))]).toEqual(['2025-02-01', ['2025-02-01', '2025-01-01']]);
  });
});

it('an answer between the lines it answers is of the day of the mail', async () => {
  await brain.feed({ key: 'mail:3', kind: 'email', title: 'Re: Film', author: 'Dan <dan@foss.example>', at: '2025-05-05', text: '> What does a roll of film cost?\n6.40 pounds.\n> And how fast?\nTwo days.' });
  model.say(answer([{ ref: 'E1', name: 'Foss Films' }], [{ ref: 'C1', subject: 'E1', text: 'Dan says a roll of film costs 6.40 pounds.', quote: 'What does a roll of film cost? 6.40 pounds.' }]));
  await brain.tend({ skills: false });
  expect(await dates()).toEqual({ 'Dan says a roll of film costs 6.40 pounds.': '2025-05-05' });
});

describe('a file that came with a mail', () => {
  const mail = (name: string, bytes: Uint8Array) => strToU8(`From: Mei <mei@acme.example>\r\nSubject: Papers\r\nMessage-ID: <p@x>\r\nDate: Mon, 05 May 2025 10:00:00 +0000\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary="b"\r\n\r\n--b\r\nContent-Type: text/plain\r\n\r\nHere it is.\r\n--b\r\nContent-Type: application/octet-stream\r\nContent-Transfer-Encoding: base64\r\nContent-Disposition: attachment; filename="${name}"\r\n\r\n${Buffer.from(bytes).toString('base64')}\r\n--b--\r\n`);
  it('has its own date if it shows one, and else that of the mail', async () => {
    const old = await brain.feedFile('a.eml', mail('lease.docx', docx(RENT, '2023-05-01T10:00:00Z')));
    expect(await source(old.inside[0]!.id)).toMatchObject({ at: '2023-05-01T10:00:00.000Z', datedBy: 'file' });
    const bare = await brain.feedFile('b.eml', strToU8(new TextDecoder().decode(mail('prices.csv', strToU8('Item,Price\nCrane,5\n'))).replace('<p@x>', '<q@x>')));
    expect(await source(bare.inside[0]!.id)).toMatchObject({ at: '2025-05-05T10:00:00.000Z', datedBy: 'mail' });
  });
});

it('something without a date is found, says so, and is left out when a date is asked for', async () => {
  await brain.feed({ key: 'x', title: 'Yard paper', text: 'The yard has 12 cranes.' });
  expect((await brain.search({ query: 'cranes yard' })).passages[0]).toMatchObject({ at: null });
  expect((await brain.search({ query: 'cranes yard', after: '2020-01-01' })).passages).toEqual([]);
});

it('what is said in the afternoon beats what was said that morning, also when it holds "from today"', async () => {
  const mail = (key: string, at: string, text: string) => brain.feed({ key, kind: 'email', title: 'Review', author: 'Mei <mei@acme.example>', at, text });
  await mail('mail:1', '2026-06-01T10:21:00Z', 'The review is at 4:00.');
  await mail('mail:2', '2026-06-01T15:02:00Z', 'The review is at 5:00 instead.');
  const claim = (n: number, text: string, more: object) => ({ ref: `C${n}`, source: `S${n}`, subject: 'E1', text, quote: text, ...more });
  model.say(answer([{ ref: 'E1', name: 'Review', type: 'event' }], [claim(1, 'The review is at 4:00.', { date: '2026-06-01' }), claim(2, 'The review is at 5:00 instead.', { date: '2026-06-01', from: '2026-06-01', replaces: ['C1'] })]));
  await brain.tend({ skills: false });
  expect((await brain.search({ query: 'when is the review' })).claims.map((c) => c.text)).toEqual(['The review is at 5:00 instead.']);
});
