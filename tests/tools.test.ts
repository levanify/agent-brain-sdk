/**
 * Every tool an agent has: that it does what it is for, for whom, and that the owner can see afterwards that it was used.
 * A tool without an example here does not compile.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Brain } from '../src/core/brain.js';
import { TOOLS, type ToolName } from '../src/server/tools.js';
import { office } from './office.js';
import { stock, type Stock } from './stock.js';

const o = await office();
const { db, app, by, log, people, acme, mei, arjun, sofia, zed } = o;
const s = await stock(o);
beforeEach(() => s.back());
afterAll(() => db.close());

interface Example {
  /** What an agent sends, besides which brain. */
  ask(s: Stock): Record<string, unknown>;
  says: RegExp;
  /** The id that the owner sees in the list of what agents did. */
  item(s: Stock): string;
  /** What is different afterwards. Without it, nothing may be. */
  leaves?(s: Stock): Promise<void>;
  /** What the same call says a second time, if not the same. */
  again?: RegExp;
  /** Something the tool does not take. */
  wrong: Record<string, unknown>;
}
const seen = (id: string) => s.ask(sofia, 'GET', `/open/${id}`);
const EXAMPLES: Record<ToolName, Example> = {
  search: { ask: () => ({ query: 'Kestrel supplies cranes' }), says: /Kestrel supplies the cranes\./, item: (x) => x.id, wrong: { query: 7 } },
  entities: { ask: () => ({ type: 'organisation' }), says: /Kestrel \(e_[0-9a-f]{16}\): organisation/, item: (x) => x.id, wrong: { page: 0 } },
  open: { ask: (x) => ({ id: `${x.ids.note}#0` }), says: /Osprey tests them/, item: (x) => x.ids.note, wrong: { id: 'x'.repeat(5000) } },
  related: { ask: (x) => ({ from: x.ids.kestrel, hops: 1 }), says: /--supplies--> cranes/, item: (x) => x.ids.kestrel, wrong: { from: 'Kestrel', hops: 99 } },
  feed: { ask: () => ({ items: [{ key: 'gate', kind: 'note', title: 'Gate', text: 'The gate opens at nine.' }] }), says: /added/, again: /unchanged/, item: (x) => x.id, wrong: { items: [{ title: 'No text' }] },
    leaves: async () => expect(await s.ask(sofia, 'POST', '/every', { query: 'gate' })).toMatchObject({ total: 1, sources: [{ title: 'Gate' }] }) },
  feeding_plan: { ask: (x) => ({ done: x.ids.rule }), says: /Bring mail about cranes|noted|finished/i, item: (x) => x.id, wrong: { check: 'x'.repeat(9999) },
    leaves: async () => expect((await s.ask<{ rules: { lastRunAt: string | null }[] }>(sofia, 'GET', '/rules')).rules[0]?.lastRunAt).toEqual(expect.any(String)) },
  correct: { ask: (x) => ({ claim: x.ids.claim, text: 'Kestrel leases the cranes.', why: 'The contract says so.' }), says: /c_[0-9a-f]{16}/, again: /./, item: (x) => x.ids.claim, wrong: { claim: 5 },
    leaves: async (x) => expect(await seen(x.ids.claim)).toMatchObject({ claim: { status: 'past' } }) },
};
const names = Object.keys(EXAMPLES) as ToolName[];
const TRACE = '6d0e3f6e-2f0b-4c0e-9a3e-1f2d3c4b5a69';

/** Calls a tool as Agent Kit does, with a trace, and tells what was reported about it. */
async function use(token: string, name: string, args: Record<string, unknown>) {
  const before = people.actions.length;
  const r = await app.request('http://brain.test/mcp', {
    method: 'POST', headers: { ...by(token), 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18', 'x-kit-trace': TRACE },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
  });
  const raw = await r.text();
  const reply = JSON.parse(/^data: (.*)$/m.exec(raw)?.[1] ?? raw) as { error?: { message: string }; result?: { isError?: boolean; content: { text: string }[]; _meta?: { kit?: object; brain?: object } } };
  const { _meta: about, content, isError } = reply.result ?? {};
  return { text: content?.map((c) => c.text).join('\n') ?? reply.error?.message ?? '', failed: !content || !!isError, kit: about?.kit, brain: about?.brain, reported: people.actions.slice(before) };
}
const tokens = { owner: people.allow(mei.id), editor: people.allow(arjun.id), viewer: people.allow(sofia.id), reader: people.allow(mei.id, { scopes: ['read'] }), stranger: people.allow(zed.id) };
const report = (action: string, outcome: string, person: string, item?: string) => [expect.objectContaining({ action, outcome, person, organization: acme, trace: TRACE, item, ms: expect.any(Number) as unknown }) as unknown];
const kept = async () => (await s.holds()).filter((r) => !r.startsWith('audit '));

describe('tools', () => {
  it.each(names)('%s does what it says, and is reported once', async (name) => {
    const e = EXAMPLES[name];
    const args = { brain: s.id, ...e.ask(s) };
    const before = await kept();
    const first = await use(tokens.editor, name, args);
    expect(first).toMatchObject({ failed: false, text: expect.stringMatching(e.says) as unknown, brain: { id: s.id, name: 'Stock' }, reported: report(name, 'ok', arjun.id, e.item(s)) });
    const after = await kept();
    if (e.leaves) { expect(after).not.toEqual(before); await e.leaves(s); } else expect(after).toEqual(before);

    const second = await use(tokens.editor, name, args);
    expect(second.text).toMatch(e.again ?? e.says);
    expect(second.reported).toHaveLength(1);
    // A feed or a correction that is sent twice, as after a lost answer, is done once.
    if (name !== 'feeding_plan') expect(await kept()).toEqual(after);
  });

  it.each(names)('%s is refused to whoever may not, which is reported too', async (name) => {
    const args = { brain: s.id, ...EXAMPLES[name].ask(s) };
    const before = await s.holds();
    const out = await use(tokens.stranger, name, args);
    const item = EXAMPLES[name].item(s);
    // What they named is told, the brain that they may not know of is not.
    expect(out).toMatchObject({ failed: true, reported: report(name, 'refused', zed.id, item === s.id ? undefined : item) });
    expect(out.text).not.toMatch(/Stock|Kestrel|Osprey/);
    for (const who of ['viewer', 'reader'] as const) {
      const r = await use(tokens[who], name, args);
      expect([who, r.failed], who).toEqual([who, TOOLS[name].needs === 'editor']);
      expect(r.reported).toEqual(report(name, r.failed ? 'refused' : 'ok', who === 'viewer' ? sofia.id : mei.id, r.failed ? undefined : EXAMPLES[name].item(s)));
    }
    expect(await s.holds()).toEqual(before);
  });

  it.each(names)('%s says what is wrong with a call, and does nothing', async (name) => {
    const before = await s.holds();
    const r = await use(tokens.editor, name, { brain: s.id, ...EXAMPLES[name].wrong });
    // A panel then keeps what it shows.
    expect(r).toMatchObject({ failed: true, kit: { refused: 'request' }, reported: report(name, 'refused', arjun.id) });
    expect(r.text).not.toBe('');
    expect(await s.holds()).toEqual(before);
  });

  it.each(names)('%s that breaks down is reported, and says no more than that', async (name) => {
    const inner = (Object.getOwnPropertyNames(Brain.prototype) as (keyof Brain)[]).filter((m) => ['search', 'directory', 'open', 'related', 'feed', 'rules', 'ranRule', 'correct'].includes(m));
    const spies = inner.map((m) => vi.spyOn(Brain.prototype, m as 'search').mockRejectedValue(new Error('disk full at /var/lib/brain')));
    const r = await use(tokens.editor, name, { brain: s.id, ...EXAMPLES[name].ask(s) });
    for (const spy of spies) spy.mockRestore();
    // Nobody knows how far it got, and the agent must know that.
    expect(r).toMatchObject({ failed: true, text: 'Something went wrong on the server.', kit: { unconfirmed: true }, reported: report(name, 'failed', arjun.id, EXAMPLES[name].item(s)) });
    expect(log.at(-1)).toContain('disk full');
  });

  it('are offered by what the person may do, and by what they let the agent do', async () => {
    const offered = async (token: string) => (await o.agent(token)).tools();
    const reads = names.filter((n) => TOOLS[n].needs === 'viewer').sort();
    expect(await offered(tokens.viewer)).toEqual(reads);
    expect(await offered(tokens.reader)).toEqual(reads);
    expect(await offered(tokens.editor)).toEqual([...names].sort());
    expect(await offered(tokens.owner)).toEqual([...names].sort());
  });
  it('that do not exist are not reported: their name is something that somebody wrote', async () => {
    expect(await use(tokens.editor, 'the maple file', {})).toMatchObject({ failed: true, reported: [] });
  });
  it('report ids only, never what was asked or found', async () => {
    const all = JSON.stringify(await Promise.all([['search', { query: 'maple Kestrel' }], ['open', { id: 'Kestrel' }], ['related', { from: 'Kestrel' }], ['open', { id: 'the maple file' }], ['correct', { claim: 'maple', text: 'maple' }]].map(async ([name, args]) => (await use(tokens.editor, name as string, { brain: s.id, ...args as object })).reported)));
    expect(all).toContain('"action":"open"');
    expect(all).not.toMatch(/maple|Kestrel/i);
  });
});
