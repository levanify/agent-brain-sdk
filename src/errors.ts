/** What a caller can do something about. Each has the status and the word that programs look at. Everything else that goes wrong is a fault of ours. */
import { Conflict, NotFound, refusal } from '@agent-kit/product/effect';
import { explain, reading } from '@agent-kit/product/effect/schema';
import { Result, Schema } from 'effect';

export { Conflict, NotFound };
const Issue = Schema.Struct({ path: Schema.Array(Schema.Union([Schema.String, Schema.Number])), message: Schema.String });
/** `issues` names each field that is wrong, if the input itself was. */
export class Invalid extends refusal<Invalid>()('Invalid', { status: 400, code: 'invalid', fields: { issues: Schema.optionalKey(Schema.Array(Issue)) } }) {}
export class SignedOut extends refusal<SignedOut>()('SignedOut', { status: 401, code: 'unauthorized' }) {}
export class Forbidden extends refusal<Forbidden>()('Forbidden', { status: 403, code: 'forbidden' }) {}
export const REFUSALS = [Invalid, SignedOut, Forbidden, NotFound, Conflict] as const;
export const isRefused = Schema.is(Schema.Union(REFUSALS));
export type BrainRefusal = Invalid | SignedOut | Forbidden | NotFound | Conflict;

const field = (key: PropertyKey): string | number => (typeof key === 'symbol' ? String(key) : key);
/** Why an input is not taken. */
export function wrong(error: Schema.SchemaError): Invalid {
  const issues = explain(error).map(({ path, message }) => ({ path: path.map(field), message }));
  return new Invalid({ message: sayIssues(issues, 'body'), issues });
}
/** Each problem behind the name of its field. `whole` stands for the input itself. */
export const sayIssues = (issues: readonly (typeof Issue.Type)[], whole = ''): string => issues.map(({ path, message }) => `${path.join('.') || whole}: ${message}`).join('; ');
/** Input from outside, checked and filled in. */
export const readAs = <T, E>(schema: Schema.Codec<T, E>) => (input: unknown): Result.Result<T, Invalid> => Result.mapError(Schema.decodeUnknownResult(schema, reading)(input), wrong);
/** Something that a review of many records rests on does not hold, so it stops rather than answer. */
export class Unsound extends Schema.TaggedError<Unsound, { readonly brand: unique symbol }>()('Unsound', { message: Schema.String }) {}
