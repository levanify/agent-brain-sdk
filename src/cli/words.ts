/** What can be typed after `agent-brain`, and what its help says. */
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { VERSION } from '../version.js';

export const help = (home: string) => `agent-brain ${VERSION}: a brain your team feeds, that any AI agent can ask

Set up
  serve [--host 127.0.0.1]    run the server, the dashboard and the work in the background
  create <name> [--purpose <text>] [--domain <acme.com> ...] [--organization <id>]
  brains                      the brains you can open
  connect                     how to connect Claude, Codex and others

With several brains, add --brain <name or id> to what follows.

Feed
  feed <file or folder> ...   any file: mail, documents, sheets, pictures, archives   [--external]
  rule add <name> --do <instructions> [--when <schedule>]
  rules | rule remove <id>
  tend                        do now what is waiting: read files, and make labels and facts where they are on
  labels on|off               say for each part whom and what it is about    (off until you define a kind of thing)
  facts on|off                write down each fact with its date and source  (off: the dearest, and rarely needed)
  relabel                     put the labels on again, after types or topics have changed

Ask
  search [words] [--history] [--metadata JSON] [--effective-on YYYY-MM-DD]
                 [--by LABEL ...] [--after YYYY-MM-DD] [--before YYYY-MM-DD]
                 [--headers [--oldest] [--page N --snapshot TOKEN]]  list the full scope a page at a time
  --metadata JSON   attach fields on feed, or require exact matches on search
  open <name or id>
  fetch <source id> [file]    the original file, as it was fed
  gaps                        questions it could not answer

Look after
  Share a brain, or delete it, in the dashboard.
  review                      what waits for an owner
  approve <id> | reject <id>
  erase <source id>           remove a source, what it brought, and every fact only they support
                              [--linked] also the mail it came with and the conversation, [--only] not those
  export <folder>             every page as markdown

Settings (environment)
  AGENT_BRAIN_LLM     anthropic/<model>, openai/<model>, claude/<model> (uses the Claude Code sign-in) or command:<program>
                      Search needs no model. Labels and facts do, in the brains where they are on
  AGENT_BRAIN_LABEL   the same, for another model that only makes the labels
  AGENT_BRAIN_EMBED   openai/<model>, optional: adds search by meaning
  AGENT_BRAIN_FILES   where the originals are kept: a folder (default ${join(home, 'files')}) or s3://<bucket>/<folder>.
                      For S3 made by others: AGENT_BRAIN_S3_ENDPOINT, AGENT_BRAIN_S3_REGION. Keys as for any AWS tool.
  AGENT_BRAIN_LOCAL_OCR   optional Tesseract language code, such as eng or eng+fra. Uses local OCR first.
  AGENT_DOC_PARSER_URL, AGENT_DOC_PARSER_KEY   an agent-doc-parser service, for scans, pictures, tables and layout.
                      AGENT_DOC_PARSER_LANGUAGES, like "en zh-Hans", for what is in the scans
  AGENT_BRAIN_MAX_FILE_MB   the largest file it takes (default 200)
  AGENT_BRAIN_DB      a folder (default ${join(home, 'data')}) or postgres://...
  AGENT_BRAIN_ORIGIN  the address people open, if it is not http://127.0.0.1:4747
  AGENT_ACCESS_URL, AGENT_ACCESS_ID, AGENT_ACCESS_SECRET   people sign in with Agent Access, and can share brains
  HOST_APP_URL, HOST_APP_SECRET                            or they are the people of your own app
  OWNER_KEY                                                or there is only you. Made for you on your own computer.
  AGENT_BRAIN_URL, AGENT_BRAIN_KEY   for the other commands: a server elsewhere, and an agent's key to it. An agent cannot
                                     decide, erase or make a brain. Without them they use the server on this computer.
  AGENT_BRAIN_CALLS_AT_ONCE          model calls at the same time while organising (default 4)
  AGENT_BRAIN_MONTHLY_TOKENS         stop making labels and facts after this many model tokens in a month
  AGENT_BRAIN_CREDITS_PER_MILLION_TOKENS   what "organise now" costs whoever asks for it, if Agent Access runs credits`;

const OPTIONS = {
  by: { type: 'string', multiple: true }, after: { type: 'string' }, before: { type: 'string' }, oldest: { type: 'boolean' },
  metadata: { type: 'string' }, headers: { type: 'boolean' }, page: { type: 'string' }, snapshot: { type: 'string' }, 'effective-on': { type: 'string' },
  name: { type: 'string' }, brain: { type: 'string' }, organization: { type: 'string' }, purpose: { type: 'string' }, domain: { type: 'string', multiple: true }, host: { type: 'string' }, external: { type: 'boolean' }, linked: { type: 'boolean' }, only: { type: 'boolean' },
  do: { type: 'string' }, when: { type: 'string' }, history: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean' },
} as const;
/** The words and the flags of a command line. */
export const typed = (argv: readonly string[]) => parseArgs({ args: [...argv], allowPositionals: true, options: OPTIONS });
export type Typed = ReturnType<typeof typed>;
