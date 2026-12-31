/**
 * The two optional models. Without either, a brain still stores, indexes and finds what it is fed.
 *
 *   organiser  a chat model that reads what was fed and works out entities, claims, pages and skills
 *   embedder   adds search by meaning to search by words
 */
import { tmpdir } from 'node:os';
import { explain, inputJsonSchema } from '@agent-kit/product/effect/schema';
import { Effect, Result, Schema } from 'effect';
import { environment, type Env } from '../config.js';
import { runProgram } from './program.js';

const Used = Schema.Struct({ inputTokens: Schema.Number, outputTokens: Schema.Number });
export interface Used { inputTokens: number; outputTokens: number }
export interface Completion extends Used { json: unknown }
export interface Request { system: string; user: string; schema: object }

/** The model answered, but not usefully: refused, cut off or not JSON. Asking again the same way will not help. `used` is what it cost all the same. */
export class UnusableAnswer extends Schema.TaggedError<UnusableAnswer, { readonly brand: unique symbol }>()('UnusableAnswer', { message: Schema.String, used: Schema.optionalKey(Used) }) {}
/** No answer: the provider is down, refuses the key, or sent something else than was agreed. `reason` is what a model that was handed to us threw. */
export class ModelFailed extends Schema.TaggedError<ModelFailed, { readonly brand: unique symbol }>()('ModelFailed', { message: Schema.String, reason: Schema.optionalKey(Schema.Unknown) }) {}
/** A setting names a model that there is no way to reach. */
export class UnknownModel extends Schema.TaggedError<UnknownModel, { readonly brand: unique symbol }>()('UnknownModel', { message: Schema.String }) {}

/** `E`: what else can go wrong, for one that is counted and paid for. */
export interface Organiser<E = never> { readonly name: string; readonly complete: (input: Request) => Effect.Effect<Completion, UnusableAnswer | ModelFailed | E> }
export interface Embedder { readonly name: string; readonly embed: (texts: string[]) => Effect.Effect<number[][], ModelFailed> }

// What each provider sends back, as far as it is used here.
const many = Schema.optionalKey(Schema.NullishOr(Schema.Finite));
const words = Schema.optionalKey(Schema.NullishOr(Schema.String));
const Usage = Schema.Struct({ input_tokens: Schema.Finite, output_tokens: Schema.Finite, cache_read_input_tokens: many, cache_creation_input_tokens: many });
const Message = Schema.Struct({ stop_reason: words, content: Schema.Array(Schema.Struct({ text: Schema.optional(Schema.String) })), usage: Usage });
const Chat = Schema.Struct({
  choices: Schema.Array(Schema.Struct({ finish_reason: words, message: Schema.Struct({ content: words, refusal: words }) })),
  usage: Schema.optionalKey(Schema.NullishOr(Schema.Struct({ prompt_tokens: Schema.Finite, completion_tokens: Schema.Finite }))),
});
const Embeddings = Schema.Struct({ data: Schema.Array(Schema.Struct({ index: Schema.Finite, embedding: Schema.mutable(Schema.Array(Schema.Finite)).check(Schema.isMinLength(1)) })) });
const CliResult = Schema.Struct({ is_error: Schema.Boolean, result: Schema.optional(Schema.String), structured_output: Schema.optionalKey(Schema.Unknown), usage: Usage });

const Json = Schema.fromJsonString(Schema.Unknown);
const readJson = (text: string): Result.Result<unknown, Schema.SchemaError> => Schema.decodeUnknownResult(Json)(text);
/** What `explain` needs to say what came instead. Providers send more than is used here, and that is no mistake. */
const TOLD = { errors: 'all', reportInput: true } as const;
const agreed = <T>(shape: Schema.Codec<T, unknown>, answer: unknown, who: string): Result.Result<T, ModelFailed> => Result.mapError(Schema.decodeUnknownResult(shape, TOLD)(answer), (error) => {
  const [first] = explain(error);
  return new ModelFailed({ message: `${who} sent something that is not the agreed shape: ${first?.path.join('.')} ${first?.message}` });
});
const tokens = (u: typeof Usage.Type): Used => ({ inputTokens: u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), outputTokens: u.output_tokens });
/** Models that ignore the schema option tend to wrap JSON in a code fence or a sentence. */
const jsonIn = (text: string, used: Used): Result.Result<Completion, UnusableAnswer> => Result.mapBoth(readJson(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)), {
  onSuccess: (json) => ({ json, ...used }), onFailure: () => new UnusableAnswer({ message: 'The model did not answer with JSON.', used }),
});

const MAX_OUTPUT = 32_000;
const TIMEOUT_MS = 300_000;

/**
 * `anthropic/<model>`; `openai/<model>` (any compatible server through OPENAI_BASE_URL: Azure, Ollama,
 * vLLM, OpenRouter); `claude/<model>`, which uses the Claude Code sign-in already on this computer; or
 * `command:<program and arguments>`, which gets the prompt on stdin and answers on stdout.
 */
export function organiserFrom(spec: string | undefined, env: Env = environment()): Result.Result<Organiser | null, UnknownModel> {
  if (!spec) return Result.succeed(null);
  if (spec.startsWith('command:')) return Result.succeed(command(spec.slice('command:'.length).trim()));
  const [provider, model] = split(spec);
  if (provider === 'anthropic') return Result.succeed(anthropic(model, env));
  if (provider === 'openai') return Result.succeed(openai(model, env));
  if (provider === 'claude') return Result.succeed(claudeCli(model));
  return Result.fail(new UnknownModel({ message: `Unknown model "${spec}". Use anthropic/<model>, openai/<model>, claude/<model> or command:<program>.` }));
}

export function embedderFrom(spec: string | undefined, env: Env = environment()): Result.Result<Embedder | null, UnknownModel> {
  if (!spec) return Result.succeed(null);
  const [provider, model] = split(spec);
  if (provider !== 'openai') return Result.fail(new UnknownModel({ message: `Unknown embedding model "${spec}". Use openai/<model>; set OPENAI_BASE_URL for other servers.` }));
  return Result.succeed({
    name: spec,
    embed: Effect.fn('models.embed')(function* (texts) {
      const r = yield* post(`${openaiUrl(env, 'EMBED')}/embeddings`, openaiHeaders(env, 'EMBED'), { model, input: texts }, Embeddings);
      if (r.data.length !== texts.length) return yield* new ModelFailed({ message: `${spec} gave embeddings for ${r.data.length} of ${texts.length} texts.` });
      return r.data.toSorted((a, b) => a.index - b.index).map((d) => d.embedding);
    }),
  });
}

function split(spec: string): [string, string] {
  const i = spec.indexOf('/');
  return i < 0 ? [spec, ''] : [spec.slice(0, i), spec.slice(i + 1)];
}

const anthropic = (model: string, env: Env): Organiser => ({
  name: `anthropic/${model}`,
  complete: Effect.fn('models.anthropic')(function* ({ system, user, schema }) {
    const r = yield* post(`${env.ANTHROPIC_BASE_URL ?? 'https://api.anthropic.com'}/v1/messages`,
      { 'x-api-key': env.ANTHROPIC_API_KEY ?? '', 'anthropic-version': '2023-06-01' },
      { model, max_tokens: MAX_OUTPUT, system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }], messages: [{ role: 'user', content: user }], output_config: { format: { type: 'json_schema', schema } } }, Message);
    if (r.stop_reason === 'refusal' || r.stop_reason === 'max_tokens') return yield* new UnusableAnswer({ message: `The model stopped early (${r.stop_reason}).`, used: tokens(r.usage) });
    return yield* Effect.fromResult(jsonIn(r.content.map((c) => c.text ?? '').join(''), tokens(r.usage)));
  }),
});

/** Embeddings often live on a different server from chat, so OPENAI_EMBED_* wins for them when set. */
const openaiUrl = (env: Env, use?: 'EMBED') => ((use && env.OPENAI_EMBED_BASE_URL) || env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
const openaiHeaders = (env: Env, use?: 'EMBED'): Record<string, string> => {
  const key = (use && env.OPENAI_EMBED_API_KEY) || env.OPENAI_API_KEY;
  // Azure reads `api-key`; everyone else reads the bearer token and ignores the other.
  return key ? { authorization: `Bearer ${key}`, 'api-key': key } : {};
};

const openai = (model: string, env: Env): Organiser => ({
  name: `openai/${model}`,
  complete: Effect.fn('models.openai')(function* ({ system, user, schema }) {
    const r = yield* post(`${openaiUrl(env)}/chat/completions`, openaiHeaders(env), {
      model, messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      response_format: { type: 'json_schema', json_schema: { name: 'brain', strict: true, schema } },
    }, Chat);
    const choice = r.choices[0];
    const used = { inputTokens: r.usage?.prompt_tokens ?? 0, outputTokens: r.usage?.completion_tokens ?? 0 };
    if (!choice?.message.content || choice.finish_reason === 'length') return yield* new UnusableAnswer({ message: choice?.message.refusal ?? `The model stopped early (${choice?.finish_reason}).`, used });
    return yield* Effect.fromResult(jsonIn(choice.message.content, used));
  }),
});

const claudeCli = (model: string): Organiser => ({
  name: `claude/${model}`,
  complete: Effect.fn('models.claude')(function* ({ system, user, schema }) {
    // Reading and noting down needs little deliberation, and by default small models spend most of the time on it.
    // No tools, no settings, no MCP servers, no saved session: what was fed is only ever read as text.
    const out = yield* run('claude', ['-p', '--model', model, '--output-format', 'json', '--tools', '', '--strict-mcp-config', '--setting-sources', '',
      '--no-session-persistence', '--effort', 'low', '--system-prompt', system, '--json-schema', JSON.stringify(schema)], user);
    const r = yield* Effect.fromResult(agreed(CliResult, Result.getOrNull(readJson(out)), 'claude'));
    if (r.is_error) return yield* new ModelFailed({ message: `claude: ${(r.result ?? 'failed').slice(0, 300)}` });
    return r.structured_output === undefined || r.structured_output === null ? yield* Effect.fromResult(jsonIn(r.result ?? '', tokens(r.usage))) : { json: r.structured_output, ...tokens(r.usage) };
  }),
});

function command(line: string): Organiser {
  const [program = '', ...args] = line.split(/\s+/);
  return {
    name: `command:${program}`,
    complete: Effect.fn('models.command')(function* ({ system, user, schema }) {
      const prompt = `${system}\n\nAnswer with one JSON object that matches this schema, and nothing else:\n${JSON.stringify(schema)}\n\n${user}`;
      const out = yield* run(program, args, prompt);
      return yield* Effect.fromResult(jsonIn(out, { inputTokens: Math.ceil(prompt.length / 4), outputTokens: Math.ceil(out.length / 4) }));
    }),
  };
}

const run = Effect.fnUntraced(function* (program: string, args: string[], input: string) {
  // The program may be an agent with memory hooks installed; it must not record this as a conversation.
  const { code, out, err } = yield* runProgram(program, args, { input, cwd: tmpdir(), env: { ...environment(), AGENT_MEMORY_DISABLE: '1' }, milliseconds: TIMEOUT_MS, halfRead: true })
    .pipe(Effect.catchTag('NotStarted', ({ message }) => Effect.fail(new ModelFailed({ message }))));
  const text = new TextDecoder().decode(out);
  if (code !== 0) return yield* new ModelFailed({ message: `${program} ended with code ${code}: ${(err || text).slice(0, 300)}` });
  return text;
});

const failed = (reason: unknown) => new ModelFailed({ message: reason instanceof Error ? reason.message : String(reason), reason });
const post = <T>(url: string, headers: Record<string, string>, body: object, shape: Schema.Codec<T, unknown>): Effect.Effect<T, ModelFailed> => Effect.gen(function* () {
  const { host } = yield* Effect.try({ try: () => new URL(url), catch: failed });
  const send = fetch;
  const res = yield* Effect.tryPromise({ try: (signal) => send(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal }), catch: failed });
  const text = yield* Effect.tryPromise({ try: () => res.text(), catch: failed });
  // Name the status and the provider's message; never the request, which holds what was fed.
  if (!res.ok) return yield* new ModelFailed({ message: `${host} answered ${res.status}: ${text.slice(0, 300)}` });
  return yield* Effect.fromResult(agreed(shape, Result.getOrNull(readJson(text)), host));
}).pipe(Effect.timeoutOrElse({ duration: TIMEOUT_MS, orElse: () => Effect.fail(new ModelFailed({ message: 'The operation was aborted due to timeout' })) }));

/** The schema that a model is asked to keep to. */
export const schemaFor = (shape: Schema.Top): object => inputJsonSchema(shape);
