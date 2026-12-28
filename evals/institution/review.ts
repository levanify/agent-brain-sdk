import { readFile } from 'node:fs/promises';
import { directory, check, get, write } from '../decade/store.js';
import type { Case } from './casebook.js';
import { prepare, template, evaluateDecision, type Checkpoint } from './decision.js';

const [command, label, name, a, b] = process.argv.slice(2);
const json = async (path: string): Promise<unknown> => JSON.parse(await readFile(path, 'utf8')) as unknown;
async function score(packet: unknown, first: string, second: string) {
  const result = evaluateDecision(packet, await Promise.all([json(first), json(second)]));
  console.log(JSON.stringify(result, null, 2));
  if (result.status !== 'scored') process.exitCode = 2;
}
if (command === 'score-file' && label && name && a) {
  await score(await json(label), name, a);
} else {
  const dir = directory(check(label));
  const folder = new URL(check(name) + '/', dir);
  if (command === 'prepare') {
    const checkpoint = await get<Checkpoint>(folder, 'checkpoint-100');
    const { brief, keys } = await get<{ brief: string; keys: Case[] }>(dir, 'operator');
    const c = keys.find((k) => k.question.id === checkpoint.trial.id);
    if (!c) throw new Error('No such case');
    const packet = prepare(c, brief, checkpoint);
    await write(folder, 'packet', packet);
    await write(folder, 'template', template(packet.id));
    console.log(packet.id, packet.body.evidence.length, 'originals');
  } else if (command === 'score' && a && b) {
    await score(await get<unknown>(folder, 'packet'), a, b);
  } else
    throw new Error(
      'review.ts prepare LABEL SESSION | score LABEL SESSION a.json b.json | score-file packet.json a.json b.json',
    );
}
