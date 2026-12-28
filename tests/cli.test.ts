import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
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

const run = async (env: NodeJS.ProcessEnv, ...args: string[]) => (await promisify(execFile)(process.execPath, [...node, ...args], { env })).stdout;
const cli = (...args: string[]) => run(env, ...args);

it('makes a brain, serves it, takes in a file and finds it again', async () => {
  await expect(cli('brains')).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining('Run `agent-brain serve`') as string });
  server = spawn(process.execPath, [...node, 'serve'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  const greeting = await new Promise<string>((ready, fail) => { server!.stdout!.once('data', (d: Buffer) => ready(d.toString())); server!.once('exit', (code) => fail(new Error(`The server ended with ${code}.`))); });
  const key = (await readFile(join(env.AGENT_BRAIN_HOME!, 'owner-key'), 'utf8')).trim();
  expect(greeting).toContain(key);
  expect((await stat(join(env.AGENT_BRAIN_HOME!, 'owner-key'))).mode & 0o777).toBe(0o600);
  await expect(cli('gaps')).rejects.toMatchObject({ stderr: expect.stringContaining('agent-brain create') as string });
  expect(await cli('create', 'Team')).toMatch(/^Made the brain "Team"/);
  const file = join(env.AGENT_BRAIN_HOME!, 'crane.md');
  await writeFile(file, '# Crane permit\n\nThe permit for the harbour crane is due in May.');
  const tags = ['--metadata', '{"site":"Port","effectiveAt":"2025-01-01"}'];
  expect(await cli('feed', file, ...tags)).toMatch(/^added {5}Crane permit {2}s_/);
  expect(await cli('feed', file, ...tags)).toMatch(/^unchanged/);
  expect(await cli('search', 'harbour', 'crane', '--metadata', '{"site":"Port"}', '--effective-on', '2025-02-01')).toContain('is due in May');
  expect(await cli('review')).toBe('Nothing is waiting.\n');
  await cli('create', 'Second');
  await expect(cli('gaps')).rejects.toMatchObject({ stderr: expect.stringMatching(/--brain:\n.*Second, owner\n.*Team, owner/) as string });
  expect(await cli('search', 'crane', '--brain', 'second')).toContain('has nothing on this');
  // An agent's key, as for a server elsewhere: enough to ask and feed, and not to decide.
  const agentKey = /export AGENT_BRAIN_KEY=(\S+)/.exec(await cli('connect'))![1]!;
  expect(agentKey).not.toBe(key);
  const elsewhere = { ...env, AGENT_BRAIN_KEY: agentKey, AGENT_BRAIN_HOME: '/nowhere' };
  expect(await run(elsewhere, 'search', 'crane', '--brain', 'team')).toContain('is due in May');
  await expect(run(elsewhere, 'review', '--brain', 'team')).rejects.toMatchObject({ stderr: expect.stringContaining('An agent cannot do this') as string });
}, 120_000);
it('says what is wrong and fails, rather than going on', async () => {
  env.AGENT_BRAIN_MONTHLY_TOKENS = 'lots';
  await expect(cli('serve')).rejects.toMatchObject({ code: 2, stderr: 'AGENT_BRAIN_MONTHLY_TOKENS: must be a whole number, like 5000000\n' });
  delete env.AGENT_BRAIN_MONTHLY_TOKENS;
  // Open to others, it does not start before someone has said who they are.
  await expect(run({ ...env, HOST: '0.0.0.0' }, 'serve')).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining('Set OWNER_KEY') as string });
  await expect(cli('dance')).rejects.toMatchObject({ code: 2 });
}, 60_000);
