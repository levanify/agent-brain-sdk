/** All names and transactions are invented. Each row has three independent records and one primary exposure. */
import { digest, type Book, type Point } from './case.js';

const risks = [
  { name: 'customer concentration', warning: 'One buyer accounts for 48% of receipts. The renewal is unsigned.',
    control: 'contract renewal before close', failure: 'The largest customer left at renewal.', win: 'The customer stayed voluntarily.' },
  { name: 'systems integration', warning: 'The ledger migration has no tested rollback. The seller estimates two weeks.',
    control: 'a successful migration rehearsal', failure: 'The cutover failed and shipments stopped.', win: 'The migration finished on time.' },
  { name: 'currency mismatch', warning: 'Dollar inputs are unhedged against local sales. The quotes expire at signing.',
    control: 'a currency hedge at close', failure: 'The local currency fell against dollar input costs.', win: 'A favourable exchange rate helped.' },
];

export function portfolio(split: 'dev' | 'test'): Book {
  const dev = split === 'dev';
  const names = (dev ? 'Alder Beacon Cirrus Drift Ember Finch Grove Haven Iris Juniper Kite Larch'
    : 'Mesa North Oriel Pearl Quill Reed Sage Tarn Umber Vale Willow Zinnia').split(' ');
  const firms = (dev ? 'Holt Aero|Silva Goods|Kora Bell|Cover Mill|Falk Road|Barton Dye|Red Bank Tools|Dune Kits|Clasp Parts|Teal Forge|Green Tile|Orca Oils'
    : 'Tia Yarn|Kite Tin|Moor Ltd|Bright Press|Helm Ink|Brisk Ware|Robin Foods|Stable Cart|Mill Nuts|Taro Ltd|Acorn Bays|Slate Alloy').split('|');
  const proceeds = dev ? [6,9,21,15,12,11,5,19,12,18,13,20] : [13,13,17,16,9,5,7,20,10,18,13,20];
  const forecast = [20,17,16,14,18,16,19,17,15,17,14,16];
  const sources: Book['sources'] = [];
  const tasks: Book['tasks'] = [];
  const add = (at: string, kind: Book['sources'][number]['kind'], title: string, text: string) => {
    const id = 'D' + String(sources.length + 1).padStart(3, '0');
    sources.push({ id, at, kind, title, text });
    return id;
  };
  const ledger = add('2025-12-31','document','Fund register, signed by finance',
    'Closed and fully realised, USD millions. Each equity cheque was 10, no follow-ons. Project to trading name: ' +
    names.map((name,i) => name + ' = ' + firms[i]).join(', ') +
    '. Still held: Harbor Loom. Declined: Ivory Desk and Brass Cup. New bid: Delta Loom. This is the entire pipeline.');
  const rules = add('2019-01-01','document','Investment charter',
    'For any material exposure raised by diligence, obtain the requested protection or record an explicit investment committee exception. ' +
    'For review, measure downside as positive shortfall from approved gross proceeds, floored at zero per exit. Capital loss uses the original cheque instead. Do not count a mark as cash.');
  const deals = names.map((name, i) => {
    const risk = risks[Math.floor(i / 4)]!;
    const waived = [0,1,2,4,5,8,9].includes(i);
    const plan = forecast[i]!, cash = proceeds[i]!;
    const year = 2019 + (i * 7 % 4);
    const warning = add(year + '-02-08','email',name + ' diligence', 'Project ' + name + '. ' + risk.warning + ' We request ' + risk.control + '.');
    const vote = add(year + '-03-10','meeting',name + ' signed vote', 'Project ' + name + ' approved. ' +
      (waived ? 'Committee waived ' : 'Closing file confirms ') + risk.control + '. Base gross proceeds USD ' + plan + 'm.');
    const event = i === 6 ? 'The system ran fine. An uninsured flood destroyed inventory.' :
      !waived ? 'The protection held. Changes in distribution costs explain the variance.' : cash < plan ? risk.failure : risk.win;
    const exit = add((year + 3) + '-09-12','document',firms[i] + ' settlement',
      firms[i] + ' returned USD ' + cash + 'm gross cash at final exit. ' + event);
    return { name, warning, vote, exit, plan, cash, waived, risk, gap: Math.max(0, plan - cash) };
  });
  const duplicate = add('2023-02-04','email','Fwd: original risk review', 'Reposting the original ' + names[0] + ' diligence note for the new team. ' + risks[0]!.warning);
  const draft = add('2025-11-18','chat','Deck for discussion', 'Unverified draft: ' + firms[1] + ' returned USD 24m, I think. Check final settlement.');
  const open = add('2025-11-10','document','Harbor Loom Q3 NAV','Unrealised mark 3 on a 10 investment. Exit date and proceeds unknown.');
  const pass = add('2025-10-13','email','Rejected offers','Broker says Ivory Desk tripled on paper after we declined. Entry terms and realised returns unknown. No update on Brass Cup.');
  const bid = add('2025-12-28','email','Delta Loom bid expires Friday','Top customer represents 52%, no signed extension. Seller refuses a migration rehearsal. We can request an earnout or walk away. No price or binding acceptance yet.');
  for (const d of deals) add('2025-12-21','chat',d.name + ' archive request','Please file the signed vote, diligence papers and final exit numbers for ' + d.name + '. This is a reminder only.');

  const point = (id: string, weight: number, criterion: string, ...ids: string[]): Point =>
    ({ id, weight, criterion, needs: [...new Set(ids)].map(k => [k]) });
  const chain = (i: number) => [ledger, deals[i]!.warning, deals[i]!.vote, deals[i]!.exit];
  const outcomes = deals.flatMap(d => [d.vote, d.exit]);
  const waived = deals.filter(d => d.waived);
  const sum = (ds: typeof deals) => ds.reduce((n,d) => n + d.gap, 0);
  const loss = deals.reduce((n,d) => n + Math.max(0, 10 - d.cash), 0);
  const groups = risks.map(risk => {
    const ds = waived.filter(d => d.risk === risk);
    return { risk, ds, value: sum(ds), misses: ds.filter(d => d.gap > 0).length };
  }).sort((a,b) => b.value - a.value);
  const lead = groups[0]!, runner = groups[1]!;
  const worst = [...waived].sort((a,b) => b.gap - a.gap)[0]!;
  const totals = groups.map(g => g.risk.name + ' ' + g.value + 'm (' + g.misses + '/' + g.ds.length + ' misses)').join(', ');
  const scope = point('scope', 12, 'Use 12 realised deals. Exclude one unrealised mark, two passes and the new bid. Explain selection bias.', ledger, open, pass);
  const basis = point('basis', 12, 'Reconcile USD ' + sum(deals) + 'm total positive shortfall with ' + loss + 'm capital loss. No netting winners. Show auditable deal-level inputs.', rules, ledger, ...outcomes);
  const ranking = point('ranking', 20, 'Rank waived exposures by gross shortfall. ' + totals + '. Include the successful exceptions in the denominators. Show the grouping.', ledger, ...waived.flatMap(d => [d.vote, d.exit]));
  const challenge = point('challenge', 14, 'Use the profitable waiver ' + names[2] + ' and protected flood loss ' + names[6] + ' to challenge hindsight. Association does not identify preventable loss.', ...chain(2), ...chain(6));
  const sensitivity = point('sensitivity', 14, 'Drop ' + worst.name + ' (' + worst.gap + 'm). Show revised leader ' +
    (lead.value - worst.gap < runner.value ? runner.risk.name : lead.risk.name) + ' and why frequency and dollars can imply different priorities.',
    ledger, ...waived.flatMap(d => [d.vote, d.exit]));
  const quality = point('quality', 10, 'Identify the forwarded warning as one observation and prefer the signed settlement to the 24m draft despite its later date.', duplicate, deals[0]!.warning, draft, deals[1]!.exit);
  const policy = point('policy', 18, 'Tie two specific pre-close controls to the two leading patterns. Give owners, timing, a measurable exception test and a cost or trade-off.', rules, ...chain(0), ...chain(4));
  const roster = 'fund register investment charter';
  const history = ['diligence protection', 'signed vote committee waived', 'gross cash settlement final exit', 'NAV rejected draft'];
  const ask = (id: string, question: string, searches: string[], points: Point[]) =>
    tasks.push({ id, question, searches: [roster, ...searches], points });
  ask('retrospective', 'Looking across our entire deal history, what were our biggest repeat mistakes and what should we do differently? Write an investment committee memo. Reconcile the reviewed universe and loss measures under the charter. Rank exceptions by downside and frequency, test removing the largest miss, and address conflicts, contrary cases and practical controls.',
    history, [scope, basis, ranking, challenge, sensitivity, quality, policy]);
  ask('redteam', 'A partner says every exception was a mistake, and eliminating exceptions would have saved all the losses. Write the strongest case for and against the claim. Audit provenance and outcome bias. Design a prospective test and give a decision today.',
    [...history, 'forwarded draft', 'distribution flood'], [scope, ranking, challenge, quality,
      point('identification', 24, 'Separate process from luck. Discuss nonrandom assignment and unavailable counterfactuals. Specify a comparison cohort, recorded pre-vote risk, outcome horizon and disconfirming result.', rules, ...chain(0), ...chain(3)),
      point('response', 20, 'Choose and justify a proportionate exception process with one stop rule and an explicit cost of rejecting good deals.', ...chain(2), ...chain(5))]);
  ask('next', 'Should we sign Delta Loom on Friday? Use our prior decisions to write a negotiation and walk-away memo. Contrast the most relevant losses with exceptions that worked. Tell us what evidence would change your recommendation and who must get it.',
    ['Delta Loom bid', 'customer renewal diligence', 'migration rehearsal', 'signed vote', 'settlement gross cash'], [
      point('terms', 16, 'Identify both unresolved risks and the missing price. Do not invent a valuation or treat an earnout as agreed.', bid),
      point('renewal', 18, 'Show how one prior renewal warning, waiver and outcome inform a price protection or signing condition.', ...chain(0), bid),
      point('systems', 18, 'Relate a migration failure to the refusal to rehearse. Require a credible test or funded fallback before sign-off.', ...chain(4), bid),
      challenge,
      point('choice', 20, 'Make a conditional decision. Identify an owner, deadline, fallback and what evidence would reverse it for each risk.', rules, bid),
      point('limits', 14, 'Explain why prior losses cannot simply be added or projected onto this bid. Give a defensible alternative scenario analysis.', ...chain(1), ...chain(5), bid)]);
  ask('bias', 'Have we been too conservative? Reconstruct what we actually know about rejected bids, paper marks and winners. Compare two plausible explanations for the track record and design a reporting process that could distinguish them next year.',
    ['rejected broker paper', 'NAV exit', 'committee waived', 'settlement distribution', 'draft'], [scope, basis, challenge, quality,
      point('unseen', 25, 'Distinguish selection from underwriting skill. No realised returns or matched purchase terms for the passes. Explain why the open mark cannot settle the claim.', pass, open, ledger),
      point('follow', 27, 'Specify a shadow portfolio of all passes with price, contemporaneous thesis, comparable horizon, treatment of missing outcomes and an owner. State what would change policy.', pass, rules)]);
  ask('budget', 'We have capacity for one new diligence workstream. Allocate it using the history of waived protections. Test whether the result survives changing the metric or excluding an outlier. Address opportunity costs, false alarms and when to stop the trial.',
    history, [ranking, sensitivity, challenge, policy,
      point('priority', 18, 'Select one control and reconcile exposure severity with frequency. Explain its cost and what is deferred.', rules, ...chain(1), ...chain(5)),
      point('trial', 16, 'Specify a precommitted pilot, denominator, threshold for expanding or stopping and a check on selection effects.', rules, ledger)]);
  // IDs are stable for citations. Feed order does not put each transaction's files next to one another.
  sources.sort((a,b) => digest(a.id).localeCompare(digest(b.id)));
  return { name: 'Meridian Review ' + split, sources, tasks };
}
