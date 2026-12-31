/** Settings from the environment, read and checked once. A setting that cannot be understood stops the program: ignoring a limit someone meant to set is worse than not starting. */
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DocParser } from '@agent-doc-parser/client/effect';
import { explain, reading, urlOf, withDefault } from '@agent-kit/product/effect/schema';
import { Effect, Redacted, Result, Schema } from 'effect';
import { number, object, whole } from './fields.js';

export type Env = Readonly<Record<string, string | undefined>>;
/** What the program was started with. Model providers and other programs read their own names in it. */
export const environment = (): Env => process.env;

/** Names each setting that is missing or wrong, one on a line. */
export class SettingsWrong extends Schema.TaggedError<SettingsWrong, { readonly brand: unique symbol }>()('SettingsWrong', { message: Schema.String }) {}

const text = Schema.optional(Schema.String);
const address = Schema.optional(urlOf(/^https?$/));
const FIELDS = {
  AGENT_BRAIN_HOME: Schema.String.pipe(withDefault(join(homedir(), '.agent-brain'))),
  AGENT_BRAIN_DB: text,
  AGENT_BRAIN_DB_POOL: Schema.optional(whole(1, 1000)),
  AGENT_BRAIN_LLM: text,
  AGENT_BRAIN_LABEL: text,
  AGENT_BRAIN_EMBED: text,
  AGENT_BRAIN_FILES: text,
  AGENT_BRAIN_S3_ENDPOINT: address,
  AGENT_BRAIN_S3_REGION: text,
  AGENT_BRAIN_MAX_FILE_MB: whole(1, 2000).pipe(withDefault(200)),
  AGENT_BRAIN_LOCAL_OCR: text,
  AGENT_DOC_PARSER_URL: address,
  AGENT_DOC_PARSER_KEY: text,
  AGENT_DOC_PARSER_LANGUAGES: text,
  AGENT_BRAIN_CALLS_AT_ONCE: Schema.optional(whole(1, 32)),
  AGENT_BRAIN_MONTHLY_TOKENS: Schema.optional(whole(0)),
  AGENT_BRAIN_ORIGIN: address,
  AGENT_BRAIN_URL: address,
  AGENT_BRAIN_KEY: text,
  AGENT_BRAIN_CREDITS_PER_MILLION_TOKENS: Schema.optional(number(Schema.Finite.check(Schema.isGreaterThan(0)))),
  HOST: Schema.String.pipe(withDefault('127.0.0.1')),
  PORT: whole(0, 65_535).pipe(withDefault(4747)),
};
const Given = object(FIELDS);
const NAMES = Object.keys(FIELDS);
/** What a limit should look like, whatever is wrong with it. */
const LIKE: Readonly<Record<string, string>> = {
  AGENT_BRAIN_MAX_FILE_MB: 'must be a whole number, like 200', AGENT_BRAIN_CALLS_AT_ONCE: 'must be a whole number, like 4',
  AGENT_BRAIN_MONTHLY_TOKENS: 'must be a whole number, like 5000000', AGENT_BRAIN_CREDITS_PER_MILLION_TOKENS: 'must be a number, like 2.5',
};

/** Who decides who your people are: exactly one of these three ways. Read by `peopleFrom`, which says what is missing. */
const PEOPLE = ['AGENT_ACCESS_URL', 'AGENT_ACCESS_ID', 'AGENT_ACCESS_SECRET', 'HOST_APP_URL', 'HOST_APP_SECRET', 'OWNER_KEY'] as const;

/** Whether the client of the document parser takes it, asked here so that the message names the setting. */
const refused = Effect.fnUntraced(function* (name: string, value: string | undefined, options: (value: string) => { url: string; key?: Redacted.Redacted }) {
  const why = value === undefined ? null : yield* DocParser.make(options(value)).pipe(Effect.as(null), Effect.catchTag('ParserRefused', ({ message }) => Effect.succeed(message)));
  return why === null ? [] : [{ name, message: why }];
});

export type Settings = Effect.Success<ReturnType<typeof settings>>;
export const settings = Effect.fn('config.settings')(function* (env: Env = environment()) {
  // Compose files and shells pass a setting nobody filled in as an empty string.
  const given = Object.fromEntries(Object.entries(env).filter(([, value]) => value?.trim()));
  const read = Schema.decodeUnknownResult(Given, reading)(given);
  const wrong = [
    ...(Result.isFailure(read) ? explain(read.failure).map(({ path, message }) => { const name = path.join('.'); return { name, message: LIKE[name] ?? message }; }) : []),
    ...(yield* refused('AGENT_DOC_PARSER_URL', given.AGENT_DOC_PARSER_URL, (url) => ({ url }))),
    ...(yield* refused('AGENT_DOC_PARSER_KEY', given.AGENT_DOC_PARSER_KEY, (key) => ({ url: 'http://localhost', key: Redacted.make(key) }))),
  ];
  if (Result.isFailure(read) || wrong.length) return yield* new SettingsWrong({ message: wrong.toSorted((a, b) => NAMES.indexOf(a.name) - NAMES.indexOf(b.name)).map(({ name, message }) => `${name}: ${message}`).join('\n') });
  const e = read.success;
  const bare = (url: string | undefined) => url?.replace(/\/$/, '');
  return {
    home: e.AGENT_BRAIN_HOME, db: e.AGENT_BRAIN_DB ?? join(e.AGENT_BRAIN_HOME, 'data'), dbPool: e.AGENT_BRAIN_DB_POOL,
    organiser: e.AGENT_BRAIN_LLM, labeller: e.AGENT_BRAIN_LABEL, embedder: e.AGENT_BRAIN_EMBED, callsAtOnce: e.AGENT_BRAIN_CALLS_AT_ONCE, monthlyTokenLimit: e.AGENT_BRAIN_MONTHLY_TOKENS ?? null,
    files: e.AGENT_BRAIN_FILES ?? join(e.AGENT_BRAIN_HOME, 'files'), s3: { endpoint: e.AGENT_BRAIN_S3_ENDPOINT, region: e.AGENT_BRAIN_S3_REGION }, maxFileBytes: e.AGENT_BRAIN_MAX_FILE_MB * 1024 * 1024,
    localOcr: e.AGENT_BRAIN_LOCAL_OCR,
    parser: e.AGENT_DOC_PARSER_URL ? { url: e.AGENT_DOC_PARSER_URL, key: e.AGENT_DOC_PARSER_KEY, languages: e.AGENT_DOC_PARSER_LANGUAGES?.split(/[\s,]+/).filter(Boolean) } : null,
    host: e.HOST, port: e.PORT, origin: bare(e.AGENT_BRAIN_ORIGIN), url: bare(e.AGENT_BRAIN_URL), key: e.AGENT_BRAIN_KEY,
    creditsPerMillionTokens: e.AGENT_BRAIN_CREDITS_PER_MILLION_TOKENS ?? null,
    people: Object.fromEntries(PEOPLE.flatMap((name) => (given[name] ? [[name, given[name]]] : []))) as Partial<Record<(typeof PEOPLE)[number], string>>,
  };
});
