/** The package inside your own server: every method of a brain, for each role, and what else it exports. */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { docParser, listBrains, openBrain, projectOf, RANK, SCOPE, startWorker, systemCaller, TRUST, trustName, type Role } from '../src/index.js';
import { Brain, type Models } from '../src/index.js';
import { answer, ORIGIN, Scripted } from './helpers.js';
import { office } from './office.js';
import { eml, stock } from './stock.js';

const o = await office();
const { db, files, people, mei, arjun, olga, sofia, zed } = o;
const s = await stock(o);
const { ids } = s;
beforeEach(() => s.back());
afterAll(() => db.close());

const model = new Scripted();
const models: Models = { organiser: model, embedder: null, files };
const who = async (person: { id: string }) => (await people.identity(person.id))!;
const as = async (person: { id: string }) => new Brain(db, models, await openBrain(db, await who(person), s.id));
/** The agent of somebody, as this package sees it once its token was read. */
const agentOf = async (person: { id: string }, scopes: ('read' | 'write')[] = ['read', 'write']) => {
  const agent = await people.agent(new Request(`${ORIGIN}/mcp`, { headers: { authorization: `Bearer ${people.allow(person.id, { scopes })}` } }));
  if (agent instanceof Response) throw new Error('Not let in.');
  return new Brain(db, models, await openBrain(db, agent, s.id));
};

interface Method { needs: Role; person?: true; /** How it is refused, if not as forbidden. */ refused?: 'not_found'; call(b: Brain): unknown; gives: unknown }
const has = (...parts: object[]) => expect.arrayContaining(parts.map((p) => expect.objectContaining(p) as object)) as unknown;
const a = (kind: string) => expect.stringMatching(new RegExp(`^${kind}_[0-9a-f]{16}$`)) as unknown;
/** Left out: what a brain says about itself, which asks nobody. A method that is not here does not compile. */
const METHODS: Record<Exclude<keyof Brain, 'caller' | 'may'>, Method> = {
  organises: { needs: 'viewer', call: (b) => b.organises(), gives: true },
  overview: { needs: 'viewer', call: (b) => b.overview(), gives: { sources: 3, claims: 3 } },
  search: { needs: 'viewer', call: (b) => b.search({ query: 'Kestrel supplies cranes' }), gives: { claims: has({ id: ids.claim }) } },
  every: { needs: 'viewer', call: (b) => b.every({ query: 'quote' }), gives: { total: 2 } },
  outlines: { needs: 'viewer', call: async (b) => {
    const { id } = await (await as(arjun)).feed({ key: 'book', title: 'Handbook', text: ['Cranes', 'Engines', 'Permits'].map((h) => `# ${h}\n\n${`About ${h.toLowerCase()} there is much to say. `.repeat(400)}`).join('\n\n') });
    return b.outlines([id!, ids.note, 'nonsense']);
  }, gives: [expect.objectContaining({ title: 'Handbook' }) as unknown] },
  open: { needs: 'viewer', call: (b) => b.open(`${ids.note}#0`), gives: { kind: 'source', passage: 0, source: { id: ids.note } } },
  openMany: { needs: 'viewer', call: (b) => b.openMany({ ids: [ids.note, 's_0000000000000000'] }), gives: { items: [{ id: ids.note, status: 'read' }, { status: 'unavailable' }] } },
  related: { needs: 'viewer', call: (b) => b.related('Kestrel', { to: 'cranes' }), gives: { links: [{ hop: 1, claim: { id: ids.claim } }] } },
  entities: { needs: 'viewer', call: (b) => b.entities({ words: 'sky' }), gives: [{ id: ids.skylark }] },
  directory: { needs: 'viewer', call: (b) => b.directory({ type: 'organisation', limit: 1 }), gives: { total: 2, entities: [{}] } },
  graph: { needs: 'viewer', call: (b) => b.graph({ sources: 1 }), gives: { nodes: has({ id: ids.kestrel }) } },
  sources: { needs: 'viewer', call: (b) => b.sources(1), gives: [{ id: expect.any(String) as unknown }] },
  skills: { needs: 'viewer', call: (b) => b.skills(), gives: [{ id: ids.skill }] },
  terms: { needs: 'viewer', call: (b) => b.terms(), gives: has({ of: 'relation', name: 'supplies' }) },
  feed: { needs: 'editor', call: (b) => b.feed({ key: 'gate', title: 'Gate', text: 'It opens at nine.' }), gives: { status: 'added', id: a('s') } },
  feedFile: { needs: 'editor', call: (b) => b.feedFile('9.eml', eml(9)), gives: { status: 'added', title: 'Quote 9' } },
  file: { needs: 'viewer', call: (b) => b.file(ids.file), gives: { name: '1.eml', bytes: eml(1) } },
  link: { needs: 'viewer', call: async (b) => new Uint8Array(await (await o.send('GET', `/files/${await b.link({ fetch: ids.file })}`.replace(/.*\/files\//, '/files/'))).arrayBuffer()), gives: eml(1) },
  known: { needs: 'viewer', call: (b) => b.known(['cranes', 'mail:q1@kestrel', 'boats']), gives: expect.toSatisfy((k: string[]) => k.length === 2 && !k.includes('boats')) },
  rules: { needs: 'viewer', call: (b) => b.rules(), gives: [{ id: ids.rule }] },
  addRule: { needs: 'editor', call: (b) => b.addRule({ name: 'Boats', instructions: 'Bring boats.' }), gives: a('r') },
  removeRule: { needs: 'editor', call: async (b) => { await b.removeRule(ids.rule); return b.rules(); }, gives: [] },
  // Whoever follows a rule says when they did, and nobody else.
  ranRule: { needs: 'editor', refused: 'not_found', call: async (b) => { await b.ranRule(ids.rule); return b.rules(); }, gives: [{ lastRunAt: expect.any(String) as unknown }] },
  gaps: { needs: 'viewer', call: (b) => b.gaps(), gives: [{ id: ids.gap }] },
  closeGap: { needs: 'editor', call: async (b) => { await b.closeGap(ids.gap); return b.gaps(); }, gives: [] },
  correct: { needs: 'editor', call: (b) => b.correct(ids.claim, { text: 'Kestrel leases the cranes.' }), gives: { claimId: a('c') } },
  erase: { needs: 'editor', person: true, call: (b) => b.erase(ids.file, { linked: false }), gives: { sources: [ids.file] } },
  linked: { needs: 'viewer', call: (b) => b.linked(ids.file), gives: { around: [{ id: ids.reply }] } },
  removeClaim: { needs: 'editor', person: true, call: async (b) => { await b.removeClaim(ids.claim); return b.open(ids.claim).catch((e: Error) => e.message); }, gives: `There is no claim ${ids.claim}.` },
  look: { needs: 'viewer', call: (b) => b.look({ show: 'emails' }), gives: { total: 2 } },
  policies: { needs: 'viewer', call: (b) => b.policies(), gives: { brain: { filters: [] } } },
  setPolicy: { needs: 'editor', person: true, call: async (b) => { await b.setPolicy('mine', { screen: 'Only cranes.' }); return b.policies(); }, gives: { mine: { screen: 'Only cranes.' }, brain: { screen: '' } } },
  allow: { needs: 'editor', person: true, call: async (b) => { await b.allow(s.leftOut); return b.look({ show: 'left_out' }); }, gives: { leftOut: [{ allowed: true }] } },
  review: { needs: 'owner', call: (b) => b.review(), gives: [{ id: ids.open }] },
  decide: { needs: 'owner', call: async (b) => { await b.decide({ id: ids.open, approve: false }); return b.review(); }, gives: [] },
  separate: { needs: 'owner', call: async (b) => { await b.separate(ids.osprey); return b.merged(ids.kestrel); }, gives: [] },
  merged: { needs: 'viewer', call: (b) => b.merged(ids.kestrel), gives: [{ id: ids.osprey }] },
  addTerm: { needs: 'owner', call: async (b) => { await b.addTerm({ of: 'topic', name: 'safety', about: 'What keeps people safe' }); return b.terms(); }, gives: has({ of: 'topic', name: 'safety' }) },
  turn: { needs: 'owner', call: async (b) => { await b.turn({ facts: false }); return b.organises(); }, gives: false },
  relabel: { needs: 'owner', call: async (b) => { await b.turn({ labels: true }); return b.relabel(); }, gives: expect.any(Number) },
  update: { needs: 'owner', call: async (b) => { await b.update({ purpose: 'Cranes' }); return (await as(sofia)).caller.brain; }, gives: { name: 'Stock', purpose: 'Cranes' } },
  delete: { needs: 'owner', call: async (b) => { await b.delete(); return [await s.holds(), await files.get(`${s.id}/${ids.file}`)]; }, gives: [[], null] },
  sharing: { needs: 'viewer', call: (b) => b.sharing().list(), gives: has({ role: 'owner' }) },
  tend: { needs: 'editor', call: (b) => b.tend(), gives: { notRead: null, labelled: null } },
  export: { needs: 'viewer', call: (b) => b.export(), gives: has({ text: expect.stringContaining('Kestrel supplies the cranes.') as unknown }) },
};

describe('a brain in your own server', () => {
  it.each(Object.keys(METHODS) as (keyof typeof METHODS)[])('Brain.%s gives what it says, to those who may', async (name) => {
    const { needs, person, gives, refused: code = 'forbidden' } = METHODS[name];
    const call = (b: Brain) => METHODS[name].call(b);
    const least = { viewer: sofia, editor: arjun, owner: mei }[needs];
    expect({ it: await call(await as(least)) }).toMatchObject({ it: gives });
    await s.back();
    const before = await s.holds();
    const refused = async (b: Brain) => { await expect((async () => call(b))()).rejects.toMatchObject({ code }); };
    if (needs !== 'viewer') { await refused(await as(sofia)); await refused(await agentOf(mei, ['read'])); }
    if (needs === 'owner') { await refused(await as(arjun)); await refused(await agentOf(mei)); }
    if (person) await refused(await agentOf(arjun));
    expect(await s.holds()).toEqual(before);
  });
  it('says whom it is open for, and of whom', async () => {
    const roles = async (b: Brain) => (['viewer', 'editor', 'owner'] as const).filter((r) => b.may(r));
    expect([await roles(await as(sofia)), await roles(await as(arjun)), await roles(await as(mei)), await roles(await agentOf(mei))]).toEqual([['viewer'], ['viewer', 'editor'], ['viewer', 'editor', 'owner'], ['viewer', 'editor']]);
    expect((await as(olga)).caller).toMatchObject({ brain: { id: s.id }, member: { id: olga.id, name: 'Olga', role: 'editor', agent: null } });
    await expect(openBrain(db, await who(zed), s.id)).rejects.toMatchObject({ code: 'not_found' });
    expect((await listBrains(db, await who(sofia))).map((c) => c.brain.name)).toEqual(['Emerging tech', 'Stock']);
  });
  it('tells Agent Access what an agent does with it, given `record`, and nothing of a person or of upkeep', async () => {
    const telling: Models = { ...models, record: (agent, done) => people.record(agent, done) };
    const agent = await agentOf(arjun);
    people.actions.length = 0;
    // One of these uses the other. Only what was asked for is told.
    await new Brain(db, telling, agent.caller).openMany({ ids: [ids.note, ids.file] });
    await new Brain(db, telling, (await as(mei)).caller).open(ids.note);
    await new Brain(db, telling, await systemCaller(db, s.id)).tend();
    expect(people.actions).toEqual([{ action: 'open', outcome: 'ok', item: ids.note, person: arjun.id, organization: agent.caller.brain.organization, ms: expect.any(Number) as unknown }]);
  });
  it('is tended in the background by a caller that may edit and never decides', async () => {
    const upkeep = new Brain(db, models, await systemCaller(db, s.id));
    await expect(upkeep.review()).rejects.toMatchObject({ code: 'forbidden' });
    await expect(systemCaller(db, '00000000-0000-0000-0000-000000000000')).rejects.toMatchObject({ code: 'not_found' });

    await (await as(arjun)).feed({ key: 'heron', title: 'Heron', text: 'Heron sells boats.' });
    await db.admin.query(`update sources set fed_at = now() - interval '1 hour' where brain_id = $1`, [s.id]);
    model.next.length = 0;
    model.say(answer([{ ref: 'E1', name: 'Heron' }], [{ ref: 'C1', subject: 'E1', text: 'Heron sells boats.', quote: 'Heron sells boats' }]));
    const log: string[] = [];
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const stop = startWorker(db, models, (line) => log.push(line));
    // Just the pause before a round. More would also end the patience for the first answer of the database.
    vi.advanceTimersByTime(30_000);
    vi.useRealTimers();
    await expect.poll(async () => (await db.admin.query('select 1 from claims where brain_id = $1 and text = $2', [s.id, 'Heron sells boats.'])).rows.length, { timeout: 15_000 }).toBe(1);
    await stop();
  }, 30_000);
});

describe('what else the package exports', () => {
  it('trust and roles have an order, and names', () => {
    expect(Object.values(RANK)).toEqual([0, 1, 2]);
    expect(TRUST.external).toBeLessThan(TRUST.internal);
    expect(TRUST.internal).toBeLessThan(TRUST.confirmed);
    for (const [name, n] of Object.entries(TRUST)) expect(trustName(n)).toBe(name);
  });
  /** What each condition of a search lets through, of six originals. */
  const CONDITIONS: Record<(typeof SCOPE)[number], [value: unknown, titles: string[]]> = {
    metadata: [{ site: 'Port' }, ['Permit']],
    effectiveOn: ['2025-02-01', ['Permit']],
    kind: [['note'], ['Cranes']],
    file: [['csv'], ['budget']],
    by: ['Olga', ['Permit']],
    from: ['Pat', ['Quote 1', 'Quote 2']],
    subject: ['quote', ['Quote 1', 'Quote 2']],
    threadOf: [ids.file, ['Quote 1', 'Quote 2']],
    to: ['mei@acme.example', ['Quote 1', 'Quote 2']],
    cc: ['sofia@acme.example', ['Site visit']],
    attachment: [['csv'], ['Site visit']],
    person: ['Arjun', ['Site visit', 'budget']],
    after: ['2026-02-01', ['Cranes']],
    before: ['2026-02-01', ['Permit']],
    internal: [true, ['Cranes', 'Permit', 'Site visit', 'budget']],
    about: ['Kestrel', ['Cranes']],
    relation: ['supplies', ['Cranes']],
    within: [ids.note, ['Cranes']],
  };
  it.each(SCOPE)('a search can be limited by "%s"', async (key) => {
    const b = await as(arjun);
    await b.feed({ key: 'permit', title: 'Permit', text: 'Signed.', author: 'Olga', at: '2025-01-01', metadata: { site: 'Port', effectiveAt: '2025-01-01', effectiveUntil: '2025-06-01' } });
    await b.feedFile('visit.eml', new TextEncoder().encode('From: Arjun <arjun@acme.example>\r\nTo: olga@acme.example\r\nCc: sofia@acme.example\r\nSubject: Site visit\r\nMessage-ID: <v@acme>\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=x\r\n\r\n--x\r\nContent-Type: text/plain\r\n\r\nSee you there.\r\n--x\r\nContent-Type: text/csv; name="budget.csv"\r\nContent-Disposition: attachment; filename="budget.csv"\r\n\r\nItem,Cost\r\nCrane,5\r\n--x--\r\n'));
    const [value, titles] = CONDITIONS[key];
    const found = await b.every({ [key]: value });
    expect(found.sources.map((x) => x.title).sort()).toEqual(titles);
  });
  it('hands over the parser of the shared package', async () => {
    const parser = docParser({ url: 'https://parser.example', key: 'k', fetch: async () => new Response('no', { status: 401 }) });
    expect(parser.reads('scan.pdf')).toBe(true);
    await expect(parser.parse('scan.pdf', new Uint8Array([1]))).rejects.toMatchObject({ code: 'refused' });
  });
  it('names the project for Agent Access', () => {
    expect(projectOf('https://brain.example/x')).toEqual({ project: 'brain', origin: 'https://brain.example', resource: 'https://brain.example/mcp', scopes: ['read', 'write'] });
  });
});
