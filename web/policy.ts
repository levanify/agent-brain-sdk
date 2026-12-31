/** The rules of what may come in, while somebody works on them: from what the server keeps to fields, and back. */
import type { Filter, PolicyInput, Policy as Kept } from '../src/types.js';
import type { Condition, Policy, Rule, RuleChange } from './model.js';

/** What a rule can look at: its field, how it reads in a sentence, what is typed, and an example. */
export interface Look { field: string; label: string; typed: 'list' | 'number' | readonly (readonly [value: string, text: string])[]; example: string }
const list = (field: string, label: string, example: string): Look => ({ field, label, typed: 'list', example });
export const LOOKS: readonly Look[] = [
  list('from', 'is from', 'pat@kestrel.com, kestrel.com, or a name'), list('to', 'is to or cc', 'legal@our-company.com'),
  list('subject', 'has in the subject', 'invoice, weekly digest'), list('words', 'has anywhere', 'salary, confidential'),
  list('file', 'is a file called', '*.ics, *signature*'), list('kind', 'is a', 'email, meeting, document, chat, note'),
  { field: 'external', label: 'was written by', typed: [['true', 'someone outside'], ['false', 'one of us']], example: '' },
  { field: 'olderThanDays', label: 'is older than, in days', typed: 'number', example: '365' }, { field: 'largerThanMb', label: 'is larger than, in MB', typed: 'number', example: '20' },
];
const lookOf = (field: string): Look | undefined => LOOKS.find((l) => l.field === field);
/** What stands in a new field: nothing, or the first of a choice. */
const fresh = (field: string): string => { const typed = lookOf(field)?.typed; return typeof typed === 'object' ? typed[0]?.[0] ?? '' : ''; };

const shown = (value: unknown): string => (Array.isArray(value) ? value.join(', ') : String(value));
const ruleOf = (id: () => number, f: Filter): Rule => ({
  id: id(), leaves: f.do === 'leave_out', fixed: f.fixed, name: f.name,
  conditions: LOOKS.flatMap(({ field }) => { const value = Object.entries(f).find(([key]) => key === field)?.[1]; return value === undefined ? [] : [{ id: id(), field, value: shown(value) }]; }),
});
export const policyOf = (id: () => number, { filters, screen, extract }: Kept): Policy => ({ rules: filters.map((f) => ruleOf(id, f)), screen, extract });

const valueOf = ({ field, value }: Condition): unknown => {
  const typed = lookOf(field)?.typed;
  return typed === 'list' ? value.split(/[,\n]/).map((x) => x.trim()).filter(Boolean) : typed === 'number' ? Number(value) : value === 'true';
};
/** As the server takes them, or what is wrong. Only the rules of the brain can be fixed. */
export function filtersOf(rules: readonly Rule[], fixable: boolean): PolicyInput['filters'] | string {
  if (rules.some((r) => new Set(r.conditions.map((c) => c.field)).size < r.conditions.length)) return 'A rule looks at each thing once. Put the words together, with commas between them: any of them will do.';
  return rules.map((r) => ({ do: r.leaves ? 'leave_out' : 'take', name: r.name, ...(fixable ? { fixed: r.fixed } : {}), ...Object.fromEntries(r.conditions.map((c) => [c.field, valueOf(c)])) }));
}

const moved = <T>(all: readonly T[], at: number, by: -1 | 1): readonly T[] => {
  const [one, other] = [all[at], all[at + by]];
  return one === undefined || other === undefined ? all : all.map((x, i) => (i === at ? other : i === at + by ? one : x));
};
/** `id`: a number that nothing here has yet. */
export function change(rules: readonly Rule[], id: number, what: RuleChange): readonly Rule[] {
  // It leaves out by default, and most rules look at who sent it.
  if (what.is === 'added') return [...rules, { id, leaves: true, fixed: false, name: '', conditions: [{ id: id + 1, field: 'from', value: '' }] }];
  const at = rules.findIndex((r) => r.id === what.rule);
  const on = (next: (rule: Rule) => Rule) => rules.map((r, i) => (i === at ? next(r) : r));
  const each = (next: (c: Condition) => readonly Condition[]) => on((r) => ({ ...r, conditions: r.conditions.flatMap(next) }));
  switch (what.is) {
    case 'deleted': return rules.filter((r) => r.id !== what.rule);
    case 'up': return moved(rules, at, -1);
    case 'down': return moved(rules, at, 1);
    case 'does': return on((r) => ({ ...r, leaves: what.leaves }));
    case 'fixed': return on((r) => ({ ...r, fixed: what.fixed }));
    case 'condition': return on((r) => ({ ...r, conditions: [...r.conditions, { id, field: 'words', value: '' }] }));
    case 'dropped': return each((c) => (c.id === what.condition ? [] : [c]));
    case 'field': return each((c) => [c.id === what.condition ? { ...c, field: what.to, value: fresh(what.to) } : c]);
    case 'value': return each((c) => [c.id === what.condition ? { ...c, value: what.to } : c]);
  }
}
