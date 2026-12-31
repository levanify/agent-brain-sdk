import { z } from 'zod';
import { BatchInput } from '../../src/index.js';

const receipt = z.object({
  kind: z.literal('batch'),
  items: z
    .array(
      z.object({
        id: z.string(),
        status: z.enum(['read', 'unavailable', 'deferred', 'unread', 'partial', 'superseded']),
        evidence: z.string().optional(),
      }),
    )
    .max(4),
});

/** Only count complete, current, wrapped originals actually delivered, in request order. */
export function received(ids: string[], data: unknown, delivered?: string) {
  BatchInput.parse({ ids });
  const { items } = receipt.parse(data);
  if (items.length !== ids.length || items.some((item, i) => item.id !== ids[i])) throw new Error('Mismatched batch');
  const bodies = new Map<string, string>();
  for (const item of items) {
    if (item.status !== 'read') continue;
    const body = item.evidence;
    if (
      !body?.startsWith('<agent-brain>\n') ||
      !body.endsWith('\n</agent-brain>') ||
      (delivered !== undefined && !delivered.includes(body)) ||
      /<\/?agent-brain/i.test(body.slice(14, -15))
    )
      throw new Error('Missing or unsafe evidence');
    bodies.set(item.id, body);
  }
  return bodies;
}
