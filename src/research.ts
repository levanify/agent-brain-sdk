/** Caller-side research state for one investigation. No new storage, graph, or permission model. */
import { int, isoDateTime } from '@agent-kit/product/effect/schema';
import { Effect, Result, Schema, SchemaTransformation } from 'effect';
import { momentOf } from './rules/dates.js';
import { defang } from './rules/text.js';
import { readAs, Unsound } from './errors.js';
import { line, list } from './fields.js';
import { BatchInput, type Batch, type BatchItem, type EveryInput, type Everything } from './types.js';

const label = line(200);
const ORIGINAL = /^s_[a-f0-9]{16}$/;
const original = Schema.String.check(Schema.isPattern(ORIGINAL));
const distinct = (message: string) => Schema.makeFilter((xs: readonly string[]) => (new Set(xs).size === xs.length ? undefined : message));
const dimensions = (max: number) => list(label).check(Schema.isMinLength(1), Schema.isMaxLength(max), distinct('Duplicate dimension'));
const Cell = Schema.Struct({
  unit: label,
  need: label,
  ids: list(original).check(Schema.isMaxLength(200), distinct('Duplicate original')),
  excluded: Schema.optional(line(500)),
}).check(Schema.makeFilter((c) => (!c.excluded || c.ids.length === 0 ? undefined : 'Exclusions must have no evidence IDs')));
/** Unlike most inputs, these refuse a field that they do not know. */
export const CoveragePlan = Schema.Struct({
  units: dimensions(500),
  needs: dimensions(64),
  cells: list(Cell).check(Schema.isMaxLength(32000)),
});
export type CoveragePlan = typeof CoveragePlan.Encoded;
export type ResearchHeader = { id: string; title: string; author: string | null; attachments: string[] };
const unsound = (message: string) => Result.fail(new Unsound({ message }));
export type Match<T> = (unit: string, header: T) => boolean | 'files';

/** Selectors are trusted caller code. A missing attachment is an unknown, not a successful read of its envelope. */
export const planFromInventory = <T extends ResearchHeader>(
  rows: readonly T[],
  units: string[],
  selectors: Record<string, Match<T>>,
) => Result.gen(function* () {
  const needs = yield* readAs(dimensions(64))(Object.keys(selectors));
  const roster = yield* readAs(dimensions(500))(units);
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
  const plan: CoveragePlan = { units: roster, needs, cells };
  return plan;
});

/** Coverage measures designated originals actually read. Verification of claims is a separate step. */
export const coverage = (input: CoveragePlan, receipts: ReadonlyMap<string, BatchItem['status']>) => Result.gen(function* () {
  const { units, needs, cells } = yield* readAs(CoveragePlan)(input);
  const key = (unit: string, need: string) => JSON.stringify([unit, need]);
  const index = new Map<string, typeof Cell.Type>();
  for (const c of cells) {
    const k = key(c.unit, c.need);
    if (!units.includes(c.unit) || !needs.includes(c.need) || index.has(k)) return yield* unsound('Unknown or duplicate cell');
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
});

const utc = isoDateTime.check(Schema.makeFilter((t) => (Number.isFinite(Date.parse(t)) ? undefined : 'Invalid input'))).pipe(
  Schema.decodeTo(Schema.String, SchemaTransformation.transform({ decode: (t) => momentOf(t).toISOString(), encode: (t) => t })));
const Query = Schema.Struct({ person: label, purpose: label, asOf: utc });
const TASKS = ['accepted', 'proposed', 'fulfilled', 'cancelled'];
const Event = Schema.Struct({
  id: original,
  quote: line(2000),
  person: label,
  purpose: label,
  actor: label,
  kind: Schema.Literals(['introduced', 'owner', 'consent', 'revoked', 'conflict', 'cleared', 'proposed', 'accepted', 'fulfilled', 'cancelled']),
  at: utc,
  knownAt: utc,
  until: Schema.optional(utc),
  task: Schema.optional(label),
  due: Schema.optional(utc),
}).check(
  Schema.makeFilter((e) => (!e.until || e.at < e.until ? undefined : 'Invalid expiry')),
  Schema.makeFilter((e) => (!TASKS.includes(e.kind) || e.task ? undefined : 'Missing task identity')),
  Schema.makeFilter((e) => (e.kind !== 'accepted' || (e.due && e.due >= e.at) ? undefined : 'Invalid deadline')));
export type RelationshipEvent = typeof Event.Encoded;
export type RelationshipQuery = typeof Query.Encoded;
type Fact = typeof Event.Type;
type Resolution = {
  state: Fact['kind'] | 'unknown' | 'ambiguous' | 'expired';
  ids: string[];
  actor?: string;
  at?: string;
  due?: string;
};

/** Stable identifiers and classifications are caller assertions, not grants. Match quotes against bodies, never headers. */
const relationshipHistory = (
  events: RelationshipEvent[],
  input: RelationshipQuery,
  evidence: ReadonlyMap<string, BatchItem>,
) => Result.gen(function* () {
  const { person, purpose, asOf } = yield* readAs(Query)(input);
  const timeline: Fact[] = [];
  const unverified = new Set<string>();
  for (const e of yield* readAs(list(Event).check(Schema.isMaxLength(10000)))(events)) {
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
});

/** What an investigation asks of a brain. */
export interface Researched<E, R> {
  readonly openMany: (input: BatchInput) => Effect.Effect<Batch, E, R>;
  readonly every: (raw: EveryInput) => Effect.Effect<Everything, E, R>;
}
/** Short-lived, caller-local record of reads. Start a new session when access or inventory changes. */
export function researchWorkspace<E, R>(brain: Researched<E, R>) {
  const records = new Map<string, BatchItem>();
  let searches = 0,
    calls = 0,
    chars = 0,
    requested = 0;
  return {
    inventory: Effect.fn('research.inventory')(function* (scope: Omit<EveryInput, 'snapshot' | 'page' | 'limit' | 'metadataOnly'> = {}, maxPages: number = 10) {
      yield* Effect.fromResult(readAs(int.check(Schema.isGreaterThanOrEqualTo(1), Schema.isLessThanOrEqualTo(100)))(maxPages));
      const rows: Everything['sources'] = [];
      let snapshot: string | undefined;
      for (let page = 1; page <= maxPages; page++) {
        searches++;
        const result: Everything = yield* brain.every({ ...scope, page, limit: 50, metadataOnly: true, snapshot });
        snapshot ??= result.snapshot;
        if (result.page !== page || result.missing.length || result.snapshot !== snapshot)
          return yield* new Unsound({ message: 'Incomplete or changed inventory' });
        rows.push(...result.sources);
        if (page >= result.pages) {
          if (rows.length !== result.total || new Set(rows.map((r) => r.sourceId)).size !== rows.length)
            return yield* new Unsound({ message: 'Missing or duplicate records' });
          return {
            snapshot,
            partly: result.partly,
            rows: rows.map((r) => ({ ...r, id: r.sourceId, attachments: r.attachments.map((a) => a.id) })),
          };
        }
      }
      return yield* new Unsound({ message: 'Inventory exceeds page budget. Narrow the scope.' });
    }),
    read: Effect.fn('research.read')(function* (ids: string[]) {
      const input = yield* Effect.fromResult(readAs(BatchInput)({ ids }));
      calls++;
      requested += input.ids.length;
      const result = yield* brain.openMany(input);
      chars += result.chars;
      for (const item of result.items) records.set(item.id, structuredClone(item));
      return result;
    }),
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
