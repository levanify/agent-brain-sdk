/** Skills as files, for clients that load them by themselves: the extension `io.modelcontextprotocol/skills` of MCP. */
import type { Resource } from '@agent-kit/product/effect';
import { Effect, Schema } from 'effect';
import { skillFile } from '../core/skills.js';
import { sha } from '../rules/text.js';
import { Invalid } from '../errors.js';
import type { Skill } from '../types.js';
import { guide, guideName } from '../core/guide.js';

interface Served { uri: string; size: number; text: string; frontmatter: { name: string; description: string; metadata?: Record<string, string> } }
const served = (text: string, frontmatter: Served['frontmatter']): Served => ({ uri: `skill://${frontmatter.name}/SKILL.md`, size: new TextEncoder().encode(text).length, text, frontmatter });
/** The head of the packaged guide has only fields like these. */
const head = (name: string): string => new RegExp(`^ *${name}: "?(.*?)"?$`, 'm').exec(guide)?.[1] ?? '';
const packaged = served(guide, { name: guideName, description: head('description'), metadata: { version: head('version'), origin: head('origin') } });

/** By name. The packaged guide wins over a skill of that name, which can still be opened by its id. */
export const serve = (skills: readonly Skill[]): Served[] => [
  ...skills.filter((s) => s.name !== guideName).map((s) => served(skillFile(s), { name: s.name, description: s.description, metadata: { version: String(s.version), 'skill-id': s.id } })), packaged,
].toSorted((a, b) => (a.uri < b.uri ? -1 : 1));

const markdown = { mimeType: 'text/markdown' };
export const listed = (all: readonly Served[]): Resource[] => all.map(({ uri, size, frontmatter: { name, description } }) => ({ uri, name, description, ...markdown, size }));
const entry = ({ uri, frontmatter, text, size }: Served) => ({ uri, frontmatter, resources: [{ uri, digest: `sha256:${sha(text)}`, size }] });
const Named = Schema.Struct({ uri: Schema.String });
const uriOf = (method: string, params: unknown) => Effect.mapError(Schema.decodeUnknownEffect(Named)(params), () => new Invalid({ message: `Invalid params for ${method}: uri: Invalid input: expected string` }));
const folderOf = ({ uri }: Served) => uri.slice(0, -'/SKILL.md'.length);

export const read = (all: readonly Served[], uri: string) => {
  const found = all.find((s) => s.uri === uri);
  if (found) return Effect.succeed({ contents: [{ uri, ...markdown, text: found.text }] });
  return Effect.fail(new Invalid({ message: all.some((s) => folderOf(s) === uri) ? `${uri} is a directory; use resources/directory/read` : `Resource not found: ${uri}` }));
};
export const methodsOver = <E, R>(all: Effect.Effect<readonly Served[], E, R>) => ({
  'skills/list': () => Effect.map(all, (skills) => ({ skills: skills.map(entry) })),
  'skills/get': Effect.fnUntraced(function* (params: unknown) {
    const { uri } = yield* uriOf('skills/get', params);
    const found = (yield* all).find((s) => s.uri === uri);
    return found ? { skill: entry(found) } : yield* new Invalid({ message: `No skill is served at ${uri}` });
  }),
  'resources/directory/read': Effect.fnUntraced(function* (params: unknown) {
    const { uri } = yield* uriOf('resources/directory/read', params);
    const found = (yield* all).find((s) => folderOf(s) === uri);
    return found ? { resources: [{ uri: found.uri, name: 'SKILL.md', ...markdown, size: found.size }] } : yield* new Invalid({ message: `${uri} is not a directory resource` });
  }),
});
export const capability = { extensions: { 'io.modelcontextprotocol/skills': { directoryRead: true } } };
export const templates = [{ name: 'io.modelcontextprotocol/skills', uriTemplate: 'skill://{+path}' }];
