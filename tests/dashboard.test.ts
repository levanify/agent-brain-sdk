/** Every page of the dashboard in a real browser, as people use it, with the real server behind it. */
import { fileURLToPath } from 'node:url';
import type { Page } from 'playwright';
import { afterAll, beforeEach, expect, it } from 'vitest';
import { browser } from './browser.js';
import { ORIGIN } from './helpers.js';
import { office } from './office.js';
import { stock } from './stock.js';

const [chrome, o] = await Promise.all([browser(), office(fileURLToPath(new URL('../web', import.meta.url)))]);
const { db, app, mei, sofia } = o;
const s = await stock(o);
beforeEach(() => s.back());
afterAll(async () => { await chrome.close(); await db.close(); });

/** Opens an address as somebody, and fails on any error that the page did not show. */
async function visit(who: { cookie: string } | null, hash: string, look: (page: Page) => Promise<void>) {
  const page = await chrome.newPage();
  page.setDefaultTimeout(9000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => { void d.accept(); });
  await page.route(`${ORIGIN}/**`, async (route) => {
    const request = route.request();
    const body = request.postDataBuffer();
    const r = await app.request(request.url(), { method: request.method(), headers: { ...await request.allHeaders(), ...(who && { cookie: who.cookie }) }, ...(body && { body: new Uint8Array(body) }) });
    await route.fulfill({ status: r.status, headers: Object.fromEntries(r.headers), body: Buffer.from(await r.arrayBuffer()) });
  });
  try {
    await page.goto(`${ORIGIN}/${hash}`);
    await look(page);
    expect(errors).toEqual([]);
  } finally { await page.close(); }
}
const here = (page: string) => `#/${s.id}/${page}`;
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const said = (page: Page, text: string) => page.locator('#toast').getByText(text).waitFor();

it('says what is wrong with an address instead of staying empty', () => visit(mei, '#/%', async (page) => {
  await page.getByText('This did not work').waitFor();
}));

it('asks who you are, and brings you back to the page you wanted', () => visit(null, here('review'), async (page) => {
  const door = page.getByRole('link', { name: 'Sign in' });
  await door.waitFor();
  expect(await door.getAttribute('href')).toBe(`/access/signin?return=${encodeURIComponent(`/#/${s.id}/review`)}`);
}));

const text = (page: Page, words: string | RegExp) => page.getByText(words).first().waitFor();
/** The pages about one brain: what each shows, and what is different on the server after its buttons were used. */
const PAGES: Record<string, (page: Page) => Promise<void>> = {
  '': async (page) => {
    await text(page, 'Latest sources');
    await page.getByLabel('Ask the brain').fill('Kestrel supplies cranes');
    await button(page, 'Ask').click();
    await text(page, 'What the brain knows');
    await text(page, 'Kestrel supplies the cranes.');
    // Put right where it stands, with the reason.
    await button(page, 'Correct').first().click();
    const form = page.locator('li.claim form').filter({ visible: true });
    await form.getByLabel('What is true').fill('Kestrel leases the cranes.');
    await form.getByRole('button', { name: 'Correct', exact: true }).click();
    await said(page, 'Corrected.');
    expect(JSON.stringify(await s.ask(mei, 'POST', '/search', { query: 'Kestrel leases' }))).toContain('Kestrel leases the cranes.');
  },
  map: async (page) => {
    await page.getByLabel('Find').fill('Kestrel');
    await page.getByLabel(/How is it linked to/).fill('cranes');
    await button(page, 'Show').click();
    await text(page, '1 step');
    await text(page, 'Kestrel supplies the cranes.');
    await page.goBack();
    await page.getByLabel('Show links with').selectOption('1');
    await page.waitForURL(/sources=1/);
    await page.locator('svg text', { hasText: 'Kestrel' }).waitFor();
  },
  things: async (page) => {
    await page.getByRole('link', { name: 'Skylark' }).waitFor();
    await page.getByLabel('Show').selectOption('product');
    await page.getByRole('link', { name: 'Skylark' }).waitFor({ state: 'detached' });
    await page.getByRole('link', { name: 'cranes' }).waitFor();
  },
  thing: async (page) => {
    await text(page, 'Includes');
    await button(page, 'Separate').click();
    await said(page, 'Separated.');
    expect(await s.ask(mei, 'GET', `/entities/${s.ids.kestrel}/merged`)).toEqual({ merged: [] });
  },
  sources: async (page) => {
    await page.getByLabel('Choose Quote 1').check();
    await button(page, 'Remove 1').click();
    // What is linked is shown first, and stays if they say so.
    const asked = page.getByRole('dialog');
    await asked.getByText('Quote 2').waitFor();
    await asked.getByRole('checkbox').uncheck();
    await asked.getByRole('button', { name: 'Remove' }).click();
    await said(page, 'Removed 1 source');
    expect((await s.ask<{ sources: { title: string }[] }>(mei, 'GET', '/sources')).sources.map((x) => x.title).sort()).toEqual(['Cranes', 'Quote 2']);
  },
  filters: async (page) => {
    const mine = page.locator('main form').first();
    await mine.getByRole('button', { name: 'Add a rule' }).click();
    await mine.getByLabel('is from').fill('osprey.example');
    await mine.getByRole('button', { name: 'Save' }).click();
    await said(page, 'Saved.');
    expect(await s.ask(mei, 'GET', '/policies')).toMatchObject({ mine: { filters: [{ do: 'leave_out', from: ['osprey.example'] }] } });
  },
  source: async (page) => {
    await page.locator('.original').getByText('Quote 1 is S$9,000.').waitFor();
    await page.getByRole('link', { name: 'Quote 2' }).waitFor();
    expect(await page.getByRole('link', { name: /^Original/ }).getAttribute('href')).toBe(s.at(`/sources/${s.ids.file}/file`));
    await button(page, 'Remove').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Keep' }).click();
    expect(await s.ask(mei, 'GET', `/open/${s.ids.file}`)).toMatchObject({ kind: 'source' });
  },
  feeding: async (page) => {
    await page.locator('input[type=file]').setInputFiles({ name: 'gate.txt', mimeType: 'text/plain', buffer: Buffer.from('The gate opens at nine.') });
    await text(page, ': added');
    await page.getByLabel('Title').fill('Tea with Mei');
    await page.getByLabel('What happened').fill('<img src=x onerror=alert(1)> The heron is grey.');
    await button(page, 'Add the note').click();
    await said(page, 'Added.');
    await button(page, 'Dismiss').click();
    await text(page, 'No open questions.');
    expect((await s.ask<{ sources: { title: string }[] }>(mei, 'GET', '/sources')).sources.map((x) => x.title)).toEqual(expect.arrayContaining(['gate', 'Tea with Mei']));
  },
  review: async (page) => {
    await text(page, 'Are "Kestrel" and "Skylark" the same organisation?');
    await button(page, 'They are different').click();
    await text(page, 'Nothing is waiting.');
    expect((await s.holds()).filter((r) => r.startsWith('merges') && r.includes('"rejected"'))).toHaveLength(1);
  },
  skill: async (page) => { await text(page, 'Use when a crane arrives.'); await text(page, 'Look at it.'); },
  settings: async (page) => {
    await page.getByLabel('Name', { exact: true }).first().fill('Renamed');
    await button(page, 'Save').click();
    await said(page, 'Saved.');
    await text(page, 'Renamed');
    expect(await s.ask(mei, 'GET', '/overview')).toMatchObject({ brain: { name: 'Renamed' } });
    await page.getByLabel('Type its name to delete it').fill('Stock');
    await button(page, 'Delete it').click();
    await said(page, 'That is not its name.');
    await page.getByLabel('Type its name to delete it').fill('Renamed');
    await button(page, 'Delete it').click();
    await page.getByRole('heading', { name: 'Your brains' }).waitFor();
    expect(await s.holds()).toEqual([]);
  },
};
const ID: Record<string, string> = { thing: s.ids.kestrel, source: s.ids.file, skill: s.ids.skill };

it('has every page of a brain in the table', () => visit(mei, '#/', async (page) => {
  const pages = await page.evaluate<string[]>('import("/brain.js").then(({ pagesOf }) => Object.keys(pagesOf({ me: { role: "owner" }, brain: { id: "" }, model: {}, on: {} }, () => {})))');
  expect(pages.sort()).toEqual(Object.keys(PAGES).sort());
}));
it.each(Object.keys(PAGES))('page "%s" shows what it is for, and its buttons work', (name) => visit(mei, here(ID[name] ? `${name}/${ID[name]}` : name), PAGES[name]!));

it('keeps what was typed when something beside it is pressed', async () => {
  await s.ask(mei, 'POST', '/feed', { key: 'gate', title: 'Gate', text: 'The gate opens at nine.' });
  await visit(mei, here('feeding'), typing);
});
async function typing(page: Page) {
  const typed = async () => [await page.getByLabel('Title').inputValue(), await page.getByLabel('What happened').inputValue()];
  await page.getByLabel('Title').fill('Coffee');
  await page.getByLabel('What happened').fill('The price will rise in June.');
  await button(page, 'Dismiss').click();
  await text(page, 'No open questions.');
  await page.getByText('Add a rule').click();
  await page.getByLabel('Name', { exact: true }).fill('Vendor mail');
  await page.getByLabel(/What your agent should bring/).fill('Bring mail about vendors.');
  await button(page, 'Add the rule').click();
  await text(page, 'Vendor mail');
  await button(page, 'Remove').first().click();
  await said(page, 'Rule removed.');
  await button(page, 'Read 1 now').click();
  await button(page, 'Read 1 now').waitFor({ state: 'hidden' });
  expect(await typed()).toEqual(['Coffee', 'The price will rise in June.']);
  expect(await page.getByLabel(/What your agent should bring/).inputValue()).toBe('');
  // Two forms on one page: what one saves leaves the other as it is.
  await page.goto(`${ORIGIN}/${here('filters')}`);
  const keep = page.getByLabel(/Which emails to keep/);
  await keep.nth(0).fill('Only contracts.');
  await keep.nth(1).fill('Nothing about pay.');
  await button(page, 'Save').first().click();
  await said(page, 'Saved.');
  await page.waitForLoadState('networkidle');
  expect([await keep.nth(0).inputValue(), await keep.nth(1).inputValue()]).toEqual(['Only contracts.', 'Nothing about pay.']);
}

it('makes a brain, and shows how to connect an agent to it', () => visit(sofia, '#/', async (page) => {
  await page.getByLabel('Name').fill('Sofia keeps this');
  await button(page, 'Create the brain').click();
  await text(page, 'This brain is empty.');
  await page.getByRole('link', { name: 'Agents' }).click();
  await text(page, `claude mcp add --transport http brain ${ORIGIN}/mcp`);
}));
it('offers a viewer nothing that they may not do', async () => {
  for (const name of ['', 'sources', 'feeding', 'settings', `source/${s.ids.file}`, `thing/${s.ids.kestrel}`]) await visit(sofia, here(name), async (page) => {
    await page.locator('main').waitFor();
    expect(await page.locator('main').getByRole('button', { name: /Correct|Remove|Save|Add|Separate|Dismiss|Delete|Switch|Read/ }).count(), name).toBe(0);
    expect(await page.getByRole('link', { name: 'Review' }).count()).toBe(0);
  });
});
it('shows what was fed as text, never as markup', async () => {
  const markup = '<img src=x onerror="window.ran = true"> the heron';
  await s.ask(mei, 'POST', '/feed', { key: 'x', title: markup, text: markup });
  for (const name of ['sources', '?q=heron']) await visit(mei, here(name), async (page) => {
    await page.getByText('<img src=x').first().waitFor();
    expect(await page.locator('main img').count()).toBe(0);
  });
});
it('keeps the page that was opened last when an earlier one is slow', () => visit(mei, here('review'), async (page) => {
  await text(page, 'Are "Kestrel"');
  let go = () => {};
  const held = new Promise<void>((done) => { go = done; });
  await page.route('**/terms', async (route) => { await held; await route.fallback(); });
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('link', { name: 'Sources' }).click();
  await page.getByRole('heading', { name: 'Sources' }).waitFor();
  const answered = page.waitForResponse('**/terms');
  go();
  await answered;
  await page.evaluate(() => new Promise((done) => { setTimeout(done, 50); }));
  expect(await page.locator('h1').textContent()).toBe('Sources');
}));
