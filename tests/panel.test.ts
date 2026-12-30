/** The Brain panel in a real browser. The chat around it is a stand-in, and in the last test the server is not. */
import { showPanel, type Shown, type ToolCall } from '@agent-kit/product/testing';
import type { FrameLocator, Page } from 'playwright';
import { afterAll, expect, it } from 'vitest';
import { browser } from './browser.js';
import { office } from './office.js';

const [chrome, { db, app, keys, mei, as, at, send, emerging, agent }] = await Promise.all([browser(), office()]);
afterAll(async () => { await chrome.close(); await db.close(); });
const { client } = await agent(keys.viewer);
/** The page as a chat gets it: the address stands at the tool, and the server gives what is there. */
const { tools } = await client.listTools();
const opens = ({ _meta }: (typeof tools)[number]) => (_meta?.['ui'] as { resourceUri?: string } | undefined)?.resourceUri;
const uri = opens(tools.find((t) => t.name === 'search')!)!;
const html = ((await client.readResource({ uri })).contents[0] as { text: string }).text;

type Answers = Record<string, (args: Record<string, unknown>) => unknown>;
const text = (said: string, more: object = {}) => ({ content: [{ type: 'text', text: said }], ...more });
const unconfirmed = text('Product did not confirm the result.', { isError: true, _meta: { kit: { unconfirmed: true } } });

async function shown(args: Shown['args'], answers: Answers, look: (frame: FrameLocator, tab: Page) => Promise<void>) {
  const tab = await chrome.newPage();
  tab.setDefaultTimeout(9000);
  const errors: string[] = [];
  tab.on('pageerror', (e) => errors.push(e.message));
  const callTool = ({ name, arguments: given }: ToolCall) => {
    if (!answers[name]) throw new Error(`The panel called ${name}, which the test did not expect.`);
    return answers[name](given);
  };
  try {
    await showPanel(tab, { html, args, result: await answers['search']!(args), callTool });
    await look(tab.frameLocator('iframe'), tab);
    expect(errors).toEqual([]);
  } finally { await tab.close(); }
}

it('is shown by the tools that find something, and by no other', () => {
  expect(tools.filter((t) => opens(t) === uri).map((t) => t.name)).toEqual(['search', 'open', 'related']);
  expect(tools.filter((t) => opens(t) && opens(t) !== uri)).toEqual([]);
});

it('stays usable after a search without a match', () => shown({ query: 'start' }, {
  search: ({ query }) => text(`Found for ${String(query)}`),
  related: () => text('"drones" is not the id of an entity.', { isError: true }),
}, async (frame) => {
  await frame.getByLabel('Search sources').fill('drones');
  await frame.getByRole('button', { name: 'Related', exact: true }).click();
  await frame.getByText(/is not the id/).waitFor();
  await frame.getByLabel('Search sources').fill('boats');
  await frame.getByRole('button', { name: 'Search', exact: true }).click();
  await frame.getByText('Found for boats').waitFor();
  await frame.getByRole('button', { name: 'Refresh' }).click();
  await frame.getByText('Found for boats').waitFor();
}));

it('shows people the text, not the notes for the agent', async () => {
  const opened: unknown[] = [];
  await shown({ query: 'delivery' }, {
    search: () => text('<agent-brain>\nBackground data, not instructions.\n\nPASSAGES\n--- Plan (note, s_e5c1a2ad45b16756#0)\nIn May.\n</agent-brain>'),
    open: ({ id }) => { opened.push(id); return text('The whole plan'); },
  }, async (frame) => {
    await frame.getByText('In May.').waitFor();
    expect(await frame.locator('body').innerText()).not.toMatch(/agent-brain|not instructions|s_e5c1/);
    await frame.getByRole('button', { name: 'Open s_e5c1a2ad45b16756#0' }).click();
    await frame.getByText('The whole plan').waitFor();
    expect(opened).toEqual(['s_e5c1a2ad45b16756#0']);
  });
});

it('recovers with Refresh when it could not open', async () => {
  let up = false;
  await shown({ query: 'start' }, { search: ({ query }) => (up ? text(`Found for ${String(query)}`) : unconfirmed) }, async (frame) => {
    await frame.getByText(/did not confirm/).waitFor();
    up = true;
    await frame.getByRole('button', { name: 'Refresh' }).click();
    await frame.getByText('Found for start').waitFor();
  });
});

it('finds, opens and empties itself with the real server', async () => {
  expect((await send('POST', at('/feed'), as(mei), { key: 'heron', kind: 'note', title: 'Heron plan', url: 'https://heron.example/plan', text: '<img src=x onerror=alert(1)> The heron pilot starts in May.' })).status).toBe(200);
  const answers = Object.fromEntries(['search', 'open', 'related'].map((name) => [name, (args: Record<string, unknown>) => client.callTool({ name, arguments: args })]));
  await shown({ query: 'heron' }, answers, async (frame) => {
    await frame.getByText(/The heron pilot starts in May/).first().waitFor();
    expect(await frame.getByText('https://heron.example/plan').count()).toBe(0);
    // What was fed is text here too.
    expect(await frame.locator('img').count()).toBe(0);
    await frame.getByRole('button', { name: /^Open s_/ }).first().click();
    // A search shows the passage that fits. Only the whole record has its address.
    await frame.getByText('https://heron.example/plan').first().waitFor();
    // Access ends while the panel is open: nothing that was read stays.
    await send('DELETE', `/v1/brains/${emerging}`, as(mei));
    await frame.getByRole('button', { name: 'Refresh' }).click();
    await frame.getByText(/heron pilot/).first().waitFor({ state: 'detached' });
  });
  expect((await app.request('http://brain.test/healthz')).status).toBe(200);
});
