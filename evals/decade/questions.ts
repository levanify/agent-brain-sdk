/** Operator-only scoring key. No values or evidence paths are available in the prompt. */
import { hash } from '../scorecard/suites.js';
import { fileKey, mandates, random, type Batch, type Cohort } from './archive.js';
import type { Answer, Period, Question } from './contract.js';

export type Key = { question: Question; family: string; group: string; expected: Answer['values']; required: string[] };
type Deal = Cohort['deals'][number] & { c: Cohort; ref: string };
const sum = (a: Deal[], f: (r: Deal) => number) => a.reduce((n, r) => n + f(r), 0);
const short = (r: Deal) => Math.max(0, r.plan - r.cash!);
const loss = (r: Deal) => Math.max(0, r.capital - r.cash!);
const prior = (r: Deal) => !!r.warning && r.warning < r.c.voted;
const waived = (r: Deal) => r.waiver !== 'None';
const ratio = (n: number, d: number) => (d ? Math.round((n * 100) / d) / 100 : null);
const pct = (n: number, d: number) => ratio(n * 100, d);
const rows = (cohorts: Cohort[]): Deal[] =>
  cohorts.flatMap((c) => c.deals.map((r) => ({ ...r, c, ref: c.tag + '/' + r.project })));
const settled = (ds: Deal[]) => ds.filter((d) => d.state === 'settled');
const funded = (ds: Deal[]) => ds.filter((d) => d.state !== 'declined');
const top = (ds: Deal[], f = short) => ds.toSorted((a, b) => f(b) - f(a) || a.ref.localeCompare(b.ref))[0]!;
function leaders(ds: Deal[], group: (d: Deal) => string, metric: (ds: Deal[]) => number) {
  return [...Map.groupBy(ds, group)]
    .map(([name, page]) => ({ name, score: metric(page), n: page.length }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}
const controls = (ds: Deal[]) =>
  leaders(
    ds.filter(waived),
    (r) => r.waiver,
    (a) => sum(a, short),
  );
const period = (mandate: string, first: number, last = first) => ({ mandate, first, last });
const cash: Batch[] = ['Vote', 'Custody', 'Exception'];
const risk: Batch[] = [...cash, 'Risk'];
const research: Batch[] = [...cash, 'Forecast'];

export function questions(cohorts: Cohort[], seed: string) {
  const keys: Key[] = [];
  for (const [i, book] of mandates.entries()) {
    const { mix } = random(seed + '/brief/' + book);
    const years = mix(cohorts.filter((c) => c.mandate === book));
    const at = (n: number) => period(book, years[n]!.year);
    const other = mandates[(i + 1) % mandates.length]!;
    const decade = period(book, 2015, 2024);
    const pair = [decade, period(other, 2015, 2024)];
    const span = (offset: number, count: number) => {
      const start = 2015 + ((i + offset) % (11 - count));
      return period(book, start, start + count - 1);
    };
    const add = (
      family: string,
      range: Period | Period[],
      prompt: string,
      need: Batch[],
      compute: (all: Deal[], settled: Deal[]) => Answer['values'],
      project?: string,
    ) => {
      const scope = Array.isArray(range) ? range : [range];
      const books = cohorts.filter((c) =>
        scope.some((p) => c.mandate === p.mandate && c.year >= p.first && c.year <= p.last),
      );
      const ds = rows(books);
      const expected = compute(ds, settled(ds));
      const required = books.flatMap((c) => need.map((b) => fileKey(c, b)));
      const ask =
        scope.map((p) => p.mandate + ' FY' + p.first + (p.last === p.first ? '' : '–' + p.last)).join(' and ') +
        (project ? ', project ' + project : '') +
        '. ' +
        prompt;
      const question = {
        id: hash([ask, seed]).slice(0, 12),
        scope,
        ask,
        fields: Object.keys(expected),
        ...(project ? { project } : {}),
      };
      keys.push({ family, group: book, question, expected, required });
    };
    const pick = (n: number, state: string) => rows([years[n]!]).find((d) => d.state === state)!;
    const one = pick(0, 'settled');
    add(
      'dossier',
      at(0),
      'Who signed off as lead, what was funded and which condition was waived? Recover the approved cash target, ignoring older pre-reads.',
      ['Vote'],
      () => ({ lead: one.lead, invested: one.capital, waivedControl: one.waiver, target: one.plan }),
      one.project,
    );
    const two = pick(1, 'settled');
    add(
      'dossier',
      at(1),
      'Could the investment committee have acted on the logged notice? Give the delivery and vote dates, prior flag and the waived safeguard.',
      ['Vote', 'Risk'],
      () => ({ delivered: two.warning, voteDate: two.c.voted, prior: prior(two), waivedControl: two.waiver }),
      two.project,
    );
    const three = rows([years[2]!]).find((r) => r.state === 'settled' && r.corrected)!;
    add(
      'dossier',
      at(2),
      'Reconcile the depositary entry to the controller amendment. Identify the obligor, change to reported cash and final capital loss.',
      cash,
      () => ({
        obligor: three.legal,
        finalCash: three.cash,
        adjustment: three.cash! - three.preliminary,
        capitalLoss: loss(three),
      }),
      three.project,
    );
    const four = rows(years).find((d) => d.state === (i % 2 ? 'open' : 'disputed'))!;
    add(
      'dossier',
      period(book, four.c.year),
      'Can we recognize the apparent receipt as a final return? Report its status, final proceeds, realized shortfall and capital at issue.',
      cash,
      () => ({ disposition: four.state, finalCash: null, realizedMiss: null, invested: four.capital }),
      four.project,
    );
    const five = pick(4, 'declined');
    add(
      'dossier',
      at(4),
      'The pre-read treats this as an investment. Check the binding decision and state the amount deployed and whether a return multiple can be measured.',
      ['Vote'],
      () => ({ disposition: 'declined', deployed: 0, multiple: null }),
      five.project,
    );
    for (const k of [3, 5, 7]) {
      const c = years[k]!,
        s = c.shift;
      add(
        'handoff',
        at(k),
        'Who completed the operations review? Trace that employee across any handle change. Identify the first later actual start on this channel, its date and elapsed calendar days. Exclude requests, plans and work by the next account holder.',
        ['Closure', 'Directory', 'Dispatch'],
        () => ({ staff: s.person, nextTask: s.task, startDate: s.start, days: s.gap }),
        c.deals.find((r) => r.state !== 'declined')!.project,
      );
    }
    add(
      'vintage',
      at(0),
      'Bridge approvals to realized performance. Count all reviewed, funded and settled positions, identify how many remain open or disputed and sum settled proceeds.',
      cash,
      (a, s) => ({
        reviewed: a.length,
        funded: funded(a).length,
        settled: s.length,
        open: a.filter((d) => d.state === 'open').length,
        disputed: a.filter((d) => d.state === 'disputed').length,
        proceeds: sum(s, (d) => d.cash!),
      }),
    );
    add(
      'vintage',
      at(2),
      'Measure the cost of ignoring controller revisions. On the final settled population only, give the preliminary and final proceeds, signed change and number of corrected positions.',
      cash,
      (_, s) => ({
        originalSum: sum(s, (r) => r.preliminary),
        correctedSum: sum(s, (r) => r.cash!),
        delta: sum(s, (r) => r.cash! - r.preliminary),
        revisions: s.filter((d) => d.corrected).length,
      }),
    );
    add(
      'vintage',
      at(4),
      'Find the largest realized positive plan miss. Name the qualified project, its partner, the shortfall and how much of that was an actual loss below cost.',
      cash,
      (_, s) => ({ worstProject: top(s).ref, lead: top(s).lead, miss: short(top(s)), capitalLoss: loss(top(s)) }),
    );
    add(
      'vintage',
      at(6),
      'Did the downside forecast beat the central case? Give total absolute errors for each model, the better model and number of comparable outcomes.',
      research,
      (_, s) => {
        const centralError = sum(s, (r) => Math.abs(r.base - r.cash!)),
          downsideError = sum(s, (r) => Math.abs(r.stress - r.cash!));
        return {
          centralError,
          downsideError,
          winner: centralError <= downsideError ? 'central' : 'downside',
          comparable: s.length,
        };
      },
    );
    add(
      'vintage',
      at(8),
      'How many committee notices on funded investments arrived before, on, or after voting? Account for missing notices and give the prior-warning rate over funded deals.',
      ['Vote', 'Risk'],
      (a) => {
        const f = funded(a);
        return {
          before: f.filter(prior).length,
          sameDay: f.filter((d) => d.warning === d.c.voted).length,
          after: f.filter((d) => d.warning && d.warning > d.c.voted).length,
          silent: f.filter((d) => !d.warning).length,
          earlyRate: pct(f.filter(prior).length, f.length),
        };
      },
    );
    add(
      'vintage',
      at(9),
      'Explain why gross target misses differ from net plan variance. Sum positive misses, outperformance, net actual minus target, and aggregate capital loss.',
      cash,
      (_, s) => ({
        grossMiss: sum(s, short),
        upside: sum(s, (d) => Math.max(0, d.cash! - d.plan)),
        netVariance: sum(s, (d) => d.cash! - d.plan),
        loss: sum(s, loss),
      }),
    );
    add(
      'cycle',
      span(0, 2),
      'Rank the named waivers by aggregate shortfall. Give the leading control, shortfall, number of settled exposures and runner-up control.',
      cash,
      (_, s) => {
        const [a, b] = controls(s);
        return { control: a!.name, burden: a!.score, exposures: a!.n, runnerUp: b?.name ?? null };
      },
    );
    add(
      'cycle',
      span(2, 3),
      'Challenge the argument that every waiver failed. How many waived positions met or beat plan? Give the strongest counterexample, its excess and control. Return null if absent.',
      cash,
      (_, s) => {
        const good = s.filter((d) => waived(d) && d.cash! >= d.plan);
        const example = top(good, (r) => r.cash! - r.plan);
        return {
          successCount: good.length,
          counterexample: example?.ref ?? null,
          excess: example ? example.cash! - example.plan : null,
          control: example?.waiver ?? null,
        };
      },
    );
    add(
      'cycle',
      span(4, 3),
      'Which capital would be incorrectly included if unsettled positions were marked as cash? Count unresolved investments and separate disputed and open exposure at original cost.',
      cash,
      (a) => ({
        unresolved: a.filter((d) => ['open', 'disputed'].includes(d.state)).length,
        disputedCapital: sum(
          a.filter((d) => d.state === 'disputed'),
          (d) => d.capital,
        ),
        openCapital: sum(
          a.filter((d) => d.state === 'open'),
          (d) => d.capital,
        ),
      }),
    );
    add(
      'cycle',
      span(1, 4),
      'Compare miss rates on settled deals with and without a prior notice. Include both denominators and the warned minus other gap, computed before rounding.',
      risk,
      (_, s) => {
        const w = s.filter(prior),
          u = s.filter((d) => !prior(d));
        return {
          warned: w.length,
          other: u.length,
          warnedMissRate: pct(w.filter(short).length, w.length),
          otherMissRate: pct(u.filter(short).length, u.length),
          rateGap:
            w.length && u.length
              ? pct(w.filter(short).length * u.length - u.filter(short).length * w.length, w.length * u.length)
              : null,
        };
      },
    );
    add(
      'cycle',
      span(3, 5),
      'If underwriting had used the lower of central and downside, what total absolute error would result? Compare with the approved plan and count strict improvements.',
      research,
      (_, s) => {
        const err = (d: Deal) => Math.abs(Math.min(d.base, d.stress) - d.cash!);
        return {
          floorError: sum(s, err),
          planError: sum(s, (d) => Math.abs(d.plan - d.cash!)),
          improved: s.filter((d) => err(d) < Math.abs(d.plan - d.cash!)).length,
        };
      },
    );
    add(
      'decade',
      decade,
      'How did underwriting change after 2019? Compare funded waiver rates in each five-year block and the change in percentage points.',
      ['Vote'],
      (a) => {
        const old = funded(a).filter((d) => d.c.year < 2020),
          recent = funded(a).filter((d) => d.c.year >= 2020);
        const earlyWaivers = pct(old.filter(waived).length, old.length)!,
          lateWaivers = pct(recent.filter(waived).length, recent.length)!;
        return { earlyWaivers, lateWaivers, change: lateWaivers - earlyWaivers };
      },
    );
    add(
      'decade',
      decade,
      'Which lead partner most consistently overestimated receipts? Rank by fraction of settled deals missing plan. Supply the leader, misses, denominator and positive shortfall.',
      cash,
      (_, s) => {
        const lead = leaders(
          s,
          (d) => d.lead,
          (a) => a.filter(short).length / a.length,
        )[0]!.name;
        const part = s.filter((d) => d.lead === lead);
        return { partner: lead, misses: part.filter(short).length, total: part.length, overestimate: sum(part, short) };
      },
    );
    add(
      'decade',
      decade,
      'Which safeguard would you review first? Rank named waivers by total shortfall and test whether the leader changes after removing the single worst waived investment. Include a memo on a competing explanation and a practical safeguard.',
      cash,
      (_, s) => {
        const first = controls(s)[0]!,
          worst = top(s.filter(waived)),
          next = controls(s.filter((d) => d !== worst))[0]!;
        return {
          priority: first.name,
          exposureMiss: first.score,
          remove: worst.ref,
          revisedPriority: next.name,
          revisedMiss: next.score,
        };
      },
    );
    add(
      'decade',
      decade,
      'Which costly exceptions were visible at decision time? Among settled waived deals with prior warnings, find the control with highest shortfall, its total and the largest individual miss for that control. Compare with all waived misses. Recommend a test and state a limitation in a memo.',
      risk,
      (_, s) => {
        const pool = s.filter(waived),
          visible = pool.filter(prior),
          leader = controls(visible)[0];
        return {
          signalControl: leader?.name ?? null,
          visibleMiss: leader?.score ?? null,
          largest: leader ? top(visible.filter((d) => d.waiver === leader.name)).ref : null,
          allWaivedMiss: sum(pool, short),
        };
      },
    );
    add(
      'decade',
      decade,
      'Compare forecast calibration before and after 2020, with 2020 in the later period. Give mean signed central forecast bias (forecast minus final) for each period, and cumulative absolute error by model.',
      research,
      (_, s) => {
        const bias = (a: Deal[]) =>
          ratio(
            sum(a, (r) => r.base - r.cash!),
            a.length,
          );
        return {
          earlyBias: bias(s.filter((d) => d.c.year < 2020)),
          lateBias: bias(s.filter((d) => d.c.year >= 2020)),
          totalCentral: sum(s, (r) => Math.abs(r.base - r.cash!)),
          totalDownside: sum(s, (r) => Math.abs(r.stress - r.cash!)),
        };
      },
    );
    add(
      'decade',
      decade,
      'Rebuild the portfolio multiple using total receipts divided by original settled capital. Give settled cost, cash, multiple, total capital loss, and capital excluded for unresolved investments.',
      cash,
      (a, s) => {
        const cost = sum(s, (d) => d.capital),
          receipts = sum(s, (d) => d.cash!);
        return {
          cost,
          receipts,
          multiple: ratio(receipts, cost),
          loss: sum(s, loss),
          excluded: sum(funded(a), (d) => d.capital) - cost,
        };
      },
    );
    add(
      'decade',
      decade,
      'Test whether a strict veto on warned waivers would also have rejected good deals. Give excluded settled positions, sum of losses below cost, count meeting plan and their combined upside. Explain why this is not a forecast of avoided losses.',
      risk,
      (_, s) => {
        const f = s.filter((d) => prior(d) && waived(d));
        return {
          vetoed: f.length,
          historicalLoss: sum(f, loss),
          met: f.filter((d) => !short(d)).length,
          foregoneUpside: sum(f, (d) => Math.max(0, d.cash! - d.plan)),
        };
      },
    );
    add(
      'decade',
      decade,
      'Across settled deals with prior warnings, did research or the committee have smaller absolute errors? Sum the central, downside and approved errors and count cases where both research estimates beat the approved target.',
      [...risk, 'Forecast'],
      (_, s) => {
        const p = s.filter(prior);
        return {
          priorCentral: sum(p, (d) => Math.abs(d.base - d.cash!)),
          priorDownside: sum(p, (d) => Math.abs(d.stress - d.cash!)),
          priorApproved: sum(p, (d) => Math.abs(d.plan - d.cash!)),
          bothBetter: p.filter(
            (d) => Math.max(Math.abs(d.base - d.cash!), Math.abs(d.stress - d.cash!)) < Math.abs(d.plan - d.cash!),
          ).length,
        };
      },
    );
    add(
      'cross',
      mandates.map((m) => period(m, 2016 + 2 * i)),
      'Across all five mandates which book bore the largest aggregate loss below cost? Give its loss, firmwide total, and largest single contributor across the firm.',
      cash,
      (_, s) => {
        const winner = leaders(
          s,
          (r) => r.c.mandate,
          (a) => sum(a, loss),
        )[0]!;
        return { book: winner.name, bookLoss: winner.score, firmLoss: sum(s, loss), tail: top(s, loss).ref };
      },
    );
    add(
      'cross',
      pair,
      'Which mandate had more shortfall on prior-warned waivers? Give each amount in scope order and the winning mandate. Provide a counterexample by naming the highest-upside waived position meeting plan in either book.',
      risk,
      (_, s) => {
        const value = (m: string) =>
          sum(
            s.filter((d) => d.c.mandate === m && waived(d) && prior(d)),
            short,
          );
        const a = value(book),
          b = value(other);
        return {
          firstBurden: a,
          secondBurden: b,
          higher: a === b ? [book, other].sort()[0]! : a > b ? book : other,
          exception:
            top(
              s.filter((d) => waived(d) && d.cash! >= d.plan),
              (d) => d.cash! - d.plan,
            )?.ref ?? null,
        };
      },
    );
    add(
      'cross',
      pair,
      'Across the two mandates name the lead with the largest aggregate net overforecast by the committee (approved minus cash). Give their signed bias in dollars, deal count and combined absolute error using independent central forecasts. Report in USD millions.',
      research,
      (_, s) => {
        const leader = leaders(
          s,
          (d) => d.lead,
          (part) => sum(part, (d) => d.plan - d.cash!),
        )[0]!;
        return {
          mostOptimistic: leader.name,
          netBias: leader.score,
          observations: leader.n,
          researchError: sum(
            s.filter((d) => d.lead === leader.name),
            (d) => Math.abs(d.base - d.cash!),
          ),
        };
      },
    );
  }
  if (keys.length !== 150 || new Set(keys.map((k) => k.question.id)).size !== keys.length)
    throw new Error('Expected 150 distinct questions');
  return random(seed + '/order').mix(keys);
}
