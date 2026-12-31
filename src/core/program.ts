/** Runs another program with its input on stdin. No shell, so nothing in a document can become a command. */
import { spawn } from 'node:child_process';
import { Effect, Schema } from 'effect';

/** There is no such program, or it may not be started. */
export class NotStarted extends Schema.TaggedError<NotStarted, { readonly brand: unique symbol }>()('NotStarted', { message: Schema.String }) {}
export interface Ended { /** Null when it was stopped. */ code: number | null; out: Uint8Array; err: string; /** It wrote more than it may, and was stopped for that. */ tooMuch: boolean }
export interface Running {
  input: string | Uint8Array; cwd?: string; env?: Record<string, string | undefined>;
  /** Stopped after this. */
  milliseconds: number;
  /** The most bytes it may write. */
  most?: number;
  /** For one that does not stop when it is asked to. */
  kill?: boolean;
  /** For one that has read all it needs when it closes its input. */
  halfRead?: boolean;
}

/** Whoever stops waiting stops the program. */
export const runProgram = (program: string, args: readonly string[], { input, cwd, env, milliseconds, most = Infinity, kill = false, halfRead = false }: Running): Effect.Effect<Ended, NotStarted> => Effect.callback((resume) => {
  const child = spawn(program, args, { ...(cwd ? { cwd } : {}), ...(env ? { env } : {}), stdio: ['pipe', 'pipe', 'pipe'], timeout: milliseconds, ...(kill ? { killSignal: 'SIGKILL' } : {}) });
  const chunks: Buffer[] = [];
  let size = 0;
  let err = '';
  child.stdout.on('data', (chunk: Buffer) => {
    size += chunk.length;
    if (size <= most) chunks.push(chunk); else child.kill('SIGKILL');
  });
  child.stderr.setEncoding('utf8').on('data', (text: string) => { if (err.length < 10_000) err += text; });
  child.on('error', (e) => { resume(Effect.fail(new NotStarted({ message: e.message }))); });
  child.on('close', (code) => { resume(Effect.succeed({ code, out: new Uint8Array(Buffer.concat(chunks)), err, tooMuch: size > most })); });
  // It may end, or close its input, before it has read everything.
  child.stdin.on('error', () => { if (!halfRead) child.kill(); });
  child.stdin.end(input);
  return Effect.sync(() => { child.kill(kill ? 'SIGKILL' : 'SIGTERM'); });
});
