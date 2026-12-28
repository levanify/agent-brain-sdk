/** Caller-side research state for one investigation. No new storage, graph, or permission model. */
import { z } from 'zod';
import type { Brain } from './core/brain.js';
import { defang } from './core/text.js';
import { BatchInput, type Batch, type BatchItem, type EveryInput, type Everything } from './types.js';

const label = z.string().trim().min(1).max(200);
const original = z.string().regex(/^s_[a-f0-9]{16}$/);
const distinct = (xs: string[]) => new Set(xs).size === xs.length;
const dimensions = (max: number) => z.array(label).min(1).max(max).refine(distinct, 'Duplicate dimension');
const cell = z
  .object({
    unit: label,
    need: label,
    ids: z.array(original).max(200).refine(distinct, 'Duplicate original'),
    excluded: z.string().trim().min(1).max(500).optional(),
  })
  .strict()
  .refine((c) => !c.excluded || c.ids.length === 0, 'Exclusions must have no evidence IDs');
export const CoveragePlan = z
  .object({
    units: dimensions(500),
    needs: dimensions(64),
    cells: z.array(cell).max(32000),
  })
  .strict();
export type CoveragePlan = z.input<typeof CoveragePlan>;
export type ResearchHeader = { id: string; title: string; author: string | null; attachments: string[] };
type Match<T> = (unit: string, header: T) => boolean | 'files';

/** Selectors are trusted caller code. A missing attachment is an unknown, not a successful read of its envelope. */
export function planFromInventory<T extends ResearchHeader>(
  rows: readonly T[],
  units: string[],
  selectors: Record<string, Match<T>>,
): CoveragePlan {
  const needs = dimensions(64).parse(Object.keys(selectors));
  const roster = dimensions(500).parse(units);
  const cells = [];
  for (const unit of roster)
    for (const need of needs) {
      const ids = new Set<string>();
      let missing = false;
      for (const header of rows) {
        const match = selectors[need]!(unit, header);
        if (match === 'files') {
          if (!header.attachments.length) missing = true;
          else for (const id of header.attachments) ids.add(id);
        } else if (match) ids.add(header.id);
      }
      cells.push({ unit, need, ids: missing ? [] : [...ids] });
    }
  return { units: roster, needs, cells };
}

/** Coverage measures designated originals actually read. Verification of claims is a separate step. */
export function coverage(input: CoveragePlan, receipts: ReadonlyMap<string, BatchItem['status']>) {
  const { units, needs, cells } = CoveragePlan.parse(input);
  const key = (unit: string, need: string) => JSON.stringify([unit, need]);
  const index = new Map<string, z.output<typeof cell>>();
  for (const c of cells) {
    const k = key(c.unit, c.need);
    if (!units.includes(c.unit) || !needs.includes(c.need) || index.has(k)) throw new Error('Unknown or duplicate cell');
    index.set(k, c);
  }
  const queue = new Set<string>();
  const rows = needs.flatMap((need) =>
    units.map((unit) => {
      const c = index.get(key(unit, need));
      const ids = c?.ids ?? [];
      const missing = ids.filter((id) => receipts.get(id) !== 'read');
      for (const id of missing) if (!receipts.has(id)) queue.add(id);
      const state = c?.excluded
        ? 'excluded'
        : !ids.length
          ? 'unknown'
          : !missing.length
            ? 'read'
            : missing.some((id) => receipts.has(id))
              ? 'check'
              : 'pending';
      return { unit, need, state, ids, missing, ...(c?.excluded ? { reason: c.excluded } : {}) };
    }),
  );
  return {
    rows,
    next: [...queue].slice(0, 4),
    pending: queue.size,
    unknown: rows.filter((c) => c.state === 'unknown').length,
    read: rows.filter((c) => c.state === 'read').length,
    required: rows.filter((c) => c.state !== 'excluded').length,
    gaps: rows.filter((c) => c.state !== 'read' && c.state !== 'excluded'),
  };
}

const utc = z.iso
  .datetime()
  .refine((t) => Number.isFinite(Date.parse(t)))
  .transform((t) => new Date(t).toISOString());
const query = z.object({ person: label, purpose: label, asOf: utc }).strict();
const event = z
  .object({
    id: original,
    quote: z.string().trim().min(1).max(2000),
    person: label,
    purpose: label,
    actor: label,
    kind: z.enum([
      'introduced',
      'owner',
      'consent',
      'revoked',
      'conflict',
      'cleared',
      'proposed',
      'accepted',
      'fulfilled',
      'cancelled',
    ]),
    at: utc,
    knownAt: utc,
    until: utc.optional(),
    task: label.optional(),
    due: utc.optional(),
  })
  .strict()
  .refine((e) => !e.until || e.at < e.until, 'Invalid expiry')
  .refine((e) => !['accepted', 'proposed', 'fulfilled', 'cancelled'].includes(e.kind) || e.task, 'Missing task identity')
  .refine((e) => e.kind !== 'accepted' || (e.due && e.due >= e.at), 'Invalid deadline');
export type RelationshipEvent = z.input<typeof event>;
export type RelationshipQuery = z.input<typeof query>;
type Fact = z.output<typeof event>;
type Resolution = {
  state: Fact['kind'] | 'unknown' | 'ambiguous' | 'expired';
  ids: string[];
  actor?: string;
  at?: string;
  due?: string;
};

/** Stable identifiers and classifications are caller assertions, not grants. Match quotes against bodies, never headers. */
function relationshipHistory(
  events: RelationshipEvent[],
  input: RelationshipQuery,
  evidence: ReadonlyMap<string, BatchItem>,
) {
  const { person, purpose, asOf } = query.parse(input);
  const timeline: Fact[] = [];
  const unverified = new Set<string>();
  for (const e of z.array(event).max(10000).parse(events)) {
    if (e.person !== person || e.purpose !== purpose || e.at > asOf || e.knownAt > asOf) continue;
    const record = evidence.get(e.id);
    if (record?.status !== 'read' || (record.at !== null && !(Date.parse(record.at) <= Date.parse(asOf)))) {
      unverified.add(e.id);
      continue;
    }
    // Batch headers use one JSON line followed by a blank line. Never match a title or a wrapper.
    const body = record.evidence.split('\n').slice(4, -1).join('\n');
    if (!body.includes(defang(e.quote))) {
      unverified.add(e.id);
      continue;
    }
    timeline.push(e);
  }
  timeline.sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
  function latest(kinds: Fact['kind'][], filter: (e: Fact) => boolean = () => true): Resolution {
    const list = timeline.filter((e) => kinds.includes(e.kind) && filter(e));
    const last = list.at(-1);
    if (!last) return { state: 'unknown', ids: [] };
    const tie = list.filter((e) => e.at === last.at);
    const ids = [...new Set(tie.map((e) => e.id))];
    if (tie.some((e) => e.actor !== last.actor || e.kind !== last.kind || e.until !== last.until || e.due !== last.due))
      return { state: 'ambiguous', ids };
    if (last.until && last.until <= asOf) return { state: 'expired', ids };
    return { state: last.kind, actor: last.actor, at: last.at, ids, ...(last.due ? { due: last.due } : {}) };
  }
  const owner = latest(['owner']);
  const introduction = latest(['introduced'], (e) => e.actor === owner.actor);
  const permission = latest(['consent', 'revoked']);
  const clearance = latest(['conflict', 'cleared'], (e) => e.actor === owner.actor);
  const tasks = [...new Set(timeline.filter((e) => e.kind === 'accepted').map((e) => e.task!))].map((task) => {
    const accepted = latest(['accepted'], (e) => e.task === task);
    const last = latest(['accepted', 'fulfilled', 'cancelled'], (e) => e.task === task);
    const unresolved = last.state === 'ambiguous' || accepted.state !== 'accepted' || last.actor !== accepted.actor;
    const status = unresolved ? 'check' : last.state === 'accepted' ? (asOf > last.due! ? 'overdue' : 'open') : last.state;
    return { task, status, accepted, last };
  });
  const blockers = [];
  if (unverified.size) blockers.push('unverified evidence');
  if (owner.state !== 'owner') blockers.push('unconfirmed owner');
  if (introduction.state !== 'introduced') blockers.push('no verified introduction');
  if (permission.state !== 'consent' || permission.actor !== owner.actor || !owner.at || permission.at! < owner.at)
    blockers.push('no current scoped consent for this owner');
  if (
    clearance.state !== 'cleared' ||
    !owner.at ||
    clearance.at! < owner.at ||
    (permission.at && clearance.at! < permission.at)
  )
    blockers.push('confirm current conflict check');
  return {
    person,
    purpose,
    asOf,
    owner,
    introduction,
    permission,
    clearance,
    blockers,
    tasks,
    unverified: [...unverified],
    timeline,
  };
}

/** Short-lived, caller-local record of reads. Start a new session when access or inventory changes. */
export function researchWorkspace(brain: Pick<Brain, 'openMany' | 'every'>) {
  const records = new Map<string, BatchItem>();
  let searches = 0,
    calls = 0,
    chars = 0,
    requested = 0;
  return {
    async inventory(scope: Omit<EveryInput, 'snapshot' | 'page' | 'limit' | 'metadataOnly'> = {}, maxPages = 10) {
      z.number().int().min(1).max(100).parse(maxPages);
      const rows: Everything['sources'] = [];
      let snapshot: string | undefined;
      for (let page = 1; page <= maxPages; page++) {
        searches++;
        const result = await brain.every({ ...scope, page, limit: 50, metadataOnly: true, snapshot });
        snapshot ??= result.snapshot;
        if (result.page !== page || result.missing.length || result.snapshot !== snapshot)
          throw new Error('Incomplete or changed inventory');
        rows.push(...result.sources);
        if (page >= result.pages) {
          if (rows.length !== result.total || new Set(rows.map((r) => r.sourceId)).size !== rows.length)
            throw new Error('Missing or duplicate records');
          return {
            snapshot,
            partly: result.partly,
            rows: rows.map((r) => ({ ...r, id: r.sourceId, attachments: r.attachments.map((a) => a.id) })),
          };
        }
      }
      throw new Error('Inventory exceeds page budget. Narrow the scope.');
    },
    async read(ids: string[]) {
      const input = BatchInput.parse({ ids });
      calls++;
      requested += input.ids.length;
      const result: Batch = await brain.openMany(input);
      chars += result.chars;
      for (const item of result.items) records.set(item.id, structuredClone(item));
      return result;
    },
    coverage: (plan: CoveragePlan) => coverage(plan, new Map([...records].map(([id, r]) => [id, r.status]))),
    relationships: (events: RelationshipEvent[], q: RelationshipQuery) => relationshipHistory(events, q, records),
    costs: () => ({
      searches,
      calls,
      requested,
      chars,
      read: [...records.values()].filter((r) => r.status === 'read').length,
    }),
  };
}
