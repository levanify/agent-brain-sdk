#!/usr/bin/env node
/** The command line. `serve` opens the database; everything else talks to the server, like any other client. */
import { runProduct } from '@agent-kit/product/effect/node';
import { Console, Effect, Layer, Result } from 'effect';
import { commandsOf } from './cli/commands.js';
import { Remote } from './cli/remote.js';
import { help, typed, type Typed } from './cli/words.js';
import { settings, type Settings } from './config.js';
import { VERSION } from './version.js';

/** Says why, and ends with this number after everything is written. */
const ends = (code: number, why?: string) => Effect.andThen(why === undefined ? Effect.void : Console.error(why), Effect.sync(() => { process.exitCode = code; }));
const WRONG_WORDS = 2;

const others = Effect.fnUntraced(function* (set: Settings, words: Typed) {
  const [name] = words.positionals;
  if (words.values.version) return yield* Console.log(VERSION);
  if (words.values.help || !name) return yield* Console.log(help(set.home));
  const commands = commandsOf(set, words);
  const chosen = Object.entries(commands).find(([each]) => each === name)?.[1];
  if (!chosen) return yield* ends(WRONG_WORDS, `There is no command "${name}". It has: ${['serve', ...Object.keys(commands)].join(', ')}. See \`agent-brain --help\`.`);
  return yield* Effect.flatMap(Effect.provideServiceEffect(chosen, Remote, Remote.for(set, words)), (code) => ends(code));
}, Effect.catchTag('CommandFailed', ({ message }) => ends(1, message)));

const set = Effect.runSync(Effect.result(settings()));
const words = Result.try(() => typed(process.argv.slice(2)));
const stop = (code: number, why: string) => { process.stderr.write(`${why}\n`); process.exitCode = code; };
if (Result.isFailure(set)) stop(WRONG_WORDS, set.failure.message);
else if (Result.isFailure(words)) stop(1, words.failure instanceof Error ? words.failure.message : String(words.failure));
else if (words.success.positionals[0] === 'serve' && !words.success.values.help && !words.success.values.version) {
  const { start } = await import('./cli/serve.js');
  start(set.success, words.success);
} else runProduct(others(set.success, words.success), Layer.empty, { ends: true });
