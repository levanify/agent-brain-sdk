/** Settings from the environment, read and checked once. A setting that cannot be understood stops the program: ignoring a limit someone meant to set is worse than not starting. */
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';

const Env = z.object({
  AGENT_BRAIN_HOME: z.string().default(join(homedir(), '.agent-brain')),
  AGENT_BRAIN_DB: z.string().optional(),
  AGENT_BRAIN_DB_POOL: z.coerce.number().int().min(1).max(1000).optional(),
  AGENT_BRAIN_LLM: z.string().optional(),
  AGENT_BRAIN_EMBED: z.string().optional(),
  AGENT_BRAIN_CALLS_AT_ONCE: z.coerce.number('must be a whole number, like 4').int().min(1).max(32).optional(),
  AGENT_BRAIN_MONTHLY_TOKENS: z.coerce.number('must be a whole number, like 5000000').int().min(0).optional(),
  AGENT_BRAIN_ORIGIN: z.url({ protocol: /^https?$/ }).optional(),
  AGENT_BRAIN_URL: z.url({ protocol: /^https?$/ }).optional(),
  AGENT_BRAIN_KEY: z.string().optional(),
  AGENT_BRAIN_CREDITS_PER_MILLION_TOKENS: z.coerce.number('must be a number, like 2.5').positive().optional(),
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().min(0).max(65_535).default(4747),
});

/** Who decides who your people are: exactly one of these three ways. Read by `readPeople`, which says what is missing. */
const PEOPLE = ['AGENT_ACCESS_URL', 'AGENT_ACCESS_ID', 'AGENT_ACCESS_SECRET', 'HOST_APP_URL', 'HOST_APP_SECRET', 'OWNER_KEY'] as const;

export type Settings = ReturnType<typeof settings>;
export function settings(env: NodeJS.ProcessEnv = process.env) {
  // Compose files and shells pass a setting nobody filled in as an empty string.
  const given = Object.fromEntries(Object.entries(env).filter(([, value]) => value?.trim()));
  const read = Env.safeParse(given);
  if (!read.success) throw new Error(read.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n'));
  const e = read.data;
  const address = (url: string | undefined) => url?.replace(/\/$/, '');
  return {
    home: e.AGENT_BRAIN_HOME, db: e.AGENT_BRAIN_DB ?? join(e.AGENT_BRAIN_HOME, 'data'), dbPool: e.AGENT_BRAIN_DB_POOL,
    organiser: e.AGENT_BRAIN_LLM, embedder: e.AGENT_BRAIN_EMBED, callsAtOnce: e.AGENT_BRAIN_CALLS_AT_ONCE, monthlyTokenLimit: e.AGENT_BRAIN_MONTHLY_TOKENS ?? null,
    host: e.HOST, port: e.PORT, origin: address(e.AGENT_BRAIN_ORIGIN), url: address(e.AGENT_BRAIN_URL), key: e.AGENT_BRAIN_KEY,
    creditsPerMillionTokens: e.AGENT_BRAIN_CREDITS_PER_MILLION_TOKENS ?? null,
    people: Object.fromEntries(PEOPLE.flatMap((name) => (given[name] ? [[name, given[name]]] : []))) as Partial<Record<(typeof PEOPLE)[number], string>>,
  };
}
