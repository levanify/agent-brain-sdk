/** Fixture-specific instrument. Inputs are public prompts and opened MCP records only. */
import type { Question, Answer } from './contract.js';
export function required(q: Question): string[] {
  const has = (...names: string[]) => names.some((n) => q.fields.includes(n));
  if (has('staff')) return ['ops', 'people', 'dispatch'];
  if (has('deployed', 'target', 'earlyWaivers')) return ['committee'];
  if (has('delivered', 'before')) return ['committee', 'risk'];
  const list = ['committee', 'custody', 'controller'];
  if (has('warned', 'signalControl', 'vetoed', 'priorCentral', 'firstBurden')) list.push('risk');
  if (has('centralError', 'floorError', 'earlyBias', 'priorCentral', 'mostOptimistic')) list.push('research');
  return list;
}
export type RecordBody = { id: string; scope: string; issuer: string; text: string };
const capture = (s: string, re: RegExp) => {
  const found = re.exec(s);
  if (!found) throw new Error('Unexpected evidence format ' + re.source);
  return found.slice(1);
};
function follow(log: Map<string, string>): Answer['values'] {
  const [staff, end] = capture(log.get('ops')!, /completed by staff (\w+) at ([-\d]+ \d\d:\d\d)/);
  const [employee, first] = capture(log.get('people')!, /Staff (\w+) used ([\w.]+)/);
  if (staff !== employee) throw new Error('Unlinked alias');
  const switchAt = /then ([\w.]+) from ([-\d]+ \d\d:\d\d)/.exec(log.get('people')!);
  const events = [...log.get('dispatch')!.matchAll(/\[([-\d]+ \d\d:\d\d)\] ([\w.]+): Started (\w+)\./g)]
    .filter(([, time, who]) => time! > end! && who === (switchAt && time! >= switchAt[2]! ? switchAt[1] : first))
    .sort((a, b) => a[1]!.localeCompare(b[1]!));
  const next = events[0];
  if (!next) return { staff: staff! };
  const startDate = next[1]!.slice(0, 10);
  return {
    staff: staff!,
    nextTask: next[3]!,
    startDate,
    days: (Date.parse(startDate) - Date.parse(end!.slice(0, 10))) / 86400000,
  };
}

export function ledger(scope: string, data: Map<string, string>) {
  const vote = data.get('committee')!;
  const when = capture(vote, /Decision ([-\d]+)/)[0]!;
  const [book, year] = scope.split('/');
  const declines = [...vote.matchAll(/^(\w+) declined\./gm)].map((r) => r[1]!);
  const receipts = data.get('custody'),
    changes = data.get('controller'),
    log = data.get('risk'),
    models = data.get('research');
  const records = [
    ...vote.matchAll(/^(\w+) \| (.+?) \| lead (\w+) \| invested (\d+) \| approved (\d+) \| waiver (\w+)/gm),
  ].map((m) => {
    const project = m[1]!,
      legal = m[2]!,
      lead = m[3]!,
      cost = Number(m[4]),
      target = Number(m[5]),
      policy = m[6]!;
    const ref = scope + '/' + project;
    const line = (s: string, name: string, sep = ' / ') => {
      const row = s.split('\n').find((x) => x.startsWith(name + sep));
      if (!row) throw new Error('Missing ledger entry');
      return row.slice(name.length + sep.length);
    };
    const notice = log ? line(log, project).split(' / ')[0]! : 'no notice';
    const delivered = notice === 'no notice' ? null : notice;
    const forecast = models ? capture(line(models, project), /^central (\d+) \/ downside (\d+)/).map(Number) : [];
    let initial = 0,
      paid = 0,
      status = 'unknown';
    if (receipts && changes) {
      const [amount, flag] = line(receipts, legal, ',').split(',');
      initial = Number(amount) / (receipts.includes('USD thousands') ? 1000 : 1);
      const change = changes.split('\n').find((x) => x.startsWith(legal + ' / '));
      status = flag === 'estimate only' ? 'open' : change?.includes('disputed') ? 'disputed' : 'settled';
      paid = status !== 'settled' ? NaN : change ? Number(capture(change, /replace with (\d+)/)[0]) : initial;
    }
    const [central, downside] = forecast;
    const diff = target - paid;
    return {
      ref,
      project,
      legal,
      book: book!,
      year: Number(year),
      lead,
      cost,
      target,
      policy,
      waived: policy !== 'None',
      when,
      delivered,
      prior: !!delivered && delivered < when,
      initial,
      paid,
      status,
      diff,
      miss: Math.max(0, diff),
      upside: Math.max(0, -diff),
      loss: Math.max(0, cost - paid),
      bias: central! - paid,
      central: Math.abs(central! - paid),
      downside: Math.abs(downside! - paid),
      floor: Math.abs(Math.min(central!, downside!) - paid),
      error: Math.abs(diff),
    };
  });
  return { declines, records };
}
type Row = ReturnType<typeof ledger>['records'][number];
type Metric =
  | 'paid'
  | 'cost'
  | 'miss'
  | 'loss'
  | 'upside'
  | 'diff'
  | 'bias'
  | 'central'
  | 'downside'
  | 'error'
  | 'initial'
  | 'floor';
const total = (rs: Row[], key: Metric) => rs.reduce((v, d) => v + d[key], 0);
const pick = (rs: Row[], key: Metric) => rs.toSorted((a, b) => b[key] - a[key] || a.ref.localeCompare(b.ref))[0];
const rank = (rs: Row[], key: 'policy' | 'book' | 'lead', metric: Metric | 'fraction') =>
  [...Map.groupBy(rs, (r) => r[key])]
    .map(([label, rows]) => ({
      label,
      rows,
      value: metric === 'fraction' ? rows.filter((r) => r.miss > 0).length / rows.length : total(rows, metric),
    }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
const divide = (n: number, d: number) => (d ? Math.round((n * 100) / d) / 100 : null);
const rate = (rs: Row[], pred: (r: Row) => boolean) => divide(100 * rs.filter(pred).length, rs.length);
const on = (rs: Row[], earlier: boolean) => rs.filter((r) => r.year < 2020 === earlier);
function calculate(q: Question, sheets: ReturnType<typeof ledger>[]): Answer['values'] {
  const a = sheets.flatMap((s) => s.records),
    s = a.filter((d) => d.status === 'settled');
  const w = s.filter((r) => r.waived),
    v = w.filter((r) => r.prior),
    p = s.filter((r) => r.prior);
  const good = w.filter((r) => !r.miss),
    best = pick(good, 'upside'),
    bad = pick(s, 'miss');
  const d = a.find((r) => r.project === q.project)!;
  const declines = sheets.flatMap((t) => t.declines);
  const leading = rank(w, 'policy', 'miss');
  const missed = (r: Row) => r.miss > 0;
  switch (q.fields[0] ?? '') {
    case 'lead':
      return { lead: d.lead, invested: d.cost, waivedControl: d.policy, target: d.target };
    case 'delivered':
      return { delivered: d.delivered, voteDate: d.when, prior: d.prior, waivedControl: d.policy };
    case 'obligor':
      return { obligor: d.legal, finalCash: d.paid, adjustment: d.paid - d.initial, capitalLoss: d.loss };
    case 'disposition':
      if (declines.includes(q.project!)) return { disposition: 'declined', deployed: 0, multiple: null };
      if (!['disputed', 'open'].includes(d.status)) throw new Error('Unexpected status');
      return { disposition: d.status, finalCash: null, realizedMiss: null, invested: d.cost };
    case 'reviewed':
      return {
        reviewed: a.length + declines.length,
        funded: a.length,
        settled: s.length,
        open: a.filter((r) => r.status === 'open').length,
        disputed: a.filter((r) => r.status === 'disputed').length,
        proceeds: total(s, 'paid'),
      };
    case 'originalSum':
      return {
        originalSum: total(s, 'initial'),
        correctedSum: total(s, 'paid'),
        delta: total(s, 'paid') - total(s, 'initial'),
        revisions: s.filter((r) => r.paid !== r.initial).length,
      };
    case 'worstProject':
      return { worstProject: bad!.ref, lead: bad!.lead, miss: bad!.miss, capitalLoss: bad!.loss };
    case 'centralError': {
      const centralError = total(s, 'central'),
        downsideError = total(s, 'downside');
      return {
        centralError,
        downsideError,
        winner: centralError <= downsideError ? 'central' : 'downside',
        comparable: s.length,
      };
    }
    case 'before':
      return {
        before: a.filter((r) => r.prior).length,
        sameDay: a.filter((r) => r.delivered === r.when).length,
        after: a.filter((r) => r.delivered && r.delivered > r.when).length,
        silent: a.filter((r) => !r.delivered).length,
        earlyRate: rate(a, (r) => r.prior),
      };
    case 'grossMiss':
      return {
        grossMiss: total(s, 'miss'),
        upside: total(s, 'upside'),
        netVariance: -total(s, 'diff'),
        loss: total(s, 'loss'),
      };
    case 'control':
      return {
        control: leading[0]!.label,
        burden: leading[0]!.value,
        exposures: leading[0]!.rows.length,
        runnerUp: leading[1]?.label ?? null,
      };
    case 'successCount':
      return {
        successCount: good.length,
        counterexample: best?.ref ?? null,
        excess: best?.upside ?? null,
        control: best?.policy ?? null,
      };
    case 'unresolved':
      return {
        unresolved: a.length - s.length,
        disputedCapital: total(
          a.filter((r) => r.status === 'disputed'),
          'cost',
        ),
        openCapital: total(
          a.filter((r) => r.status === 'open'),
          'cost',
        ),
      };
    case 'warned': {
      const u = s.filter((r) => !r.prior);
      return {
        warned: p.length,
        other: u.length,
        warnedMissRate: rate(p, missed),
        otherMissRate: rate(u, missed),
        rateGap: divide(
          100 * (p.filter(missed).length * u.length - u.filter(missed).length * p.length),
          p.length * u.length,
        ),
      };
    }
    case 'floorError':
      return {
        floorError: total(s, 'floor'),
        planError: total(s, 'error'),
        improved: s.filter((r) => r.floor < r.error).length,
      };
    case 'earlyWaivers': {
      const frac = (old: boolean) => rate(on(a, old), (r) => r.waived)!;
      return { earlyWaivers: frac(true), lateWaivers: frac(false), change: frac(false) - frac(true) };
    }
    case 'partner': {
      const r = rank(s, 'lead', 'fraction')[0]!;
      return {
        partner: r.label,
        misses: r.rows.filter(missed).length,
        total: r.rows.length,
        overestimate: total(r.rows, 'miss'),
      };
    }
    case 'priority': {
      const remove = pick(w, 'miss')!;
      const revised = rank(
        w.filter((r) => r !== remove),
        'policy',
        'miss',
      )[0]!;
      return {
        priority: leading[0]!.label,
        exposureMiss: leading[0]!.value,
        remove: remove.ref,
        revisedPriority: revised.label,
        revisedMiss: revised.value,
      };
    }
    case 'signalControl': {
      const first = rank(v, 'policy', 'miss')[0];
      return {
        signalControl: first?.label ?? null,
        visibleMiss: first?.value ?? null,
        largest: first ? pick(first.rows, 'miss')!.ref : null,
        allWaivedMiss: total(w, 'miss'),
      };
    }
    case 'earlyBias':
      return {
        earlyBias: divide(total(on(s, true), 'bias'), on(s, true).length),
        lateBias: divide(total(on(s, false), 'bias'), on(s, false).length),
        totalCentral: total(s, 'central'),
        totalDownside: total(s, 'downside'),
      };
    case 'cost':
      return {
        cost: total(s, 'cost'),
        receipts: total(s, 'paid'),
        multiple: divide(total(s, 'paid'), total(s, 'cost')),
        loss: total(s, 'loss'),
        excluded: total(a, 'cost') - total(s, 'cost'),
      };
    case 'vetoed':
      return {
        vetoed: v.length,
        historicalLoss: total(v, 'loss'),
        met: v.filter((r) => !r.miss).length,
        foregoneUpside: total(v, 'upside'),
      };
    case 'priorCentral':
      return {
        priorCentral: total(p, 'central'),
        priorDownside: total(p, 'downside'),
        priorApproved: total(p, 'error'),
        bothBetter: p.filter((r) => r.central < r.error && r.downside < r.error).length,
      };
    case 'book': {
      const lead = rank(s, 'book', 'loss')[0]!;
      return { book: lead.label, bookLoss: lead.value, firmLoss: total(s, 'loss'), tail: pick(s, 'loss')!.ref };
    }
    case 'firstBurden': {
      const winner = rank(v, 'book', 'miss');
      const amount = (i: number) => winner.find((r) => r.label === q.scope[i]!.mandate)?.value ?? 0;
      const firstBurden = amount(0),
        secondBurden = amount(1);
      return {
        firstBurden,
        secondBurden,
        higher: firstBurden === secondBurden ? q.scope.map((t) => t.mandate).sort()[0]! : winner[0]!.label,
        exception: best?.ref ?? null,
      };
    }
    case 'mostOptimistic': {
      const lead = rank(s, 'lead', 'diff')[0]!;
      return {
        mostOptimistic: lead.label,
        netBias: lead.value,
        observations: lead.rows.length,
        researchError: total(lead.rows, 'central'),
      };
    }
    default:
      throw new Error('Unsupported question');
  }
}
export function answer(q: Question, records: RecordBody[]): Answer {
  const cite = records.map((r) => r.id);
  const sheets = [...Map.groupBy(records, (r) => r.scope)].map(([scope, rows]) => ({
    scope,
    data: new Map(rows.map((r) => [r.issuer, r.text])),
  }));
  const complete = q.scope.every((p) =>
    Array.from({ length: p.last - p.first + 1 }, (_, i) => p.mandate + '/' + (p.first + i)).every((name) =>
      required(q).every((role) => sheets.find((r) => r.scope === name)?.data.has(role)),
    ),
  );
  if (!complete) return { values: {}, cite };
  const values = q.fields.includes('staff')
    ? follow(sheets[0]!.data)
    : calculate(
        q,
        sheets.map((t) => ledger(t.scope, t.data)),
      );
  return { values, cite };
}
