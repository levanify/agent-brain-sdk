import { readFile } from 'node:fs/promises';
import { compare } from './pair.js';

const [a, b, primary, ...protect] = process.argv.slice(2);
if (!a || !b || !primary) throw new Error('compare.ts BEFORE.json AFTER.json PRIMARY [PROTECTED ...]');
const read = async (path: string): Promise<unknown> => JSON.parse(await readFile(path, 'utf8'));
const result = compare(await read(a), await read(b), primary, protect);
console.log(JSON.stringify(result, null, 2));
if (result.verdict === 'regression') process.exitCode = 1;
