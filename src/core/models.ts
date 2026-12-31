/**
 * The two optional models. Without either, a brain still stores, indexes and finds what it is fed.
 *
 *   organiser  a chat model that reads what was fed and works out entities, claims, pages and skills
 *   embedder   adds search by meaning to search by words
 */
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { z } from 'zod';

export interface Used { inputTokens: number; outputTokens: number }
export interface Completion extends Used { json: unknown }
export interface Request { system: string; user: string; schema: object }
export interface Organiser { name: string; complete(input: Request): Promise<Completion> }
export interface Embedder { name: string; embed(texts: string[]): Promise<number[][]> }

// What each provider sends back, as far as it is used here.
const Usage = z.object({ input_tokens: z.number(), output_tokens: z.number(), cache_read_input_tokens: z.number().nullish(), cache_creation_input_tokens: z.number().nullish() });
const Message = z.object({ stop_reason: z.string().nullish(), content: z.array(z.object({ text: z.string().optional() })), usage: Usage });
const Chat = z.object({
  choices: z.array(z.object({ finish_reason: z.string().nullish(), message: z.object({ content: z.string().nullish(), refusal: z.string().nullish() }) })),
  usage: z.object({ prompt_tokens: z.number(), completion_tokens: z.number() }).nullish(),
});
const Embeddings = z.object({ data: z.array(z.object({ index: z.number(), embedding: z.array(z.number()).min(1) })) });
const CliResult = z.object({ is_error: z.boolean(), result: z.string().optional(), structured_output: z.unknown().optional(), usage: Usage });

function agreed<T>(shape: z.ZodType<T>, answer: unknown, who: string): T {
  const r = shape.safeParse(answer);
  if (!r.success) throw new Error(`${who} sent something that is not the agreed shape: ${r.error.issues[0]?.path.join('.')} ${r.error.issues[0]?.message}`);
  return r.data;
}
const tokens = (u: z.infer<typeof Usage>): Used => ({ inputTokens: u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), outputTokens: u.output_tokens });

/** The model answered, but not usefully: refused, cut off or not JSON. Asking again the same way will not help. `used` is what it cost all the same. */
export class UnusableAnswer extends Error {
  override name = 'UnusableAnswer';
  constructor(message: string, readonly used?: Used) { super(message); }
}

const MAX_OUTPUT = 32_000;
const TIMEOUT_MS = 300_000;

/**
 * `anthropic/<model>`; `openai/<model>` (any compatible server through OPENAI_BASE_URL: Azure, Ollama,
 * vLLM, OpenRouter); `claude/<model>`, which uses the Claude Code sign-in already on this computer; or
 * `command:<program and arguments>`, which gets the prompt on stdin and answers on stdout.
 */
export function organiserFrom(spec: string | undefined, env = process.env): Organiser | null {
  if (!spec) return null;
  if (spec.startsWith('command:')) return command(spec.slice('command:'.length).trim());
  const [provider, model] = split(spec);
  if (provider === 'anthropic') return anthropic(model, env);
  if (provider === 'openai') return openai(model, env);
  if (provider === 'claude') return claudeCli(model);
  throw new Error(`Unknown model "${spec}". Use anthropic/<model>, openai/<model>, claude/<model> or command:<program>.`);
}

export function embedderFrom(spec: string | undefined, env = process.env): Embedder | null {
  if (!spec) return null;
  const [provider, model] = split(spec);
  if (provider !== 'openai') throw new Error(`Unknown embedding model "${spec}". Use openai/<model>; set OPENAI_BASE_URL for other servers.`);
  return {
    name: spec,
    embed: async (texts) => {
      const r = await post(`${openaiUrl(env, 'EMBED')}/embeddings`, openaiHeaders(env, 'EMBED'), { model, input: texts }, Embeddings);
      if (r.data.length !== texts.length) throw new Error(`${spec} gave embeddings for ${r.data.length} of ${texts.length} texts.`);
      return r.data.toSorted((a, b) => a.index - b.index).map((d) => d.embedding);
    },
  };
}

function split(spec: string): [string, string] {
  const i = spec.indexOf('/');
  return i < 0 ? [spec, ''] : [spec.slice(0, i), spec.slice(i + 1)];
}

function anthropic(model: string, env: NodeJS.ProcessEnv): Organiser {
  return {
    name: `anthropic/${model}`,
    complete: async ({ system, user, schema }) => {
      const r = await post(`${env.ANTHROPIC_BASE_URL ?? 'https://api.anthropic.com'}/v1/messages`,
        { 'x-api-key': env.ANTHROPIC_API_KEY ?? '', 'anthropic-version': '2023-06-01' },
        { model, max_tokens: MAX_OUTPUT, system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }], messages: [{ role: 'user', content: user }], output_config: { format: { type: 'json_schema', schema } } }, Message);
      if (r.stop_reason === 'refusal' || r.stop_reason === 'max_tokens') throw new UnusableAnswer(`The model stopped early (${r.stop_reason}).`, tokens(r.usage));
      return parseJson(r.content.map((c) => c.text ?? '').join(''), tokens(r.usage));
    },
  };
}

/** Embeddings often live on a different server from chat, so OPENAI_EMBED_* wins for them when set. */
const openaiUrl = (env: NodeJS.ProcessEnv, use?: 'EMBED') => ((use && env.OPENAI_EMBED_BASE_URL) || env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
const openaiHeaders = (env: NodeJS.ProcessEnv, use?: 'EMBED'): Record<string, string> => {
  const key = (use && env.OPENAI_EMBED_API_KEY) || env.OPENAI_API_KEY;
  // Azure reads `api-key`; everyone else reads the bearer token and ignores the other.
  return key ? { authorization: `Bearer ${key}`, 'api-key': key } : {};
};

function openai(model: string, env: NodeJS.ProcessEnv): Organiser {
  return {
    name: `openai/${model}`,
    complete: async ({ system, user, schema }) => {
      const r = await post(`${openaiUrl(env)}/chat/completions`, openaiHeaders(env), {
        model, messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
        response_format: { type: 'json_schema', json_schema: { name: 'brain', strict: true, schema } },
      }, Chat);
      const choice = r.choices[0];
      const used = { inputTokens: r.usage?.prompt_tokens ?? 0, outputTokens: r.usage?.completion_tokens ?? 0 };
      if (!choice?.message.content || choice.finish_reason === 'length') throw new UnusableAnswer(choice?.message.refusal ?? `The model stopped early (${choice?.finish_reason}).`, used);
      return parseJson(choice.message.content, used);
    },
  };
}

function claudeCli(model: string): Organiser {
  return {
    name: `claude/${model}`,
    complete: async ({ system, user, schema }) => {
      // Reading and noting down needs little deliberation, and by default small models spend most of the time on it.
      // No tools, no settings, no MCP servers, no saved session: what was fed is only ever read as text.
      const out = await run('claude', ['-p', '--model', model, '--output-format', 'json', '--tools', '', '--strict-mcp-config', '--setting-sources', '',
        '--no-session-persistence', '--effort', 'low', '--system-prompt', system, '--json-schema', JSON.stringify(schema)], user);
      const r = agreed(CliResult, JSON.parse(out), 'claude');
      if (r.is_error) throw new Error(`claude: ${(r.result ?? 'failed').slice(0, 300)}`);
      return r.structured_output === undefined || r.structured_output === null ? parseJson(r.result ?? '', tokens(r.usage)) : { json: r.structured_output, ...tokens(r.usage) };
    },
  };
}

function command(line: string): Organiser {
  const [program, ...args] = line.split(/\s+/);
  return {
    name: `command:${program}`,
    complete: async ({ system, user, schema }) => {
      const prompt = `${system}\n\nAnswer with one JSON object that matches this schema, and nothing else:\n${JSON.stringify(schema)}\n\n${user}`;
      const out = await run(program!, args, prompt);
      return parseJson(out, { inputTokens: Math.ceil(prompt.length / 4), outputTokens: Math.ceil(out.length / 4) });
    },
  };
}

function run(program: string, args: string[], stdin: string): Promise<string> {
  return new Promise((resolve, reject) => {
    // The program may be an agent with memory hooks installed; it must not record this as a conversation.
    const child = spawn(program, args, { cwd: tmpdir(), env: { ...process.env, AGENT_MEMORY_DISABLE: '1' }, stdio: ['pipe', 'pipe', 'pipe'], timeout: TIMEOUT_MS });
    let out = '';
    let err = '';
    child.stdout.setEncoding('utf8').on('data', (d) => { out += d; });
    child.stderr.setEncoding('utf8').on('data', (d) => { err += d; });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`${program} ended with code ${code}: ${(err || out).slice(0, 300)}`))));
    child.stdin.on('error', () => {}); // The program may exit without reading; `close` reports why.
    child.stdin.end(stdin);
  });
}

function parseJson(text: string, used: Used): Completion {
  // Models that ignore the schema option tend to wrap JSON in a code fence or a sentence.
  try { return { json: JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)), ...used }; } catch { throw new UnusableAnswer('The model did not answer with JSON.', used); }
}

async function post<T>(url: string, headers: Record<string, string>, body: object, shape: z.ZodType<T>): Promise<T> {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT_MS) });
  // Name the status and the provider's message; never the request, which holds what was fed.
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return agreed(shape, await res.json().catch(() => null), new URL(url).host);
}

export const schemaFor = (shape: z.ZodType): object => {
  const { $schema: _, ...schema } = z.toJSONSchema(shape) as Record<string, unknown>;
  return schema;
};
