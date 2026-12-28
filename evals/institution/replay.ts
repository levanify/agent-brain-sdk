import { combine } from './combine.js';
import { check } from '../decade/store.js';
await combine(check(process.argv[2]));
