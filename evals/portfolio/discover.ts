/** No supplied routing addresses. Infer a candidate scope from two agreeing signed record headers.
 * For the synthetic fixture only. A subject line cannot authenticate a real signatory. */
import { headers, type ReadTool } from './mcp.js';

export async function discover(read: ReadTool, fund: string) {
  const base = { kind: ['email'], attachment: ['csv'], all: true, metadataOnly: true, limit: 50 };
  const anchor = await headers(read, { ...base, subject: 'signed', internal: true });
  if (anchor.pages > 1) throw new Error('Anchor list incomplete');
  const routing = anchor.sources
    .filter(s => (' ' + s.title + ' ').includes(' ' + fund + ' '))
    .map(s => {
      if (!s.author || s.to.length !== 1 || s.cc.length !== 1) throw new Error('Unknown routing');
      return { from: s.author, to: s.to[0], cc: s.cc[0] };
    });
  if (routing.length < 2 || new Set(routing.map((r) => JSON.stringify(r))).size !== 1)
    throw new Error('Missing or ambiguous scope');
  const matches = await headers(read, { ...base, subject: fund, ...routing[0] });
  if (matches.pages > 1) throw new Error('Scope exceeds budget');
  const files = [...new Set(matches.sources.filter(s => !/draft/i.test(s.title)).flatMap(s => s.attachments))];
  if (files.length > 4) throw new Error('Too many candidates');
  for (const id of files) await read('open', { id });
}
