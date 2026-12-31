import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { Db } from '../src/index.js';
import { embedderFrom, organiserFrom } from '../src/index.js';
import { newBrain, testDb } from './helpers.js';

/** A stand-in for the providers: records what was asked and answers in their format. */
let server: Server;
let base = '';
let reply: (path: string, body: Record<string, unknown>) => unknown = () => ({});
const asked: { path: string; headers: Record<string, unknown>; body: Record<string, unknown> }[] = [];
let db: Db;
beforeAll(async () => {
  db = await testDb();
  server = createServer((req, res) => void (async () => {
    let raw = '';
    for await (const part of req) raw += part;
    const body = JSON.parse(raw) as Record<string, unknown>;
    asked.push({ path: req.url!, headers: req.headers, body });
    res.setHeader('content-type', 'application/json').end(JSON.stringify(reply(req.url!, body)));
  })()).listen(0, '127.0.0.1');
  await new Promise((done) => server.once('listening', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => { server.close(); await db.close(); });
const ask = { system: 'Read.', user: 'Text.', schema: { type: 'object' } };

it('asks Anthropic for JSON in the schema and counts cached tokens as read', async () => {
  reply = () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: '{"a":1}' }], usage: { input_tokens: 5, cache_read_input_tokens: 90, output_tokens: 3 } });
  const out = await organiserFrom('anthropic/some-model', { ANTHROPIC_BASE_URL: base, ANTHROPIC_API_KEY: 'k' })!.complete(ask);
  expect(out).toEqual({ json: { a: 1 }, inputTokens: 95, outputTokens: 3 });
  expect(asked.at(-1)).toMatchObject({ path: '/v1/messages', headers: { 'x-api-key': 'k' }, body: { model: 'some-model', output_config: { format: { type: 'json_schema', schema: { type: 'object' } } } } });
  reply = () => ({ stop_reason: 'max_tokens', content: [{ type: 'text', text: '{"a":' }], usage: { input_tokens: 5, output_tokens: 3 } });
  await expect(organiserFrom('anthropic/some-model', { ANTHROPIC_BASE_URL: base })!.complete(ask)).rejects.toThrow(/stopped early/);
});
it('asks any OpenAI-compatible server', async () => {
  reply = () => ({ choices: [{ finish_reason: 'stop', message: { content: 'Here it is:\n```json\n{"a":1}\n```' } }], usage: { prompt_tokens: 7, completion_tokens: 2 } });
  expect(await organiserFrom('openai/org/model', { OPENAI_BASE_URL: `${base}/v1/`, OPENAI_API_KEY: 'k' })!.complete(ask)).toEqual({ json: { a: 1 }, inputTokens: 7, outputTokens: 2 });
  expect(asked.at(-1)).toMatchObject({ path: '/v1/chat/completions', headers: { authorization: 'Bearer k' }, body: { model: 'org/model' } });
});
it('finds by meaning what shares no word with the question', async () => {
  // Two directions of meaning: boats, and everything else.
  reply = (_p, body) => ({ data: (body.input as string[]).map((t, index) => ({ index, embedding: /ferry|vessel/i.test(t) ? [1, 0.1] : [0.1, 1] })).reverse() });
  const { brain } = await newBrain(db, { embedder: embedderFrom('openai/embed', { OPENAI_EMBED_BASE_URL: base }) });
  await brain.feed({ key: 'a', title: 'Boats', text: 'The ferry sails at nine.' });
  await brain.feed({ key: 'b', title: 'Food', text: 'The canteen opens at nine.' });
  expect((await brain.search({ query: 'vessel departure' })).passages).toEqual([]);
  expect((await brain.tend()).embedded).toBe(2);
  const found = await brain.search({ query: 'vessel departure' });
  expect(found.passages[0]!.title).toBe('Boats');
  expect(found.weak).toBe(false);
  // Still answers, by words, while the embedding server is down.
  const { brain: offline } = await newBrain(db, { embedder: { name: 'openai/embed', embed: async () => { throw new Error('down'); } } });
  await offline.feed({ key: 'a', title: 'Boats', text: 'The ferry sails at nine.' });
  expect((await offline.search({ query: 'ferry' })).passages).toHaveLength(1);
});
it('keeps passages waiting when the embedding server answers for only some of them', async () => {
  reply = () => ({ data: [{ index: 0, embedding: [1, 0] }] });
  const { brain } = await newBrain(db, { embedder: embedderFrom('openai/embed', { OPENAI_EMBED_BASE_URL: base }) });
  for (const key of ['a', 'b']) await brain.feed({ key, title: key, text: `The ferry ${key} sails.` });
  await expect(brain.tend()).rejects.toThrow(/1 of 2/);
  reply = (_p, body) => ({ data: (body.input as string[]).map((_, index) => ({ index, embedding: [1, 0] })) });
  expect((await brain.tend()).embedded).toBe(2);
});
it('says which provider gave an answer it cannot read', async () => {
  reply = () => ({ message: 'proxy login page' });
  await expect(organiserFrom('anthropic/some-model', { ANTHROPIC_BASE_URL: base })!.complete(ask)).rejects.toThrow(/127\.0\.0\.1.*not the agreed shape/);
  for (const [bad, what] of [[null, 'null'], ['x', 'string']]) {
    reply = () => ({ data: [{ index: 0, embedding: [bad, 0.5, 0.5] }] });
    await expect(embedderFrom('openai/e', { OPENAI_BASE_URL: base })!.embed(['a'])).rejects.toThrow(`not the agreed shape: data.0.embedding.0 Invalid input: expected number, received ${what}`);
  }
});
it.each([
  ['anthropic/m', 'cut off', { stop_reason: 'max_tokens', content: [{ text: '{"a":' }], usage: { input_tokens: 500, output_tokens: 400 } }],
  ['anthropic/m', 'no JSON', { stop_reason: 'end_turn', content: [{ text: 'Sorry.' }], usage: { input_tokens: 500, output_tokens: 400 } }],
  ['openai/m', 'cut off', { choices: [{ finish_reason: 'length', message: { content: '{"a":' } }], usage: { prompt_tokens: 500, completion_tokens: 400 } }],
  ['openai/m', 'no JSON', { choices: [{ finish_reason: 'stop', message: { content: 'Sorry.' } }], usage: { prompt_tokens: 500, completion_tokens: 400 } }],
])('counts what an answer of no use has cost, so that the monthly limit holds (%s, %s)', async (spec, _how, answered) => {
  reply = () => answered;
  const organiser = organiserFrom(spec, { ANTHROPIC_BASE_URL: base, OPENAI_BASE_URL: base });
  const { brain } = await newBrain(db, { organiser, monthlyTokenLimit: 1500 });
  for (const n of [1, 2, 3, 4, 5]) await brain.feed({ key: `d${n}`, title: `D${n}`, text: `The ferry ${n} sails.` });
  const before = asked.length;
  await expect(brain.tend({ skills: false })).rejects.toThrow(/monthly model limit/);
  const calls = asked.length - before;
  expect(calls).toBeLessThan(5);
  expect((await brain.overview()).model).toMatchObject({ calls, tokens: calls * 900 });
});
