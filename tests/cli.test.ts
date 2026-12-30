import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { freePort } from './helpers.js';

const node = ['--import', 'tsx', fileURLToPath(new URL('../src/cli.ts', import.meta.url))];
let env: NodeJS.ProcessEnv;
let server: ChildProcess | undefined;
beforeAll(async () => {
  // Nothing of the person running the tests: not their brain, their key or their model.
  env = { PATH: process.env.PATH, AGENT_BRAIN_HOME: await mkdtemp(join(tmpdir(), 'brain-cli-')), PORT: String(await freePort()) };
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
it('stops before a host kills it, whatever is still open, and leaves no brain taken', async () => {
  const own = { ...env, AGENT_BRAIN_HOME: await mkdtemp(join(tmpdir(), 'brain-stop-')), PORT: String(await freePort()) };
  const slow = join(own.AGENT_BRAIN_HOME, 'slow.sh');
  await writeFile(slow, 'cat >/dev/null; touch "$0.asked"; exec sleep 15');
  const start = async () => {
    const child = spawn(process.execPath, [...node, 'serve'], { env: { ...own, AGENT_BRAIN_LLM: `command:/bin/sh ${slow}` }, stdio: ['ignore', 'pipe', 'inherit'] });
    await once(child.stdout, 'data');
    return child;
  };
  server?.kill();
  server = await start();
  await run(own, 'create', 'Team');
  await run(own, 'facts', 'on');
  const file = join(own.AGENT_BRAIN_HOME, 'crane.md');
  await writeFile(file, 'The permit for the harbour crane is due in May.');
  await run(own, 'feed', file);
  const reading = run(own, 'tend').then(() => 'read', (e: { stderr: string }) => e.stderr);
  await expect.poll(() => stat(`${slow}.asked`).then(() => true, () => false), { timeout: 20_000 }).toBe(true);
  const half = connect(Number(own.PORT), '127.0.0.1').on('error', () => {});
  half.write('POST /v1/brains HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: 500\r\n\r\n{"name"');
  await new Promise((done) => { setTimeout(done, 300); });
  const asked = Date.now();
  server.kill('SIGTERM');
  const [code] = await once(server, 'exit') as [number | null];
  expect(code).toBe(0);
  expect(Date.now() - asked).toBeLessThan(8000);
  expect(await reading).toMatch(/Not finished/);
  half.destroy();
  await writeFile(slow, 'cat >/dev/null; echo "{\\"entities\\":[],\\"claims\\":[],\\"new_terms\\":[],\\"written\\":[],\\"skills\\":[],\\"links\\":[]}"');
  server = await start();
  expect(await run(own, 'tend')).toMatch(/1 source/);
}, 120_000);
it('says what is wrong and fails, rather than going on', async () => {
  env.AGENT_BRAIN_MONTHLY_TOKENS = 'lots';
  await expect(cli('serve')).rejects.toMatchObject({ code: 2, stderr: 'AGENT_BRAIN_MONTHLY_TOKENS: must be a whole number, like 5000000\n' });
  delete env.AGENT_BRAIN_MONTHLY_TOKENS;
  // Open to others, it does not start before someone has said who they are.
  await expect(run({ ...env, HOST: '0.0.0.0' }, 'serve')).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining('Set OWNER_KEY') as string });
  await expect(cli('dance')).rejects.toMatchObject({ code: 2 });
}, 60_000);
