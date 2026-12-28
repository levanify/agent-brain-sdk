import { hash } from '../scorecard/suites.js';
import type { Run } from '../intelligence/pair.js';
import type { Study } from './store.js';
import type { Key } from './questions.js';
import { budgets, submission, type Answer } from './contract.js';

export type Trace = { tool: 'search' | 'open'; id?: string; ids?: string[]; ms: number; chars: number; digest: string };
export type Trial = { id: string; budget: number; answer: Answer; trace: Trace[] };
export const correct = (a: unknown, b: unknown) =>
  typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 0.00001 : a === b;

export function grade(k: Key, trial: Trial) {
  if (trial.id !== k.question.id || !budgets.some((b) => b === trial.budget) || trial.trace.length > trial.budget)
    throw new Error('Wrong question or budget');
  const a = submission.parse(trial.answer);
  const fields = Object.keys(k.expected);
  if (Object.keys(a.values).some((f) => !fields.includes(f))) throw new Error('Unknown answer field');
  const wrong = fields.filter((f) => !correct(a.values[f], k.expected[f]));
  const unsupportedNull = fields.some((f) => k.expected[f] === null && a.values[f] !== null && a.values[f] !== undefined);
  const opened = new Set(trial.trace.flatMap((t) => (t.tool !== 'open' ? [] : t.ids ?? (t.id ? [t.id] : []))));
  const n = k.required.length;
  if (!n || !fields.length || new Set(k.required).size !== n) throw new Error('Invalid key');
  const seen = k.required.filter((id) => opened.has(id)).length;
  const cited = k.required.filter((id) => opened.has(id) && a.cite.includes(id)).length;
  const invalid = a.cite.filter((id) => !opened.has(id));
  const exact = wrong.length === 0;
  const supported = exact && cited === n && a.cite.length === n;
  const coverage = seen / n;
  const values = {
    fields: (fields.length - wrong.length) / fields.length,
    coverage,
    complete: Number(seen === n),
    citationRecall: cited / n,
    citationPrecision: a.cite.length ? cited / a.cite.length : 0,
    exact: Number(exact),
    supported: Number(supported),
    answered: Number(Object.keys(a.values).length > 0),
  };
  const cost = {
    calls: trial.trace.length,
    opens: opened.size,
    chars: trial.trace.reduce((s, t) => s + t.chars, 0),
    ms: trial.trace.reduce((s, t) => s + t.ms, 0),
  };
  const failure = supported
    ? 'pass'
    : !Object.keys(a.values).length
      ? 'no-answer'
      : seen < n
        ? 'missing-evidence'
        : !exact
          ? 'interpretation'
          : 'citations';
  return { values, failure, wrong, invalid, unsupportedNull, cost };
}

export function score(study: Study, variant: string, trials: Trial[]) {
  if (trials.length !== study.keys.length * budgets.length) throw new Error('Incomplete panel');
  const panel = new Map(trials.map((t) => [t.id + '/' + t.budget, t]));
  if (trials.length !== panel.size) throw new Error('Duplicate submission');
  return budgets.map((budget) => {
    const details = study.keys.map((k) => {
      const t = panel.get(k.question.id + '/' + budget);
      if (!t) throw new Error('Missing trial');
      return { id: t.id, kind: k.family, group: k.group, size: k.required.length, ...grade(k, t) };
    });
    const run: Run = {
      version: 1,
      suite: 'aster',
      protocol: 'aster-v3-' + budget,
      split: study.split,
      variant,
      fingerprint: study.fingerprint,
      rows: details.map(({ id, group, kind, size, values }) => ({ id: hash(id), group, kind, size, values })),
    };
    const mean = (x: number[]) => +(x.reduce((s, v) => s + v, 0) / x.length).toFixed(2);
    const summary = (rs: typeof details) => ({
      n: rs.length,
      exact: rs.filter((r) => r.values.exact).length,
      complete: rs.filter((r) => r.values.complete).length,
      supported: rs.filter((r) => r.values.supported).length,
      answered: rs.filter((r) => r.values.answered).length,
      fieldsPct: mean(rs.map((r) => 100 * r.values.fields)),
      evidencePct: mean(rs.map((r) => 100 * r.values.coverage)),
      citationRecallPct: mean(rs.map((r) => 100 * r.values.citationRecall)),
      invalidCitations: rs.reduce((n, r) => n + r.invalid.length, 0),
      falseAssertionsOnUnknowns: rs.filter((r) => r.unsupportedNull).length,
      calls: mean(rs.map((r) => r.cost.calls)),
      ms: mean(rs.map((r) => r.cost.ms)),
      chars: mean(rs.map((r) => r.cost.chars)),
      p95ms: rs.map((r) => r.cost.ms).sort((a, b) => a - b)[Math.ceil(0.95 * rs.length) - 1],
    });
    return {
      budget,
      run,
      details,
      overall: summary(details),
      families: Object.fromEntries([...Map.groupBy(details, (r) => r.kind)].map(([f, rs]) => [f, summary(rs)])),
    };
  });
}
