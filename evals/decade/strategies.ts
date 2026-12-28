import { received } from './receipts.js';
import { hash } from '../scorecard/suites.js';
import { headers, type ReadTool } from '../portfolio/mcp.js';
import { budgets, type Question } from './contract.js';
import { answer, required, type RecordBody } from './reader.js';
import type { Trace, Trial } from './grade.js';

export const policies = ['scan', 'triage', 'focus'] as const;
export type Policy = (typeof policies)[number];
export type Message = { text: string; ms: number; structured: unknown };
export type Request = (tool: Trace['tool'], args: Record<string, unknown>) => Promise<Message>;

/** Shared request cache is outside the reader. Pay for every invocation, including repeats. */
export async function replay(q: Question, policy: Policy, request: Request, width: 1 | 4 = 1): Promise<Trial[]> {
  const records: RecordBody[] = [],
    trace: Trace[] = [],
    trials: Trial[] = [];
  const checkpoint = () => {
    trials.push({ id: q.id, budget: budgets[trials.length]!, answer: answer(q, records), trace: [...trace] });
  };
  const full = () => trace.length >= budgets.at(-1)!;
  const read: ReadTool = async (tool, args, capture) => {
    if (full()) throw new Error('Out of budget');
    if (trace.length === budgets[trials.length]) checkpoint();
    const { text, ms, structured } = await request(tool, args);
    capture?.(structured);
    trace.push({
      tool,
      ...(tool === 'open' && structured
        ? Array.isArray(args.ids)
          ? { ids: [...received(args.ids as string[], structured).keys()] }
          : { id: String(args.id) }
        : {}),
      ms,
      chars: text.length,
      digest: hash([{ tool, args }, text]),
    });
    return text;
  };
  const roles = required(q);
  for (const p of q.scope) {
    const want = (p.last - p.first + 1) * roles.length;
    const start = records.length;
    let snapshot: string | undefined;
    for (let page = 1; !full(); page++) {
      const inventory = await headers(read, {
        subject: p.mandate + ' FY' + (p.first === p.last ? p.first : ''),
        internal: true,
        to: 'board@aster.example',
        after: p.first + '-01-01',
        before: p.last + 1 + '-01-01',
        ...(policy === 'focus' ? { by: roles.map((r) => r + '@aster.example') } : {}),
        limit: 50,
        page,
        snapshot,
      });
      snapshot ??= inventory.snapshot;
      const selected = [];
      for (const h of inventory.sources) {
        if (full() || records.length - start >= want) break;
        const year = Number(/ FY(\d{4}) \| /.exec(h.title)?.[1]);
        const issuer = h.author?.split('@')[0] ?? '';
        const use =
          year >= p.first &&
          year <= p.last &&
          h.title.startsWith(p.mandate + ' FY') &&
          roles.includes(issuer) &&
          h.author === issuer + '@aster.example' &&
          h.cc.includes('audit@aster.example');
        if (!use && policy !== 'scan') continue;
        const id = h.attachments[0] ?? h.sourceId;
        selected.push({ id, issuer, scope: p.mandate + '/' + year, use });
      }
      for (let i = 0; i < selected.length && !full() && records.length - start < want; i += width) {
        const chunk = selected.slice(i, i + width);
        const ids = chunk.map((c) => c.id);
        const bodies = new Map<string, string>();
        if (width === 1) bodies.set(ids[0]!, await read('open', { id: ids[0] }));
        else
          await read('open', { ids }, (data) => {
            for (const [id, text] of received(ids, data)) bodies.set(id, text);
          });
        for (const { id, issuer, scope, use } of chunk)
          if (use && bodies.has(id)) records.push({ id, issuer, scope, text: bodies.get(id)! });
      }
      if (page >= inventory.pages || records.length - start >= want) break;
    }
    if (full()) break;
  }
  while (trials.length < budgets.length) checkpoint();
  return trials;
}
