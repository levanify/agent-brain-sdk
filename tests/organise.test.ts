import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/core/db.js';
import { answer, newBrain, refOf, Scripted, testDb } from './helpers.js';

let db: Db;
beforeAll(async () => { db = await testDb(); });
afterAll(() => db.close());

const mail = (n: number, author: string, text: string, at = `2026-01-0${n}`) => ({ key: `mail:${n}`, kind: 'email' as const, title: `Mail ${n}`, author, text, at });
const MEI = 'Mei <mei@acme.example>';
const PAT = 'Pat Lim <pat@kestrel.example>';
const claims = async (brain: Awaited<ReturnType<typeof newBrain>>['brain'], name: string) => {
  const o = await brain.open(name);
  return o.kind === 'entity' ? o.claims.map((c) => ({ text: c.text, status: c.status })) : o.kind;
};

describe('claims', () => {
  it('may not hold an amount that the organiser worked out itself', async () => {
    const model = new Scripted();
    const { brain } = await newBrain(db, { organiser: model });
    const quote = 'HB-1,Kestrel,Delivered';
    await brain.feed({ key: 'list', title: 'Shipments', at: '2026-01-05', text: `Shipment,Customer,Status\n${quote}\nHB-2,Kestrel,Held\nThey weigh 1,250.50 kg and are worth S$1,200,000, about 40% more than in 2025.` });
    const said = ['Kestrel has 749 shipments, all delivered.', 'The shipments weigh 1250.5 kg.', 'They are worth S$1.2 million.', 'They are worth 40% more than in 2025.', 'Kestrel had two shipments on 5 January 2026.', 'Kestrel has 90 shipments.'];
    model.say(answer([{ ref: 'E1', name: 'Kestrel' }], said.map((text, i) => ({ ref: `C${i + 1}`, subject: 'E1', text, quote }))));
    const r = await brain.tend({ skills: false });
    expect((await brain.look({ show: 'facts' })).claims.map((c) => c.text).toSorted((a, b) => a.localeCompare(b))).toEqual(said.slice(1, 5).toSorted((a, b) => a.localeCompare(b)));
    expect(r.organised?.dropped).toBe(2);
  });
  it('need a quote that is really in the source', async () => {
    const model = new Scripted().say(answer([{ ref: 'E1', name: 'Kestrel' }, { ref: 'E2', name: 'Ghost' }], [
      { ref: 'C1', subject: 'E1', text: 'Kestrel has 34 people.', quote: 'We have **34** people' },
      { ref: 'C2', subject: 'E2', text: 'Ghost has 900 people.', quote: 'Ghost employs 900 people' }]));
    const { brain } = await newBrain(db, { organiser: model });
    await brain.feed(mail(1, MEI, 'Kestrel says: We have 34\npeople.'));
    await brain.tend();
    expect(await claims(brain, 'Kestrel')).toEqual([{ text: 'Kestrel has 34 people.', status: 'current' }]);
    await expect(brain.open('Ghost')).rejects.toThrow(/Nothing here/);
  });

  it('that speak of the same thing are shown to the organiser, however old and however many came after', async () => {
    const model = new Scripted();
    const { brain } = await newBrain(db, { organiser: model });
    const facts = ['The Lantern budget is S$12m.', ...Array.from({ length: 249 }, (_, i) => `Lantern site ${i} was inspected.`)];
    for (let i = 0; i < facts.length; i += 50) {
      const some = facts.slice(i, i + 50);
      await brain.feed({ ...mail(1, MEI, some.join('\n')), key: `mail:f${i}`, at: `2026-01-${10 + i / 50}` });
      model.say(answer([{ ref: 'E1', name: 'Lantern', type: 'project' }], some.map((text, n) => ({ ref: `C${n}`, subject: 'E1', text, quote: text }))));
      await brain.tend({ skills: false });
    }
    await brain.feed({ ...mail(1, MEI, 'The Lantern budget is now S$15m.'), key: 'mail:new', at: '2026-02-01' });
    model.next = [(p) => answer([{ ref: 'E1', name: 'Lantern', type: 'project', known: refOf(p, 'K', 'Lantern') }], [{ ref: 'C1', subject: 'E1', text: 'The Lantern budget is S$15m.', quote: 'budget is now S$15m', replaces: [refOf(p, 'O', '12m')] }])];
    await brain.tend({ skills: false });
    expect((await claims(brain, 'Lantern') as { text: string; status: string }[]).filter((c) => c.text.includes('budget'))).toEqual([{ text: 'The Lantern budget is S$15m.', status: 'current' }, { text: 'The Lantern budget is S$12m.', status: 'past' }]);
  });

  it('close the ones they replace, whichever order they are fed in', async () => {
    const model = new Scripted();
    const { brain } = await newBrain(db, { organiser: model });
    await brain.feed(mail(5, MEI, 'The Lantern budget is now S$1.5m.'));
    model.say(answer([{ ref: 'E1', name: 'Lantern', type: 'project' }], [{ ref: 'C1', subject: 'E1', text: 'The Lantern budget is S$1.5m.', quote: 'budget is now S$1.5m' }]));
    await brain.tend();
    // An older email arrives late. The model gets the direction wrong; the dates decide.
    await brain.feed(mail(2, MEI, 'The Lantern budget is S$1.2m.'));
    model.next = [(p) => answer([{ ref: 'E1', name: 'Lantern', type: 'project', known: refOf(p, 'K', 'Lantern') }],
      [{ ref: 'C1', subject: 'E1', text: 'The Lantern budget is S$1.2m.', quote: 'budget is S$1.2m', replaces: [refOf(p, 'O', '1.5m')] }])];
    await brain.tend();
    expect(await claims(brain, 'Lantern')).toEqual([{ text: 'The Lantern budget is S$1.5m.', status: 'current' }, { text: 'The Lantern budget is S$1.2m.', status: 'past' }]);
    const old = (await brain.search({ query: 'Lantern budget' })).passages.find((p) => p.text.includes('1.2m'));
    expect(old?.changed).toEqual(['The Lantern budget is S$1.5m.']);
  });

  it('hold until the day their replacement starts', async () => {
    const model = new Scripted().say(answer([{ ref: 'E1', name: 'Lantern', type: 'project' }], [{ ref: 'C1', subject: 'E1', text: 'Arjun leads Lantern.', quote: 'Arjun leads' }]));
    const { brain } = await newBrain(db, { organiser: model });
    await brain.feed(mail(1, MEI, 'Arjun leads Lantern.'));
    await brain.tend();
    await brain.feed(mail(2, MEI, 'Sofia leads Lantern from 1 January 2099.'));
    model.next = [(p) => answer([{ ref: 'E1', name: 'Lantern', type: 'project' }], [{ ref: 'C1', subject: 'E1', text: 'Sofia leads Lantern from 2099.', quote: 'Sofia leads', from: '2099-01-01', replaces: [refOf(p, 'O', 'Arjun')] }])];
    await brain.tend();
    const page = await brain.open('Lantern');
    expect(page.kind === 'entity' && page.page).toContain('Arjun leads Lantern. (said 1 Jan 2026, until 1 Jan 2099)');
    expect((await claims(brain, 'Lantern') as { status: string }[]).map((c) => c.status)).toEqual(['current', 'current']);
    await db.admin.query(`update claims set valid_until = now() - interval '1 day' where text = 'Arjun leads Lantern.'`);
    await brain.tend();
    expect((await claims(brain, 'Lantern') as { status: string }[]).map((c) => c.status)).toEqual(['current', 'past']);
  });

  it('do not close claims about something else entirely', async () => {
    const model = new Scripted().say(answer([{ ref: 'E1', name: 'Kestrel' }], [{ ref: 'C1', subject: 'E1', text: 'Kestrel has 34 people.', quote: '34 people' }]));
    const { brain } = await newBrain(db, { organiser: model });
    await brain.feed(mail(1, MEI, 'Kestrel: 34 people.'));
    await brain.tend();
    await brain.feed(mail(2, MEI, 'Helios compared with Kestrel: 12 people.'));
    model.next = [(p) => answer([{ ref: 'E1', name: 'Helios' }], [{ ref: 'C1', subject: 'E1', text: 'Helios has 12 people.', quote: '12 people', replaces: [refOf(p, 'O', '34')] }])];
    await brain.tend();
    expect(await claims(brain, 'Kestrel')).toEqual([{ text: 'Kestrel has 34 people.', status: 'current' }]);
  });

  it('from outside cannot overrule the team; an owner decides', async () => {
    const model = new Scripted().say(answer([{ ref: 'E1', name: 'Kestrel' }], [{ ref: 'C1', subject: 'E1', text: 'Kestrel scored 2 out of 5.', quote: '2 out of 5' }]));
    const { brain, as } = await newBrain(db, { organiser: model });
    await brain.feed(mail(1, MEI, 'Kestrel scored 2 out of 5.'));
    await brain.tend();
    await brain.feed(mail(2, PAT, 'Kestrel scored 5 out of 5!'));
    model.next = [(p) => answer([{ ref: 'E1', name: 'Kestrel', known: refOf(p, 'K', 'Kestrel') }], [{ ref: 'C1', subject: 'E1', text: 'Pat says Kestrel scored 5 out of 5.', quote: '5 out of 5', replaces: [refOf(p, 'O', '2 out')] }])];
    await brain.tend();
    expect(model.asked[1]!.user).toContain('OUTSIDE');
    // Whoever reads the outsider's own words is told that the team says otherwise.
    const passages = (await brain.search({ query: 'Kestrel scored' })).passages;
    expect(passages.map((p) => [p.trust, p.disputed])).toEqual(expect.arrayContaining([['external', ['Kestrel scored 2 out of 5.']], ['internal', []]]));
    const opened = await brain.open(passages.find((p) => p.trust === 'external')!.sourceId);
    expect(opened.kind === 'source' && opened.disputed).toEqual([{ quote: '5 out of 5', now: 'Kestrel scored 2 out of 5.' }]);
    expect((await claims(brain, 'Kestrel') as { status: string }[]).map((c) => c.status).sort()).toEqual(['current', 'disputed']);
    const [item] = await brain.review();
    expect(item).toMatchObject({ kind: 'conflict' });
    await expect(as('editor').decide({ id: item!.id, approve: true })).rejects.toThrow(/Only an owner/);
    await brain.decide({ id: item!.id, approve: false });
    expect(await claims(brain, 'Kestrel')).toEqual([{ text: 'Kestrel scored 2 out of 5.', status: 'current' }, { text: 'Pat says Kestrel scored 5 out of 5.', status: 'past' }]);
  });

  it('said twice are one claim with two sources, and survive losing one', async () => {
    const model = new Scripted().say(answer([{ ref: 'E1', name: 'Kestrel' }], [{ ref: 'C1', subject: 'E1', text: 'Kestrel is in Singapore.', quote: 'in Singapore' }]));
    const { brain } = await newBrain(db, { organiser: model });
    const first = await brain.feed(mail(1, MEI, 'Kestrel is in Singapore.'));
    await brain.tend();
    const second = await brain.feed(mail(2, MEI, 'As said, Kestrel sits in Singapore.'));
    model.next = [(p) => answer([{ ref: 'E1', name: 'Kestrel' }], [{ ref: 'C1', subject: 'E1', text: 'x', quote: 'sits in Singapore', same_as: refOf(p, 'O', 'Singapore') }])];
    await brain.tend();
    await brain.erase(first.id!);
    expect(await claims(brain, 'Kestrel')).toEqual([{ text: 'Kestrel is in Singapore.', status: 'current' }]);
    await brain.erase(second.id!);
    await expect(brain.open('Kestrel')).rejects.toThrow(/Nothing here/);
  });

  it('end when a new version of the document no longer makes them', async () => {
    const model = new Scripted().say(answer([{ ref: 'E1', name: 'Policy', type: 'topic' }], [
      { ref: 'C1', subject: 'E1', text: 'Images are kept 24 months.', quote: 'Images: 24 months' }, { ref: 'C2', subject: 'E1', text: 'Logs are kept 7 days.', quote: 'Logs: 7 days' }]));
    const { brain } = await newBrain(db, { organiser: model });
    await brain.feed({ key: 'doc:p', title: 'Policy', text: 'Images: 24 months\nLogs: 7 days', at: '2026-01-01' });
    await brain.tend();
    await brain.feed({ key: 'doc:p', title: 'Policy', text: 'Logs: 7 days', at: '2026-02-01' });
    model.next = [(p) => answer([{ ref: 'E1', name: 'Policy', type: 'topic' }], [{ ref: 'C1', subject: 'E1', text: 'x', quote: 'Logs: 7 days', same_as: refOf(p, 'O', 'Logs') }])];
    await brain.tend();
    expect(await claims(brain, 'Policy')).toEqual([{ text: 'Logs are kept 7 days.', status: 'current' }, { text: 'Images are kept 24 months.', status: 'past' }]);
  });
});

describe('who is who', () => {
  const dan = (address: string, org: string) => `I am Daniel Wong of ${org}, ${address}`;
  it('keeps two people with one name apart and asks once', async () => {
    const model = new Scripted().say(answer([{ ref: 'E1', name: 'Daniel Wong', type: 'person', email: 'dan@acme.example' }], [{ ref: 'C1', subject: 'E1', text: 'Daniel Wong is at Acme.', quote: 'Daniel Wong of Acme' }]));
    const { brain } = await newBrain(db, { organiser: model });
    await brain.feed(mail(1, 'Daniel Wong <dan@acme.example>', dan('dan@acme.example', 'Acme')));
    await brain.tend();
    await brain.feed(mail(2, 'Daniel Wong <dw@fund.example>', dan('dw@fund.example', 'Fund')));
    // The model is wrong to call him the known one.
    model.next = [(p) => answer([{ ref: 'E1', name: 'Daniel Wong', type: 'person', email: 'dw@fund.example', known: refOf(p, 'K', 'Daniel Wong') }], [{ ref: 'C1', subject: 'E1', text: 'Daniel Wong is at Fund.', quote: 'Daniel Wong of Fund' }])];
    await brain.tend();
    const both = await brain.open('Daniel Wong');
    expect(both.kind === 'several' && both.entities).toHaveLength(2);
    const [item] = await brain.review();
    expect(item!.detail).toContain('different address');
    await brain.decide({ id: item!.id, approve: false });
    expect(await brain.review()).toEqual([]);
  });

  it('does not take two people for one because they share an address', async () => {
    for (const [address, asked] of [['info@kestrel.example', 0], ['cruztan@home.example', 1]] as const) {
      const say = (name: string) => answer([{ ref: 'E1', name, type: 'person', email: address }], [{ ref: 'C1', subject: 'E1', text: `${name} was here.`, quote: `${name} was here` }]);
      const { brain } = await newBrain(db, { organiser: new Scripted().say(say('Ana Cruz')).say(say('Bo Tan')).say(say('Bo Tan')) });
      for (const [i, name] of ['Ana Cruz', 'Bo Tan', 'Bo Tan'].entries()) {
        await brain.feed(mail(i + 1, `${name} <${address}>`, `${name} was here, ${i}.`));
        await brain.tend({ skills: false });
      }
      expect((await brain.entities()).map((e) => e.name).sort()).toEqual(['Ana Cruz', 'Bo Tan']);
      expect((await brain.review()).map((r) => r.detail)).toHaveLength(asked);
    }
  });
  it('still knows someone by their address under a shorter name, or one the organiser vouches for', async () => {
    const say = (name: string, known: string | null = null) => answer([{ ref: 'E1', name, type: 'person', email: 'bob@kestrel.example', known }], [{ ref: 'C1', subject: 'E1', text: `${name} was here.`, quote: `${name} was here` }]);
    const { brain } = await newBrain(db, { organiser: new Scripted().say(say('Robert Tan')).say(say('R. Tan')).say((p: string) => say('Bob', refOf(p, 'K', 'Robert Tan'))) });
    for (const [i, name] of ['Robert Tan', 'R. Tan', 'Bob'].entries()) {
      await brain.feed(mail(i + 1, `${name} <bob@kestrel.example>`, `${name} was here.`));
      await brain.tend({ skills: false });
    }
    expect((await brain.entities()).map((e) => e.name)).toEqual(['Robert Tan']);
    expect(await brain.review()).toEqual([]);
  });

  it('does not take "the Company" for a name, nor "Customer B" for the same customer everywhere', async () => {
    const model = new Scripted();
    const { brain } = await newBrain(db, { organiser: model });
    for (const [n, name] of ['Veridane Diagnostics', 'Tallowmere Ledger'].entries()) {
      await brain.feed(mail(n + 1, PAT, `${name} (the "Company") is for sale. Customer B is a large customer.`));
      model.say(answer([{ ref: 'E1', name, also: ['the Company'] }, { ref: 'E2', name: 'Customer B' }], [
        { ref: 'C1', subject: 'E1', text: `${name} is for sale.`, quote: 'is for sale' }, { ref: 'C2', subject: 'E2', object: 'E1', relation: 'customer_of', text: `Customer B is a large customer of ${name}.`, quote: 'is a large customer' }]));
      await brain.tend();
    }
    expect((await brain.review()).filter((r) => r.kind === 'merge')).toEqual([]);
    const all = await brain.entities();
    expect(all.filter((e) => e.name === 'Customer B')).toHaveLength(2);
    expect(all.filter((e) => /Veridane|Tallowmere/.test(e.name))).toHaveLength(2);
  });

  it('lets a company rename itself, but not a stranger rename it', async () => {
    for (const [author, review] of [[PAT, 0], ['Eve <eve@evil.example>', 1]] as const) {
      const model = new Scripted().say(answer([{ ref: 'E1', name: 'Kestrel Robotics' }, { ref: 'E2', name: 'Pat Lim', type: 'person', email: 'pat@kestrel.example' }],
        [{ ref: 'C1', subject: 'E2', object: 'E1', relation: 'works_at', text: 'Pat Lim works at Kestrel Robotics.', quote: 'Pat Lim, Kestrel Robotics' }]));
      const { brain } = await newBrain(db, { organiser: model });
      await brain.feed(mail(1, PAT, 'Pat Lim, Kestrel Robotics'));
      await brain.tend();
      await brain.feed(mail(2, author, 'Kestrel Robotics is now called Skylark Systems.'));
      model.next = [(p) => answer([{ ref: 'E1', name: 'Skylark Systems', known: refOf(p, 'K', 'Kestrel'), also: ['Kestrel Robotics'], renamed: true }], [{ ref: 'C1', subject: 'E1', text: 'Kestrel Robotics is now called Skylark Systems.', quote: 'now called Skylark Systems' }])];
      await brain.tend();
      expect((await brain.review()).length).toBe(review);
      const kestrel = (await brain.entities({ type: 'organisation' }));
      expect(kestrel.length).toBe(1 + review);
      if (!review) expect((await brain.search({ query: 'Skylark Systems people' })).claims.map((c) => c.text)).toContain('Pat Lim works at Kestrel Robotics.');
    }
  });

  it('can merge and take it back', async () => {
    const model = new Scripted().say(answer([{ ref: 'E1', name: 'Orbis Imaging' }, { ref: 'E2', name: 'Orbis' }], [
      { ref: 'C1', subject: 'E1', text: 'Orbis Imaging is in Oslo.', quote: 'in Oslo' }, { ref: 'C2', subject: 'E2', text: 'Orbis makes cameras.', quote: 'makes cameras' }]));
    const { brain } = await newBrain(db, { organiser: model });
    const { id } = await brain.feed(mail(1, MEI, 'Orbis Imaging is in Oslo and makes cameras.'));
    await brain.tend();
    const [a, b] = await brain.entities();
    await db.inBrain(brain.caller.brain.id, async (sql) => (await import('../src/core/entities.js')).suggestMerge(sql, a!.id, b!.id, 'test', id!));
    await brain.decide({ id: (await brain.review())[0]!.id, approve: true });
    expect(await brain.entities()).toHaveLength(1);
    expect(await claims(brain, 'Orbis')).toHaveLength(2);
    const [kept] = await brain.entities();
    await brain.separate((await brain.merged(kept!.id))[0]!.id);
    expect(await brain.entities()).toHaveLength(2);
  });
});

describe('the worker', () => {
  it('stops after what it is busy with when the server stops, and goes on at once when it is back', async () => {
    const stop = new AbortController();
    const model = new Scripted();
    const { brain } = await newBrain(db, { organiser: model, callsAtOnce: 1 });
    // Far more than fits in one call.
    for (let i = 1; i <= 6; i++) await brain.feed(mail(i, MEI, `Crane ${i} came. ${'It lifts boxes all day long. '.repeat(900)}`));
    model.say(() => { stop.abort(); return answer([], []); });
    await expect(brain.tend({ skills: false, signal: stop.signal })).rejects.toThrow(/abort/i);
    expect(model.asked).toHaveLength(1);
    expect((await brain.tend({ skills: false })).organised!.sources).toBeGreaterThan(3);
    expect((await brain.look()).sources.every((s) => s.organised)).toBe(true);
  });
  it('keeps everything pending when the model fails, and waits before trying again', async () => {
    const model = new Scripted().say(() => { throw new Error('server down'); });
    const { brain } = await newBrain(db, { organiser: model });
    await brain.feed(mail(1, MEI, 'Hello there.'));
    await expect(brain.tend()).rejects.toThrow('server down');
    expect(await brain.overview()).toMatchObject({ pending: 1, model: { lastError: 'server down' } });
    await brain.tend();
    expect(await brain.overview()).toMatchObject({ pending: 0, model: { lastError: null } });
  });
  it('drops an answer about a source that was erased meanwhile', async () => {
    const model = new Scripted();
    const { brain } = await newBrain(db, { organiser: model });
    const { id } = await brain.feed(mail(1, MEI, 'Secret plan.'));
    const complete = model.complete.bind(model);
    model.complete = async (r) => { if (!r.system.includes('ways of working') && !model.asked.length) { await brain.erase(id!); } return complete(r); };
    model.say(answer([{ ref: 'E1', name: 'Plan', type: 'topic' }], [{ ref: 'C1', subject: 'E1', text: 'There is a secret plan.', quote: 'Secret plan' }]));
    await brain.tend();
    expect(await brain.overview()).toMatchObject({ claims: 0, entities: 0, sources: 0 });
  });
  it('reads a long document in stretches', async () => {
    const model = new Scripted();
    const { brain } = await newBrain(db, { organiser: model });
    await brain.feed({ key: 'long', title: 'Long', text: Array.from({ length: 900 }, (_, i) => `Paragraph ${i} about cranes and drones.`).join('\n\n') });
    const r = await brain.tend();
    expect(r.organised).toMatchObject({ sources: 1 });
    expect(r.organised!.calls).toBeGreaterThan(1);
  });
  it('offers a new kind of thing only once it keeps coming up', async () => {
    const model = new Scripted();
    const { brain } = await newBrain(db, { organiser: model });
    for (let i = 1; i <= 3; i++) {
      expect(await brain.review()).toEqual([]);
      await brain.feed(mail(i, MEI, `Permit number ${i}.`));
      model.next = [() => answer([], [], [{ of: 'entity', name: 'permit', about: 'A licence to do something.' }])];
      await brain.tend();
    }
    const [item] = await brain.review();
    await brain.decide({ id: item!.id, approve: true });
    expect((await brain.terms()).find((t) => t.name === 'permit')).toMatchObject({ status: 'active' });
  });
});

describe('several calls at once', () => {
  /** Too long to share a call with the next one. */
  const long = (text: string) => `${text}\n\n${'Nothing else was said. '.repeat(260)}`;
  const LANTERN = { ref: 'E1', name: 'Lantern', type: 'project' };
  const budget = (amount: string) => answer([LANTERN], [{ ref: 'C1', subject: 'E1', text: `The Lantern budget is ${amount}.`, quote: `budget is ${amount}` }]);
  /** Answers by what it is shown, since calls that run together come in any order. */
  const model = (compare: (prompt: string) => unknown, fail: (prompt: string) => boolean = () => false, overlap = 0) => {
    // Hold the first batch until all expected calls have started. Scheduling jitter on
    // a busy database can easily exceed the mock's usual 20 ms processing time.
    const ready = Promise.withResolvers<void>();
    const m = { name: 'by-content', running: 0, most: 0, asked: [] as string[], async complete({ system, user }: { system: string; user: string }) {
      m.asked.push(user);
      m.most = Math.max(m.most, ++m.running);
      if (overlap) {
        if (m.running === overlap) ready.resolve();
        await ready.promise;
      } else await new Promise((r) => { setTimeout(r, 20); });
      m.running--;
      if (user.startsWith('# Older claims')) return { json: compare(user), inputTokens: 1, outputTokens: 1 };
      if (fail(user)) throw new Error('The model is busy.');
      const amount = /budget is (S\$\d+m)/.exec(user.slice(Math.max(user.indexOf('# Sources to read'), user.lastIndexOf('[END OF CONTEXT]'))))?.[1];
      return { json: system.includes('ways of working') ? { skills: [] } : amount ? budget(amount) : answer([], []), inputTokens: 1, outputTokens: 1 };
    } };
    return m;
  };
  const fed = async (m: ReturnType<typeof model>, callsAtOnce: number, amounts = ['S$1m', 'S$2m', 'S$3m']) => {
    const { brain } = await newBrain(db, { organiser: m, callsAtOnce });
    for (const [i, a] of amounts.entries()) await brain.feed(mail(i + 1, MEI, long(`The Lantern budget is ${a}.`)));
    return brain;
  };
  const LAST = [{ text: 'The Lantern budget is S$3m.', status: 'current' }, { text: 'The Lantern budget is S$2m.', status: 'past' }, { text: 'The Lantern budget is S$1m.', status: 'past' }];
  const all = (prompt: string) => ({ links: [...prompt.matchAll(/^O(\d+)\./gm)].map((o) => ({ new: 'C1', old: `O${o[1]}`, how: 'replaces' })) });

  it('still notice that one replaces another', async () => {
    const m = model(all, undefined, 3);
    const brain = await fed(m, 3);
    await brain.tend({ skills: false });
    expect(m.most).toBe(3);
    expect(await claims(brain, 'Lantern')).toEqual(LAST);
  });

  it('keep one claim, with both sources, when two say the same', async () => {
    const brain = await fed(model(() => ({ links: [{ new: 'C1', old: 'O1', how: 'same' }] })), 2, ['S$1m', 'S$1m']);
    await brain.tend({ skills: false });
    const o = await brain.open('Lantern');
    expect(o.kind === 'entity' && o.claims.map((c) => c.evidence.length)).toEqual([2]);
  });

  it('believe no link to a claim that was not shown', async () => {
    const brain = await fed(model(() => ({ links: [{ new: 'C9', old: 'O1', how: 'replaces' }, { new: 'C1', old: 'O7', how: 'same' }, { new: 'O1', old: 'C1', how: 'replaces' }] })), 3);
    await brain.tend({ skills: false });
    expect((await claims(brain, 'Lantern') as { status: string }[]).map((c) => c.status)).toEqual(['current', 'current', 'current']);
  });

  it('read a source again when it could not be compared, with what was saved in view', async () => {
    const m = model(() => ({ nonsense: true }));
    const brain = await fed(m, 3);
    await brain.tend({ skills: false });
    expect((await brain.overview()).pending).toBe(0);
    const again = m.asked.filter((p) => p.includes('# Sources to read') && p.slice(p.indexOf('# Sources to read')).includes('S$3m'));
    expect(again.at(-1)).toMatch(/^O\d+\. .*S\$2m/m);
  });

  it('read a long source to its end, once, even if its stretches can never be compared', async () => {
    const m = model(() => { if (m.asked.length > 40) throw new Error('It never ends.'); return { nonsense: true }; });
    const { brain } = await newBrain(db, { organiser: m, callsAtOnce: 4 });
    const filler = 'Nothing else was said. '.repeat(30);
    await brain.feed(mail(1, MEI, Array.from({ length: 60 }, (_, i) => (i % 20 ? filler : `The Lantern budget is S$${i + 1}m. ${filler}`)).join('\n\n')));
    await brain.tend({ skills: false });
    expect((await brain.overview()).pending).toBe(0);
    const texts = (await claims(brain, 'Lantern') as { text: string }[]).map((c) => c.text);
    expect(texts.length).toBeGreaterThan(1);
    expect(new Set(texts).size).toBe(texts.length);
  });

  it('save the rest when one fails, and leave that one for later', async () => {
    let busy = true;
    const m = model(all, (p) => busy && p.slice(p.indexOf('# Sources to read')).includes('S$2m'));
    const brain = await fed(m, 3);
    await expect(brain.tend({ skills: false })).rejects.toThrow('busy');
    expect((await brain.overview()).pending).toBe(1);
    expect((await claims(brain, 'Lantern') as { status: string }[]).map((c) => c.status)).toEqual(['current', 'past']);
    busy = false;
    await brain.tend({ skills: false });
    expect((await brain.overview()).pending).toBe(0);
  });

  it('never count a long source as read with a stretch missing', async () => {
    const m = model(all, (p) => p.includes('SECOND STRETCH'));
    const { brain } = await newBrain(db, { organiser: m, callsAtOnce: 4 });
    const filler = 'Nothing else was said. '.repeat(30);
    const paragraphs = Array.from({ length: 60 }, (_, i) => `${i === 30 ? 'SECOND STRETCH ' : ''}${filler}`);
    await brain.feed(mail(1, MEI, paragraphs.join('\n\n')));
    await expect(brain.tend({ skills: false })).rejects.toThrow('busy');
    expect((await brain.overview()).pending).toBe(1);
  });
});

describe('a long document', () => {
  const filler = (n: number) => Array.from({ length: 40 }, (_, i) => `Clause ${n}.${i}. ${'Notes are kept of each meeting in the usual form. '.repeat(10)}`).join('\n\n');
  const reads = (m: Scripted) => m.asked.filter((r) => r.user.includes('# Sources to read')).map((r) => r.user);

  it('is read with the names it defined earlier in view, and nothing is taken from there', async () => {
    const model = new Scripted();
    const { brain } = await newBrain(db, { organiser: model, callsAtOnce: 1 });
    await brain.feed({ key: 'contract', title: 'Crane agreement', at: '2026-03-01', text: `Between Acme (the "Customer") and Kestrel Robotics (the "Supplier").\n\n${filler(1)}\n\n${filler(2)}\n\nThe Supplier insures all cranes for S$5m.` });
    model.next = [() => answer([], []), () => answer([], []), (p) => {
      expect(p).toContain('- Between Acme (the "Customer") and Kestrel Robotics (the "Supplier").');
      return answer([{ ref: 'E1', name: 'Kestrel Robotics' }], [{ ref: 'C1', subject: 'E1', text: 'Kestrel Robotics insures all cranes for S$5m.', quote: 'The Supplier insures all cranes' }, { ref: 'C2', subject: 'E1', text: 'Taken from the context.', quote: 'and Kestrel Robotics (the "Supplier")' }]);
    }];
    await brain.tend({ skills: false });
    expect(await claims(brain, 'Kestrel Robotics')).toEqual([{ text: 'Kestrel Robotics insures all cranes for S$5m.', status: 'current' }]);
  });

  it('goes on where it stopped when the model fails half way', async () => {
    const model = new Scripted();
    const { brain } = await newBrain(db, { organiser: model, callsAtOnce: 1 });
    await brain.feed({ key: 'long', title: 'Long', at: '2026-03-01', text: `FIRST\n\n${filler(1)}\n\n${filler(2)}\n\nLAST` });
    const n = 3;
    model.next = [() => answer([], []), () => { throw new Error('server down'); }];
    await expect(brain.tend({ skills: false })).rejects.toThrow('server down');
    const before = reads(model).length;
    await brain.tend({ skills: false });
    expect((await brain.overview()).pending).toBe(0);
    expect(reads(model).length - before).toBe(n - 1);
    expect(reads(model).slice(before).some((p) => /\]\n\nFIRST|\n\nFIRST\n\nClause/.test(p.split('[END OF CONTEXT]').at(-1)!))).toBe(false);
  });

  it('is halved where the model gives no useful answer, so that only the part to blame is lost', async () => {
    const model = new Scripted();
    const { brain } = await newBrain(db, { organiser: model, callsAtOnce: 1 });
    const whole = model.complete.bind(model);
    model.complete = async (r) => { const own = r.user.split('[END OF CONTEXT]').at(-1)!; if (own.includes('POISON')) { model.asked.push(r); return { json: { no: 1 }, inputTokens: 1, outputTokens: 1 }; } if (own.includes('budget is S$9m')) model.next = [() => answer([{ ref: 'E1', name: 'Lantern', type: 'project' }], [{ ref: 'C1', subject: 'E1', text: 'The Lantern budget is S$9m.', quote: 'budget is S$9m' }])]; return whole(r); };
    await brain.feed({ key: 'poison', title: 'Long', at: '2026-03-01', text: `POISON\n\n${filler(1)}\n\nThe Lantern budget is S$9m.` });
    await brain.tend({ skills: false });
    expect(await claims(brain, 'Lantern')).toEqual([{ text: 'The Lantern budget is S$9m.', status: 'current' }]);
    expect((await brain.overview()).pending).toBe(0);
  });
});
