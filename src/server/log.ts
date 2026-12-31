/** What the server writes down of itself. */
import { Logs } from '@agent-kit/product/effect';
import { Cause, Layer, Logger } from 'effect';

/** What happens, for a program to write down. This one has always had the whole error in it. */
export const linesTo = (log: ((message: string, at: Date) => void) | undefined) => Layer.merge(Layer.succeed(Logs, 'whole'),
  Logger.layer(log ? [Logger.make(({ message, cause, date }) => { log([...[message].flat().map(String), ...(cause.reasons.length ? [Cause.pretty(cause)] : [])].join(': '), date); })] : []));
