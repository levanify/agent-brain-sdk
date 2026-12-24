import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, expect, it } from 'vitest';

const node = ['--import', 'tsx', fileURLToPath(new URL('../src/cli.ts', import.meta.url))];
let env: NodeJS.ProcessEnv;
let server: ChildProcess | undefined;
beforeAll(async () => {
  const free = createServer().listen(0, '127.0.0.1');
  await new Promise((done) => free.once('listening', done));
  const address = free.address();
  await new Promise((done) => free.close(done));
  // Nothing of the person running the tests: not their brain, their key or their model.
  env = { PATH: process.env.PATH, AGENT_BRAIN_HOME: await mkdtemp(join(tmpdir(), 'brain-cli-')), PORT: String(typeof address === 'object' && address ? address.port : 0) };
});
afterAll(() => { server?.kill(); });

const cli = async (...args: string[]) => (await promisify(execFile)(process.execPath, [...node, ...args], { env })).stdout;

it('makes a brain, serves it, takes in a file and finds it again', async () => {
  expect(await cli('init', 'team', '--as', 'Mei')).toMatch(/owner key, shown once:\n {2}ab_/);
  server = spawn(process.execPath, [...node, 'serve'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise<void>((ready, fail) => { server!.stdout!.once('data', () => ready()); server!.once('exit', (code) => fail(new Error(`The server ended with ${code}.`))); });
  const file = join(env.AGENT_BRAIN_HOME!, 'crane.md');
  await writeFile(file, '# Crane permit\n\nThe permit for the harbour crane is due in May.');
  expect(await cli('feed', file)).toMatch(/^added {5}Crane permit {2}s_/);
  expect(await cli('feed', file)).toMatch(/^unchanged/);
  expect(await cli('search', 'harbour', 'crane')).toContain('is due in May');
  expect(await cli('review')).toBe('Nothing is waiting.\n');
}, 120_000);
it('says what is wrong and fails, rather than going on', async () => {
  env.AGENT_BRAIN_MONTHLY_TOKENS = 'lots';
  await expect(cli('serve')).rejects.toMatchObject({ code: 2, stderr: 'AGENT_BRAIN_MONTHLY_TOKENS: must be a whole number, like 5000000\n' });
  delete env.AGENT_BRAIN_MONTHLY_TOKENS;
  await expect(cli('dance')).rejects.toMatchObject({ code: 2 });
}, 60_000);
