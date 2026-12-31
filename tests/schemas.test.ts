/** What comes from outside is checked by these. Each says yes to what it is for, fills in what was left out, and refuses the rest. */
import { expect, it } from 'vitest';
import { inputJsonSchema } from '@agent-kit/product/effect/schema';
import * as sdk from '../src/index.js';
import { FeedInput } from '../src/types.js';

const { MAX_SOURCE_CHARS } = sdk;
const LONG = 'x'.repeat(5000);
interface Case { schema: sdk.Checker<unknown>; takes: [given: unknown, becomes: unknown][]; refuses: unknown[] }
const feed = { key: 'a', title: 'A', text: 'Said.' };
const CASES = {
  BatchInput: { schema: sdk.BatchInput, takes: [[{ ids: ['s_0000000000000001'] }, { ids: ['s_0000000000000001'] }]], refuses: [{ ids: [] }, { ids: ['s_1'] }, { ids: ['s_0000000000000001', 's_0000000000000001'] }, { ids: Array.from({ length: 5 }, (_, i) => `s_000000000000000${i}`) }, { ids: ['s_0000000000000001'], erase: true }] },
  BrainInput: { schema: sdk.BrainInput, takes: [[{ name: ' Team ' }, { name: 'Team', purpose: '', domains: [], facts: false }]], refuses: [{ name: ' ' }, { name: LONG }, { name: 'Team', domains: ['not a domain'] }, {}] },
  ClaimStatus: { schema: sdk.ClaimStatus, takes: [['past', 'past']], refuses: ['gone', null] },
  CoveragePlan: { schema: sdk.CoveragePlan, takes: [[{ units: ['A'], needs: ['memo'], cells: [] }, { units: ['A'], needs: ['memo'], cells: [] }]], refuses: [{}, null, { units: [], needs: ['memo'], cells: [] }] },
  AnalysisTemplate: { schema: sdk.AnalysisTemplate, takes: [[{ question: 'Paid?', version: '1', columns: { cost: 'number' }, cases: [{ key: 'North' }] }, { question: 'Paid?', version: '1', columns: { cost: 'number' }, cases: [{ key: 'North', aliases: [] }] }]], refuses: [{ question: 'Paid?', version: '1', columns: { cost: 'date' }, cases: [{ key: 'North' }] }, { question: 'Paid?', version: '1', columns: {}, cases: [] }] },
  Decision: { schema: sdk.Decision, takes: [[{ id: 'm_1', approve: true }, { id: 'm_1', approve: true, note: '' }]], refuses: [{ id: 'm_1' }, { id: 'm_1', approve: 'yes' }, { approve: true }] },
  EveryInput: { schema: sdk.EveryInput, takes: [[{ query: ' crane ' }, { query: 'crane', order: 'newest', metadataOnly: false, limit: 40, page: 1 }]], refuses: [{ query: LONG }, { order: 'best' }, { snapshot: 'x' }, { kind: ['fax'] }, { after: 'soon' }] },
  FeedInput: { schema: sdk.FeedInput, takes: [[{ ...feed, to: ['', 'Mei'], external: true }, { ...feed, kind: 'document', people: [], to: ['Mei'], cc: [], thread: [], external: true, why: '' }]], refuses: [{ ...feed, key: '' }, { ...feed, text: ' ' }, { ...feed, url: 'javascript:alert(1)' }, { ...feed, at: 'soon' }, { ...feed, kind: 'fax' }, { ...feed, metadata: { effectiveAt: '2026-02-01', effectiveUntil: '2026-01-01' } }] },
  Filter: { schema: sdk.Filter, takes: [[{ do: 'leave_out', from: ['spam.example'] }, { do: 'leave_out', from: ['spam.example'], name: '', fixed: false }]], refuses: [{}, { do: 'delete' }, { do: 'take', olderThanDays: 0 }, { do: 'take', largerThanMb: -1 }] },
  LookInput: { schema: sdk.LookInput, takes: [[{ mine: 'true', offset: '50' }, { show: 'all', mine: true, words: '', offset: 50, limit: 50 }]], refuses: [{ show: 'secrets' }, { limit: 201 }, { offset: -1 }] },
  PolicyInput: { schema: sdk.PolicyInput, takes: [[{}, { filters: [], screen: '', extract: '' }]], refuses: [{ screen: LONG }, { filters: [{ do: 'maybe' }] }] },
  Role: { schema: sdk.Role, takes: [['viewer', 'viewer'], ['owner', 'owner']], refuses: ['admin', ''] },
  RuleInput: { schema: sdk.RuleInput, takes: [[{ name: 'Cranes', instructions: 'Bring them.' }, { name: 'Cranes', instructions: 'Bring them.', schedule: 'every weekday morning' }]], refuses: [{ name: 'Cranes' }, { name: '', instructions: 'x' }, { name: 'x', instructions: LONG }] },
  SearchInput: { schema: sdk.SearchInput, takes: [[{ query: 'crane', limit: '5' }, { query: 'crane', limit: 5, history: false, budget: 3000 }], [{ by: 'Pat' }, { by: ['Pat'], query: '', limit: 10, history: false, budget: 3000 }]], refuses: [{}, { query: '' }, { query: 'crane', limit: 51 }, { query: 'crane', budget: 1 }] },
  SourceKind: { schema: sdk.SourceKind, takes: [['email', 'email']], refuses: ['fax'] },
  SourceMetadata: { schema: sdk.SourceMetadata, takes: [[{ b: 1, a: 'x', effectiveAt: '2026-01-01' }, { a: 'x', b: 1, effectiveAt: '2026-01-01T00:00:00.000Z' }]], refuses: [{ status: 'fiction' }, { 'not a key': 1 }, { constructor: 1 }, { a: { deep: 1 } }, { a: 'nul\0' }, Object.fromEntries(Array.from({ length: 33 }, (_, i) => [`k${i}`, i]))] },
  Switches: { schema: sdk.Switches, takes: [[{ facts: true }, { facts: true }]], refuses: [{ facts: 'on' }] },
  TermInput: { schema: sdk.TermInput, takes: [[{ of: 'topic', name: 'Safety', about: 'Safe work' }, { of: 'topic', name: 'safety', about: 'Safe work' }]], refuses: [{ of: 'topic', name: 'two words', about: 'x' }, { of: 'fact', name: 'x', about: 'x' }, { of: 'topic', name: 'x' }] },
} satisfies Record<string, Case>;

it('every schema that the package exports is here', () => {
  expect(Object.entries(sdk).filter(([, value]) => typeof value === 'object' && 'safeParse' in value).map(([name]) => name).sort()).toEqual(Object.keys(CASES).sort());
});
it.each(Object.entries(CASES))('%s takes what it should, and nothing else', (_, { schema, takes, refuses }: Case) => {
  for (const [given, becomes] of takes) expect(schema.parse(given)).toEqual(becomes);
  for (const wrong of refuses) expect({ wrong, ok: schema.safeParse(wrong).success }).toEqual({ wrong, ok: false });
});
it('a text longer than MAX_SOURCE_CHARS is refused, never cut', () => {
  // The rule itself, without holding a hundred million letters.
  expect(MAX_SOURCE_CHARS).toBe(100_000_000);
  expect(sdk.FeedInput.safeParse({ ...feed, text: 'x'.repeat(1000) }).data?.text).toHaveLength(1000);
  expect(inputJsonSchema(FeedInput)).toMatchObject({ properties: { text: { maxLength: MAX_SOURCE_CHARS } } });
});
