import { z } from 'zod';
import { isId } from '../../src/ids.js';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { serveTo } from '../bench.js';
import type { Db } from '../../src/index.js';

export type Tool = 'search' | 'open';
export interface Call {
  tool: Tool;
  args: Record<string, unknown>;
  result: string;
  ms: number;
}
export type ReadTool = (tool: Tool, args: Record<string, unknown>, capture?: (data: unknown) => void) => Promise<string>;

const sourceId = z.string().refine(id => isId('source', id));
const inventory = z.object({
  kind: z.literal('inventory'), page: z.number(), pages: z.number(), snapshot: z.string().length(64), hasGaps: z.boolean(),
  sources: z.array(z.object({ sourceId, evidence: z.string(), attachments: z.array(sourceId) })),
});
const header = z.object({ title: z.string(), author: z.string().nullable(), to: z.array(z.string()), cc: z.array(z.string()) });
/** Keep routing as data. Never derive source IDs by scanning untrusted subject lines. */
export async function headers(read: ReadTool, args: Record<string, unknown>) {
  let data: unknown;
  await read('search', { ...args, all: true, metadataOnly: true }, value => { data = value; });
  const page = inventory.parse(data);
  if (page.hasGaps || page.page !== (args.page ?? 1)) throw new Error('Incomplete inventory');
  const sources = page.sources.map(({ sourceId, attachments, evidence }) => {
    const [start, , json, end] = evidence.split('\n');
    if (start !== '<agent-brain>' || end !== '</agent-brain>' || !json) throw new Error('Invalid headers');
    return { sourceId, attachments, ...header.parse(JSON.parse(json)) };
  });
  return { ...page, sources };
}
export async function withMcp<T>(db: Db, brain: string, run: (read: ReadTool, calls: Call[]) => Promise<T>) {
  const server = await serveTo(db);
  const { address, key } = server.at(brain);
  const client = new Client({ name: 'brain-eval', version: '1' });
  try {
    await client.connect(
      new StreamableHTTPClientTransport(new URL(address), { requestInit: { headers: { authorization: 'Bearer ' + key } } }),
    );
    const tools = (await client.listTools()).tools.map((t) => t.name);
    for (const t of ['search', 'open']) if (!tools.includes(t)) throw new Error('Missing MCP tool ' + t);
    const calls: Call[] = [];
    const read: ReadTool = async (tool, args, capture) => {
      if (!['search', 'open'].includes(tool) || 'brain' in args) throw new Error('Read only the assigned brain');
      const started = performance.now();
      const response = await client.callTool({ name: tool, arguments: args });
      const result = response.content.map((c) => (c.type === 'text' ? c.text : '')).join('\n');
      if (response.isError || !result) throw new Error('MCP ' + tool + ' failed: ' + result.slice(0, 200));
      capture?.(response.structuredContent);
      calls.push({ tool, args, result, ms: Math.round(performance.now() - started) });
      return result;
    };
    return await run(read, calls);
  } finally {
    await client.close();
    server.close();
  }
}

export const ids = (text: string) => [...new Set(text.match(/\bs_[a-f0-9]{16}\b/g) ?? [])];
export const opened = (calls: Call[]) => calls.filter((c) => c.tool === 'open').map((c) => String(c.args.id));
export const target = (fund: string) =>
  'Looking across ' +
  fund +
  ' investments, what were our most costly waived controls, which mistakes were foreseeable and how should we change our next decision? Reconcile approved forecasts and final cash proceeds.';
export async function collect(read: ReadTool, fund: string, scoped: boolean) {
  if (!scoped) {
    const hits = await read('search', { query: target(fund), limit: 5 });
    for (const id of ids(hits).slice(0, 5)) await read('open', { id });
    return;
  }
  const request = {
    kind: ['email'],
    subject: fund,
    from: 'records@heathmere.example',
    to: 'board@heathmere.example',
    cc: 'audit@heathmere.example',
    attachment: ['csv'],
    all: true,
    metadataOnly: true,
    limit: 3,
  };
  const files = new Set<string>();
  let snapshot: string | undefined;
  for (let page = 1; ; page++) {
    const result = await headers(read, { ...request, page, snapshot });
    for (const item of result.sources) {
      if (!/draft/i.test(item.title)) for (const id of item.attachments) files.add(id);
    }
    if (page >= result.pages) break;
    snapshot ??= result.snapshot;
    if (!snapshot || page >= 6) throw new Error('Inventory incomplete');
  }
  for (const id of [...files].slice(0, 5)) await read('open', { id });
}
