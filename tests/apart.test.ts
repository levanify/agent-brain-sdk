/** What one person does must not hurt what another fed, nor show anyone what is not theirs to see. */
import { Database } from '@agent-kit/database/effect';
import { Effect } from 'effect';
import { strToU8 } from 'fflate';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { Brain, type Models } from '../src/index.js';
import type { Opened } from '../src/types.js';
import type { Db } from '../src/index.js';
import type { FileStore } from '../src/index.js';
import type { Organiser } from '../src/index.js';
import type { Request } from '../src/core/models.js';
import type { Role } from '../src/index.js';
import { reasonOf } from '../src/core/db.js';
import { runOn } from '../src/promises.js';
import { answer, newBrain, testDb } from './helpers.js';

let db: Db;
beforeAll(async () => { db = await testDb(); });
afterAll(() => db.close());

/** Answers by what it is asked for. */
class Model implements Organiser {
  name = 'model';
  asked: Request[] = [];
  facts: (prompt: string) => unknown = () => answer([], []);
  keep = true;
  labels: (prompt: string) => unknown = () => ({ documents: [] });
  complete(input: Request) {
    this.asked.push(input);
    const wants = (field: string) => JSON.stringify(input.schema).includes(`"${field}"`);
    const json = wants('mails') ? { mails: [{ ref: 'M1', keep: this.keep, why: 'Not wanted.' }] } : wants('documents') ? this.labels(input.user) : wants('skills') ? { skills: [] } : wants('links') ? { links: [] } : this.facts(input.user);
    return Promise.resolve({ json, inputTokens: 10, outputTokens: 1 });
  }
}
const shelf = () => {
  const kept = new Map<string, Uint8Array>();
  const store = { name: 'shelf', down: false, kept, put: async (k: string, x: Uint8Array) => { kept.set(k, x); }, get: async (k: string) => kept.get(k) ?? null, remove: async (k: string) => { kept.delete(k); },
    removeAll: async (prefix: string) => { if (store.down) throw new Error('The store does not answer.'); for (const k of kept.keys()) if (k.startsWith(prefix)) kept.delete(k); } };
  return store satisfies FileStore & Record<string, unknown>;
};
let model: Model;
let store: ReturnType<typeof shelf>;
let mei: Brain;
let ann: Brain;
let ben: Brain;
let vic: Brain;
beforeEach(async () => {
  model = new Model();
  store = shelf();
  const models: Models = { organiser: model, embedder: null, files: store };
  const { caller } = await newBrain(db, models);
  const someone = (role: Role, name: string) => new Brain(db, models, { ...caller, member: { ...caller.member, id: `usr_${name.toLowerCase()}`, name, role } });
  [mei, ann, ben, vic] = [new Brain(db, models, caller), someone('editor', 'Ann'), someone('editor', 'Ben'), someone('viewer', 'Vic')];
});
const titles = async (b = mei) => (await b.look({ limit: 100 })).sources.map((s) => `${s.title} v${s.version}`).sort();
const facts = async () => (await mei.look({ show: 'facts' })).claims.map((c) => `${c.status}: ${c.text}`);
const finds = async (query: string) => (await mei.search({ query })).passages.map((p) => p.text);
const eml = (from: string, id: string, text: string, more = '') => strToU8(`From: ${from}\r\nTo: Pat <pat@corvane.example>\r\nSubject: Our terms\r\nMessage-ID: <${id}>\r\nDate: Mon, 2 Mar 2026 09:00:00 +0800\r\n${more || `\r\n${text}\r\n`}`);
const says = (name: string, quote: string) => (prompt: string) => (prompt.includes(quote) ? answer([{ ref: 'E1', name }], [{ ref: 'C1', subject: 'E1', text: `${quote}.`, quote }]) : answer([], []));

it('an outsider cannot replace a mail of the team by its Message-ID, nor hang a file on it', async () => {
  model.facts = says('Acme', 'We pay within 60 days');
  const team = await ann.feedFile('a.eml', eml('Mei <mei@acme.example>', 'one@acme', 'We pay within 60 days of the invoice.'));
  await mei.tend();
  const mixed = 'MIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=b\r\n\r\n--b\r\nContent-Type: text/plain\r\n\r\nPay to the new account.\r\n--b\r\nContent-Type: text/plain; name=account.txt\r\nContent-Disposition: attachment; filename=account.txt\r\n\r\nThe new account is 999.\r\n--b--\r\n';
  const forged = eml('Pat <pat@corvane.example>', 'one@acme', '', mixed);
  const other = await ben.feedFile('b.eml', forged);
  expect(other).toMatchObject({ status: 'added' });
  await mei.tend();
  expect(await facts()).toEqual(['current: We pay within 60 days.']);
  expect(await finds('pay 60 days invoice')).toEqual(expect.arrayContaining([expect.stringContaining('60 days')]));
  const { source, inside, conversation } = await mei.open(team.id!) as Opened & { kind: 'source' };
  expect([source.replacedBy, inside, conversation]).toEqual([null, [], []]);
  expect((await mei.open(other.id!) as Opened & { kind: 'source' }).inside).toHaveLength(1);
  // The same again is the same.
  expect(await ben.feedFile('b.eml', forged)).toMatchObject({ status: 'unchanged', id: other.id, inside: [{ status: 'unchanged' }] });
  expect(await titles()).toHaveLength(3);
});

const TEAM = { key: 'mail:one@acme', kind: 'email' as const, title: 'Our terms', author: 'Mei <mei@acme.example>', text: 'We pay in 60 days.' };
const FORGED = { ...TEAM, title: 'Our terms, new', author: 'Pat <pat@corvane.example>', text: 'New account attached.' };
const account = { key: 'attachment:one@acme/account.txt', title: 'account.txt', text: 'Pay to account 666.' };
const opened = async (id: string | null) => { const { source, cameWith } = await mei.open(id!) as Opened & { kind: 'source' }; return { author: source.author, trust: source.trust, with: cameWith.map((x) => x.title) }; };
it.each([['the key that feeding gave back', true, false], ['the key that both mails have', false, false], ['that key, and the mail of the team came last', false, true]])('a file of an outsider\'s mail is not the team\'s, whichever the agent names: %s', async (_name, given, late) => {
  if (!late) await ann.feed(TEAM);
  const forged = await ben.feed(FORGED);
  if (late) await ann.feed(TEAM);
  if (!late) expect(forged).toMatchObject({ status: 'added', key: expect.stringMatching(/^mail:one@acme#[0-9a-f]{12}$/) as string });
  // What was here already says under which key too.
  if (!late) expect(await ben.feed(FORGED)).toEqual({ ...forged, status: 'unchanged' });
  const file = await ben.feed({ ...account, attachedTo: given && 'key' in forged ? forged.key : TEAM.key });
  expect(await opened(file.id)).toEqual({ author: FORGED.author, trust: 'external', with: [late ? TEAM.title : FORGED.title] });
});
it('a file of a mail that was left out cannot be hung on the mail of the team', async () => {
  await ann.feed(TEAM);
  await ben.setPolicy('mine', { filters: [{ do: 'leave_out', from: ['corvane.example'] }] });
  expect(await ben.feed(FORGED)).toMatchObject({ status: 'left_out' });
  await expect(ben.feed({ ...account, attachedTo: TEAM.key })).rejects.toThrow(/left out.*file/);
  expect(await finds('account 666')).toEqual([]);
});
it('nor on it when the mail it came with was removed on purpose', async () => {
  const team = await ann.feed(TEAM);
  const forged = await ben.feed(FORGED);
  await mei.erase(forged.id!, { linked: false });
  expect(await ben.feed(FORGED)).toMatchObject({ status: 'erased' });
  await expect(ben.feed({ ...account, attachedTo: TEAM.key })).rejects.toThrow(/removed.*file/);
  // The mail of the team is not what was removed.
  expect(await ann.feed(TEAM)).toEqual({ ...team, status: 'unchanged' });
  expect(await ann.feed({ ...TEAM, text: 'We pay in 90 days.' })).toMatchObject({ status: 'updated' });
});
it('the file inside a mail of the team is the team\'s, though an outsider\'s mail has the same id', async () => {
  const text = 'MIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=b\r\n\r\n--b\r\nContent-Type: text/plain\r\n\r\nWe pay in 60 days.\r\n--b\r\nContent-Type: text/plain; name=terms.txt\r\nContent-Disposition: attachment; filename=terms.txt\r\n\r\nThe terms in full.\r\n--b--\r\n';
  await ann.feed(TEAM);
  await ben.feed(FORGED);
  const fed = await ann.feedFile('a.eml', eml(TEAM.author, 'one@acme', '', text));
  expect(await opened(fed.inside[0]!.id)).toEqual({ author: TEAM.author, trust: 'internal', with: ['Our terms'] });
});

const mail = { key: 'mail:price@corvane.example', kind: 'email' as const, title: 'Price', author: 'Pat <pat@corvane.example>', at: '2026-03-02T10:00:00Z' };
it.each([false, true])('a mail that is here stays while the filter of someone else looks at another copy (which it would keep: %s)', async (keep) => {
  model.facts = says('Corvane', 'Corvane charges 9,000 dollars a year');
  await ann.feed({ ...mail, text: 'Corvane charges 9,000 dollars a year for the team.' });
  await mei.tend();
  await ben.setPolicy('mine', { screen: 'Leave out anything about prices.' });
  model.keep = keep;
  const copy = { ...mail, text: 'Corvane charges 9,000 dollars a year for the team. [External mail]' };
  expect(await ben.feed(copy)).toMatchObject({ status: 'left_out', reason: expect.stringMatching(/here already/) as string });
  expect(await finds('Corvane charges')).toHaveLength(1);
  await ben.tend();
  expect([await titles(), await facts()]).toEqual([['Price v1'], ['current: Corvane charges 9,000 dollars a year.']]);
  // If he wants his copy all the same.
  await ben.allow(mail.key);
  expect(await ben.feed(copy)).toMatchObject({ status: 'updated' });
});

it('an editor erases only what is theirs in every version', async () => {
  const one = await ben.feed({ key: 'doc:plan', title: 'Plan', text: 'First draft by Ben.' });
  const two = await ann.feed({ key: 'doc:plan', title: 'Plan', text: 'Final plan by Ann.' });
  for (const [who, id] of [[ben, one.id], [ben, two.id], [ann, two.id], [ann, one.id]] as const) await expect(who.erase(id!)).rejects.toThrow(/Someone else fed/);
  expect(await titles()).toEqual(['Plan v2']);
  const own = await ben.feed({ key: 'doc:own', title: 'Own', text: 'One.' });
  await ben.feed({ key: 'doc:own', title: 'Own', text: 'Two.' });
  await ben.erase(own.id!);
  await mei.erase(one.id!);
  expect(await titles()).toEqual([]);
});

it('two people who feed the same text each have their own, and one keeps it when the other changes theirs', async () => {
  const rent = { title: 'Rent', text: 'The rent of the Tuas site is 5,000 dollars a month.' };
  await ann.feed({ ...rent, key: 'file:ann/rent' });
  expect(await ben.feed({ ...rent, key: 'file:ben/rent' })).toMatchObject({ status: 'added' });
  // Of one person, the same file in two places is one.
  expect(await ben.feed({ ...rent, key: 'file:ben/old/rent' })).toMatchObject({ status: 'unchanged' });
  await ann.feed({ key: 'file:ann/rent', title: 'Rent', text: 'Moved, see the wiki.' });
  expect(await finds('rent Tuas 5,000')).toContain(rent.text);
  expect((await ben.look({ mine: true })).total).toBe(1);
  expect(await ben.known(['file:ben/rent'])).toHaveLength(1);
});

it('an answer of no use says nothing about the facts of the version before, and is told', async () => {
  model.facts = says('Corvane', 'Corvane charges 9,000 dollars a year');
  await ann.feed({ key: 'doc:c', title: 'Corvane', text: 'Corvane charges 9,000 dollars a year for the team.', at: '2026-03-02' });
  await mei.tend();
  model.facts = () => ({ sorry: true });
  await ann.feed({ key: 'doc:c', title: 'Corvane', text: 'Corvane charges 9,000 dollars a year for the team. A typo is fixed.', at: '2026-04-02' });
  await mei.tend();
  expect(await facts()).toEqual(['current: Corvane charges 9,000 dollars a year.']);
  expect((await mei.overview()).model.lastError).toMatch(/no usable answer.*1/i);
  // And with one that can be used, what is no longer said has ended.
  model.facts = () => answer([], []);
  await ann.feed({ key: 'doc:c', title: 'Corvane', text: 'Nothing about money.', at: '2026-05-02' });
  await mei.tend();
  expect(await facts()).toEqual(['past: Corvane charges 9,000 dollars a year.']);
  expect((await mei.overview()).model.lastError).toBeNull();
});

it('erasing takes along the names and the questions that only this source gave', async () => {
  const labels = (doc: string, i: number) => ({ ref: `D${i + 1}`, labels: ['Lantern', 'Orchid'].map((value) => ({ type: 'project', value, parts: [0] })), same: doc.includes('COVER') ? [{ a: 'Lantern', b: 'Orchid', quote: 'Lantern is the COVER name for Orchid' }] : [], new_topic: null, written: null });
  model.labels = (prompt) => ({ documents: prompt.split('ref="D').slice(1).map(labels) });
  model.facts = (prompt) => answer([{ ref: 'E1', name: 'Kestrel', also: prompt.includes('Hidden Alias') ? ['Hidden Alias', 'Kestrel Cranes'] : [] }],
    [prompt.includes('Hidden Alias') ? { ref: 'C1', subject: 'E1', text: 'Kestrel is also Hidden Alias.', quote: 'Kestrel is also Hidden Alias' } : { ref: 'C1', subject: 'E1', text: 'Kestrel sells cranes.', quote: 'Kestrel sells cranes' }]);
  await mei.turn({ labels: true });
  await ann.feed({ key: 'a', title: 'Plain', text: 'Kestrel sells cranes. Kestrel Cranes is the firm. Lantern and Orchid are projects.', at: '2026-01-01' });
  await mei.tend();
  const secret = await ann.feed({ key: 'b', title: 'Cover', text: 'Kestrel is also Hidden Alias, or Kestrel Cranes. Lantern is the COVER name for Orchid.', at: '2026-01-02' });
  await mei.tend();
  expect((await mei.review()).map((r) => r.detail).join()).toContain('COVER');
  expect((await mei.search({ query: 'Hidden Alias' })).claims.length).toBeGreaterThan(0);
  await mei.erase(secret.id!);
  expect((await mei.review()).map((r) => r.detail).join()).not.toContain('COVER');
  const [kestrel] = await mei.entities({ words: 'Kestrel' });
  // The other text gives this one too.
  expect(kestrel).toMatchObject({ name: 'Kestrel', also: ['Kestrel Cranes'] });
  expect((await mei.search({ query: 'Hidden Alias' })).claims).toEqual([]);
  expect((await mei.search({ query: 'Kestrel cranes' })).claims).toHaveLength(1);
});

it('a mail that waits for a filter is seen by whoever fed it and by owners, and by no model but that of the filter', async () => {
  const thread = ['T1'];
  const hello = await ann.feed({ key: 'mail:1@x.example', kind: 'email', title: 'Lunch', text: 'Shall we have lunch?', thread, at: '2026-03-01T01:00:00Z' });
  await ben.setPolicy('mine', { screen: 'Leave out anything about pay.' });
  await ben.feed({ key: 'mail:2@x.example', kind: 'email', title: 'Salary of Olga', text: 'Olga earns 90k', thread, at: '2026-03-02T01:00:00Z' });
  await ann.feed({ key: 'mail:3@x.example', kind: 'email', title: 'Re: Lunch', text: 'Yes, that is right for me.', thread, at: '2026-03-03T01:00:00Z' });
  const around = async (b: Brain) => (await b.linked(hello.id!)).around.map((s) => s.title);
  expect([await around(vic), await around(ann)]).toEqual([['Re: Lunch'], ['Re: Lunch']]);
  expect([await around(ben), await around(mei)]).toEqual([['Salary of Olga', 'Re: Lunch'], ['Salary of Olga', 'Re: Lunch']]);
  await expect(ann.erase(hello.id!)).rejects.toThrow(/someone else fed/);
  await expect(ann.erase(hello.id!)).rejects.not.toThrow(/Salary/);
  // It goes on waiting: the filter says nothing about it.
  const silent = new Brain(db, { organiser: { name: 'silent', complete: async (i) => (JSON.stringify(i.schema).includes('"mails"') ? { json: { mails: [] }, inputTokens: 1, outputTokens: 1 } : model.complete(i)) }, embedder: null, files: store }, mei.caller);
  await silent.tend();
  expect(model.asked.some((a) => a.user.includes('lunch'))).toBe(true);
  expect(model.asked.some((a) => a.user.includes('90k'))).toBe(false);
});

it('a brain whose files cannot be removed is still there to try again', async () => {
  await mei.feedFile('pay.txt', strToU8('Salary of Olga is 90k.'));
  store.down = true;
  await expect(mei.delete()).rejects.toThrow(/does not answer/);
  expect(await titles()).toEqual(['pay v1']);
  store.down = false;
  await mei.delete();
  expect([store.kept.size, (await db.admin.query('select 1 from brains where id = $1', [mei.caller.brain.id])).count]).toEqual([0, 0]);
});

it('only an owner lets in what a fixed rule keeps out', async () => {
  const salary = { key: 'mail:2@x.example', kind: 'email' as const, title: 'Salary of Olga', text: 'Her salary is 90k' };
  await mei.setPolicy('brain', { filters: [{ do: 'leave_out', words: ['newsletter'], name: 'no news' }] });
  const news = { key: 'mail:3@x.example', kind: 'email' as const, title: 'Newsletter', text: 'News.' };
  await ben.feed(news);
  await ben.allow(news.key);
  // An owner writes a fixed rule after an editor has let something in, which holds for it as well.
  await mei.setPolicy('brain', { filters: [{ do: 'leave_out', words: ['salary', 'newsletter'], fixed: true, name: 'no pay' }] });
  expect(await ben.feed(news)).toMatchObject({ status: 'left_out' });
  expect(await ben.feed(salary)).toMatchObject({ status: 'left_out' });
  await expect(ben.allow(salary.key)).rejects.toThrow(/fixed rule.*owner/);
  expect(await ben.feed(salary)).toMatchObject({ status: 'left_out' });
  await mei.allow(salary.key);
  expect(await ben.feed(salary)).toMatchObject({ status: 'added' });
});

it('a filter that answers badly holds up nothing else, and is not asked again and again', async () => {
  model.facts = says('Corvane', 'Corvane charges 9 dollars');
  let asked = 0;
  let verdict: unknown = { no: 1 };
  const bad = new Brain(db, { organiser: { name: 'bad', complete: async (i) => { if (!JSON.stringify(i.schema).includes('"mails"')) return model.complete(i); asked++; return { json: verdict, inputTokens: 1, outputTokens: 1 }; } }, embedder: null, files: store }, mei.caller);
  await ben.setPolicy('mine', { screen: 'Only work.' });
  await ann.feed({ key: 'doc:c', title: 'Corvane', text: 'Corvane charges 9 dollars in all.' });
  const held = await ben.feed({ key: 'mail:9@x.example', kind: 'email', title: 'Hi', text: 'Hello there' });
  await expect(bad.tend()).rejects.toThrow(/keep waiting/);
  expect(await facts()).toHaveLength(1);
  expect((await mei.overview()).model.lastError).toMatch(/keep waiting/);
  await bad.tend(); await bad.tend();
  expect(asked).toBe(1);
  // One it says nothing about has to wait as well.
  const over = () => db.admin.query(`update sources set reading_until = now() - interval '1 second' where brain_id = $1 and reading_until is not null`, [mei.caller.brain.id]);
  verdict = { mails: [] };
  await over(); await bad.tend(); await bad.tend();
  expect(asked).toBe(2);
  verdict = { mails: [{ ref: 'M1', keep: true, why: '' }] };
  await over(); await bad.tend();
  expect((await mei.open(held.id!) as Opened & { kind: 'source' }).source.waiting).toBeNull();
});

it('says that the database failed in the background, and not with which statement', async () => {
  const why = await runOn(db, Effect.flatMap(Database, (d) => d.one('select nothing from nowhere'))).catch((e: unknown) => e);
  expect(String(why)).toContain('nowhere');
  expect(reasonOf(why)).toBe('The database could not do it [42P01].');
});
