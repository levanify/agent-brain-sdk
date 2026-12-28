import { check, initialize } from './store.js';
const [label, split] = process.argv.slice(2);
if (split !== 'dev' && split !== 'test') throw new Error('Use init.ts NEW_LABEL dev|test');
await initialize(check(label), split);
