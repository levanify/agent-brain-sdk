/**
 * The MCP server: how any agent uses a brain. Few tools, because each costs tokens in every
 * conversation. The calling agent does the thinking: it searches, opens what looks right, follows
 * links and searches again. Results are evidence with sources, never a finished answer.
 *
 * Approving is not here on purpose. An agent reads mail written by strangers; only a person, in the
 * dashboard or the command line, can say yes to a merge, a new kind of thing or a skill.
 */
import { product, type Refusal } from '@agent-kit/product/effect';
import { textFile } from '@agent-kit/product/effect/node';
import { panelPage } from '@agent-kit/product/page';
import { GUIDED, guides, instructions, title } from '../actions/shelf.js';
import { tools } from '../actions/tools.js';
import { Invalid, NotFound, sayIssues } from '../errors.js';
import { VERSION } from '../version.js';

/** What `search`, `open` and `related` show beside a chat. Its address changes with its content, because chat apps keep pages. */
const panel = panelPage('agent-brain', 'Brain', textFile(new URL('../../web/panel.ts', import.meta.url)));

const broken: Refusal = { _tag: 'Broken', status: 500, code: 'internal', message: 'Something went wrong on the server.' };
/** A panel keeps what it shows if only the request was wrong. Otherwise access may be gone, or the source. */
const kitOf = ({ status }: Refusal) => (status >= 500 ? { unconfirmed: true } : status === 400 || status === 409 ? { refused: 'request' } : {});
const serverFor = (hasBrains: boolean) => product({
  name: 'agent-brain', version: VERSION, actions: tools, panel,
  title, instructions, ...(hasBrains && guides),
  tool: (made, { name, scope, destructive, idempotent, kit, opensPanel }) => ({
    ...made, inputSchema: { $schema: 'https://json-schema.org/draft/2020-12/schema', ...made.inputSchema },
    description: (hasBrains ? GUIDED[name] ?? '' : '') + made.description,
    annotations: scope === 'read' ? { readOnlyHint: true, openWorldHint: false } : { readOnlyHint: false, destructiveHint: destructive ?? false, idempotentHint: idempotent ?? false, openWorldHint: false },
    _meta: { kit: { v: 1, ...kit }, ...(opensPanel && { ui: { resourceUri: panel.resource.uri } }) },
  }),
  refusals: {
    invalid: (problems) => new Invalid({ message: sayIssues(problems.map(({ path, message }) => ({ path: path.map((p) => (typeof p === 'symbol' ? String(p) : p)), message }))) }),
    // An agent that may only read never saw these.
    scope: ({ name }) => new NotFound({ message: `Tool ${name} not found` }),
    // What is not there and what they may not see read the same.
    unknownTool: (name) => new NotFound({ message: `Tool ${name} not found` }),
    broken,
    json: ({ code, message }) => ({ error: { code, message } }),
    tool: (refusal) => ({ content: [{ type: 'text', text: refusal.message }], isError: true, _meta: { kit: kitOf(refusal) } }),
  },
  // Agent Access said no, which is no fault of this server.
  outcomeOf: (status) => (status >= 500 && status !== 502 ? 'failed' : 'refused'),
});
const [full, empty] = [serverFor(true), serverFor(false)];
/** What an agent finds: more if there is a brain for it. */
export const serverOf = (brains: readonly unknown[]) => (brains.length ? full : empty);
