/** catalogue.json lists what others use, each with the tests that fail when it breaks. The names come from the code, so nothing is forgotten. */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { afterAll, expect, it } from 'vitest';
import * as sdk from '../src/index.js';
import { office } from './office.js';

const { db, app, keys, agent } = await office();
afterAll(() => db.close());
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const catalogue = JSON.parse(read('catalogue.json')) as Record<string, Record<string, string[]>>;
const listed = (kind: string) => Object.keys(catalogue[kind] ?? {}).sort();

it('has every tool', async () => {
  expect(listed('tools')).toEqual(await (await agent(keys.owner)).tools());
});
it('has every address', () => {
  // Those for everything (ALL ... *) stand in front of the others, or refuse what is not there.
  expect(listed('endpoints')).toEqual(app.routes.filter((r) => !(r.method === 'ALL' && r.path.endsWith('*'))).map((r) => `${r.method} ${r.path}`).sort());
});
it('has everything that the package exports', () => {
  // What is private to the class for the compiler is still there when it runs.
  const inner = [...read('src/core/brain.ts').matchAll(/^ {2}private (?:get )?(\w+)/gm)].map(([, name]) => name);
  const methods = Object.getOwnPropertyNames(sdk.Brain.prototype).filter((n) => n !== 'constructor' && !inner.includes(n));
  expect(listed('functions')).toEqual([...Object.keys(sdk), ...methods.map((n) => `Brain.${n}`)].sort());
});
it('has every command', () => {
  const { stderr } = (() => { try { return { stderr: execFileSync(process.execPath, ['--import', 'tsx', 'src/cli.ts', 'dance'], { encoding: 'utf8', stdio: 'pipe' }) }; } catch (e) { return e as { stderr: string }; } })();
  expect(listed('commands')).toEqual(/It has: (.+)\. See/.exec(stderr)?.[1]?.split(', ').sort());
});
it('has every panel and page', async () => {
  const { resources } = await (await agent(keys.viewer)).client.listResources();
  const panels = resources.filter((r) => r.uri.startsWith('ui:')).map((r) => r.name);
  // That these are all the pages is checked in the browser, by dashboard.test.ts.
  const pages = [...read('tests/dashboard.test.ts').matchAll(/^ {2}(''|\w+): async \(page\)/gm)].map(([, name]) => `page "${name === "''" ? '' : name}"`);
  expect(listed('panels')).toEqual([...panels, ...pages, 'agents', 'your brains'].sort());
});
it('every manifest names the same release', () => {
  const manifests = ['package.json', 'plugin/plugin.json', 'plugin/.claude-plugin/plugin.json', 'plugin/.antigravity-plugin/plugin.json'];
  expect(manifests.map((path) => (JSON.parse(read(path)) as { version: string }).version)).toEqual(manifests.map(() => sdk.VERSION));
  expect(read('CHANGELOG.md')).toContain(`## ${sdk.VERSION}\n`);
});
