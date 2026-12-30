/** Every page of the dashboard in a real browser, as people use it, with the real server behind it. */
import { fileURLToPath } from 'node:url';
import type { Page } from 'playwright';
import { afterAll, beforeEach, expect, it } from 'vitest';
import { browser } from './browser.js';
import { answer, ORIGIN } from './helpers.js';
import { office } from './office.js';
import { stock } from './stock.js';

const [chrome, o] = await Promise.all([browser(), office(fileURLToPath(new URL('../web', import.meta.url)))]);
const { db, app, model, mei, sofia, made } = o;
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
