import { readFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { inject } from 'vitest';
import { openDb, type Db } from '../src/index.js';
import { hostedDatabase } from './pooler.js';

/** Embedded by default. With AGENT_BRAIN_TEST_DB=postgres://... each file gets a database of its own on that server, reached as the hosted service does. */
export async function testDb(): Promise<Db> {
  const server = process.env.AGENT_BRAIN_TEST_DB;
  if (!server) return openDb('memory:', { snapshot: new Blob([new Uint8Array(await readFile(inject('snapshot')))]) });
  const { url, close } = await hostedDatabase(server);
  const db = await openDb(url);
  return { ...db, close: async () => { await db.close(); await close(); } };
}

/** A port that nothing uses now. */
export async function freePort(): Promise<number> {
  const free = createServer().listen(0, '127.0.0.1');
  await new Promise((done) => free.once('listening', done));
  const address = free.address();
  await new Promise((done) => free.close(done));
  return typeof address === 'object' && address ? address.port : 0;
}

import { pretendPeople } from '@agent-access/client/testing';
import { createBrain, type Caller } from '../src/index.js';
import { Brain, type Models } from '../src/index.js';
import type { Organiser } from '../src/index.js';
import type { Request } from '../src/core/models.js';
import type { Answer } from '../src/rules/reading.js';
import { projectOf } from '../src/index.js';
import type { Role } from '../src/index.js';

type E = Partial<Answer['entities'][number]> & { ref: string; name: string };
type C = Partial<Answer['claims'][number]> & { ref: string; subject: string; text: string; quote: string };
export const answer = (entities: E[], claims: C[], new_terms: Answer['new_terms'] = []): Answer => ({
  entities: entities.map((e) => ({ known: null, type: 'organisation', also: [], email: null, renamed: false, not: [], ...e })),
  claims: claims.map((c) => ({ source: 'S1', relation: 'measured', object: null, also_about: [], date: null, from: null, until: null, replaces: [], same_as: null, ...c })),
  new_terms, written: [],
});

/** A model that says what the test tells it to, given what it was shown. */
export class Scripted implements Organiser {
  name = 'scripted';
  asked: Request[] = [];
  next: ((prompt: string) => unknown)[] = [];
  say(reply: object): this { this.next.push(typeof reply === 'function' ? reply as (p: string) => unknown : () => reply); return this; }
  async complete(input: Request) {
    this.asked.push(input);
    const reply = this.next.shift();
    if (!reply) return { json: input.system.includes('ways of working') ? { skills: [] } : answer([], []), inputTokens: 10, outputTokens: 1 };
    return { json: reply(input.user), inputTokens: 10, outputTokens: 1 };
  }
}
/** The number a known thing was given in the prompt: `K2` for an entity, `O5` for a claim. */
export const refOf = (prompt: string, kind: 'K' | 'O', text: string): string => new RegExp(`^(${kind}\\d+)\\. .*${text}`, 'm').exec(prompt)?.[1] ?? 'missing';

export const ORIGIN = 'http://brain.test';
/** People, organisations and agents, in memory. Everyone is Mei's colleague unless a test says otherwise. */
export function crew() {
  const people = pretendPeople(projectOf(ORIGIN));
  const acme = people.organization('Acme');
  return { people, acme, join: (name: string) => people.person(name, acme) };
}

export async function newBrain(db: Db, models: Partial<Models> = {}): Promise<{ brain: Brain; caller: Caller; as: (role: Role) => Brain }> {
  const { people, join } = crew();
  const caller = await createBrain(db, (await people.identity(join('Mei').id))!, { name: 'Test', domains: ['acme.example'], facts: !!models.organiser, labels: models.labeller ? true : undefined });
  const full: Models = { organiser: null, embedder: null, ...models };
  return { brain: new Brain(db, full, caller), caller, as: (role) => new Brain(db, full, { ...caller, member: { ...caller.member, role } }) };
}
