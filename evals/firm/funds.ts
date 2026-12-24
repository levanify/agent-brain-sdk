/** Other managers' funds we have put money into: every call, payout and quarterly value is computed, so notices, statements and accounts agree with each other. */
import { company, FIRM, team } from './cast.js';
import { addDays, between, day, n1, table, type Person, type Story, type World, usd } from './world.js';

const { beatriz, owen, hana, greta, eleanor, fiona, samir } = team;
const round = (n: number) => Number(n.toFixed(1));

interface Fund {
  id: string; name: string; manager: string; domain: string; partner: string; relations: string; what: string; commitment: number; vintage: number;
  /** What was already called, paid back and still held at 30 June 2025. */
  before: { called: number; paid: number; nav: number };
  calls: { on: string; amount: number; what: string; /** Issued again with another figure. */ corrected?: number }[];
  payouts: { on: string; amount: number; recallable: number; what: string }[];
  /** Growth per quarter from Q3 2025 to Q3 2026, in percent. */
  growth: [number, number, number, number, number];
  /** What the audit took off the year-end figure. */
  audit: { off: number; why: string };
  fee: { agreement: number; ours: number }; irr: { gross: number; net: number; line: number };
  holdings: { name: string; what: string; mark: number; multiple: string }[];
  events: { on: string; kind: 'key person' | 'consent' | 'extension' | 'successor'; say: string[] }[];
  said?: { promise: string; outcome: string; kept: boolean }[];
  view: string[];
}

const funds: Fund[] = [
  { id: 'alder', name: 'Alderpeak Growth III', manager: 'Alderpeak Partners', domain: 'alderpeak.example', partner: 'Marcus Thibault', relations: 'Joanna Lisk', what: 'minority stakes in European software companies', commitment: 40, vintage: 2022, before: { called: 21.5, paid: 2, nav: 24.8 },
    calls: [{ on: '2025-10-06', amount: 3.2, what: 'a new investment in a logistics software company and fees' }, { on: '2026-03-02', amount: 4.1, what: 'the investment in Oaklume Software', corrected: 3.8 }, { on: '2026-09-07', amount: 2.4, what: 'two follow-on investments' }], payouts: [{ on: '2026-06-15', amount: 5, recallable: 1.5, what: 'the sale of a payroll software company' }],
    growth: [2, 3.5, 1, 2.5, 3], audit: { off: 1.1, why: 'the auditors lowered the value of a loss-making holding' }, fee: { agreement: 2, ours: 1.75 }, irr: { gross: 24, net: 16, line: 19 },
    holdings: [{ name: 'Oaklume Software', what: 'scheduling software for building sites', mark: 210, multiple: '7.5 times revenue' }, { name: 'Pikkolo Pay', what: 'payroll for restaurants', mark: 95, multiple: '5.0 times revenue' }],
    events: [{ on: '2026-04-13', kind: 'successor', say: ['Alderpeak starts raising Alderpeak Growth IV with a target of US$900m and a limit of US$1,100m.', 'The first closing is planned for 30 September 2026.', 'Investors in fund III who sign by the first closing pay a fee of 1.6%.'] }],
    said: [{ promise: 'to sell at least two companies by the end of September 2026', outcome: 'only one was sold, a payroll software company', kept: false }, { promise: 'to hire a partner in Munich in the first half of 2026', outcome: 'Annika Reuss joined in Munich in May 2026', kept: true }],
    view: ['The team picks well but sells late.', 'Hana would commit to fund IV only if DPI passes 0.5 times first.'] },
  { id: 'cedar', name: 'Cedarvane Asia Buyout II', manager: 'Cedarvane Capital', domain: 'cedarvane.example', partner: 'Wen Jiahui', relations: 'Colm Brannigan', what: 'majority deals in South East Asia', commitment: 60, vintage: 2020, before: { called: 51, paid: 34.5, nav: 47.2 },
    calls: [{ on: '2025-11-10', amount: 2.7, what: 'fees and a small addition to a clinic group' }, { on: '2026-05-18', amount: 3.3, what: 'a refinancing of a food company' }], payouts: [{ on: '2025-12-08', amount: 9.4, recallable: 0, what: 'the sale of a paint maker' }, { on: '2026-08-10', amount: 6.2, recallable: 2.2, what: 'a partial sale of a school operator' }],
    growth: [1.5, 2, -3, -1.5, 0.5], audit: { off: 2.3, why: 'a sale agreed in December fell through in February' }, fee: { agreement: 1.8, ours: 1.5 }, irr: { gross: 21, net: 13, line: 14 },
    holdings: [{ name: 'Lotus Bay Hospitals', what: 'a hospital group in Malaysia', mark: 640, multiple: '14.0 times EBITDA' }, { name: 'Brightpath Schools', what: 'private schools in Vietnam', mark: 180, multiple: '11.0 times EBITDA' }],
    events: [{ on: '2026-02-23', kind: 'key person', say: ['Wen Jiahui, one of the two key persons of the fund, leaves on 31 March 2026.', 'New investments stop until the investors approve a replacement.', 'The fund proposes Farah Iskandar as the replacement.'] }, { on: '2026-06-22', kind: 'consent', say: ['The investors approved Farah Iskandar as key person on 19 June 2026.', 'New investments may start again.'] }],
    said: [{ promise: 'to list Lotus Bay Hospitals on the stock exchange in 2026', outcome: 'the listing was put off to 2027 because of the new central laboratory', kept: false }],
    view: ['Good first fund, but the best person has left.', 'We should not add money until the new key person has done two deals.'] },
  { id: 'bramble', name: 'Bramblecote Credit Fund V', manager: 'Bramblecote', domain: 'bramblecote.example', partner: 'Sir Alistair Hume', relations: 'Tamsin Oyelaran', what: 'loans to mid-sized British and Irish companies', commitment: 50, vintage: 2023, before: { called: 22, paid: 3.1, nav: 20.3 },
    calls: [{ on: '2025-09-15', amount: 5.5, what: 'four new loans' }, { on: '2026-01-26', amount: 6, what: 'three new loans', corrected: 6.5 }, { on: '2026-07-13', amount: 4.5, what: 'two new loans' }], payouts: [{ on: '2025-12-22', amount: 1.6, recallable: 0, what: 'interest' }, { on: '2026-06-29', amount: 2.1, recallable: 0.6, what: 'interest and one early repayment' }],
    growth: [2, 2.1, 1.9, 1, 1.8], audit: { off: 0.4, why: 'a loan to a care home group was marked down' }, fee: { agreement: 1.25, ours: 1 }, irr: { gross: 12, net: 9, line: 10 },
    holdings: [{ name: 'Harrand Holdings', what: 'a loan to a food group that buys brands', mark: 98, multiple: '98% of face value' }, { name: 'Kestrelmoor Care', what: 'a loan to a care home group', mark: 81, multiple: '81% of face value' }],
    events: [{ on: '2026-10-05', kind: 'consent', say: ['Bramblecote asks the advisory committee to let the fund lend up to 12% to one borrower; the limit is 10%.', 'The borrower is Harrand Holdings.', 'Answers are due by 4 December 2026.'] }],
    said: [{ promise: 'to keep loans in arrears below 2% of the fund', outcome: 'they stood at 4.1% on 30 September 2026', kept: false }], view: ['Does what it says on the tin.', 'Watch how much goes to one borrower.'] },
  { id: 'dorset', name: 'Dorrance Ventures VI', manager: 'Dorrance Ventures', domain: 'dorrance.example', partner: 'Tobias Nkemelu', relations: 'Greer Halloway', what: 'early-stage technology companies', commitment: 25, vintage: 2019, before: { called: 24, paid: 11, nav: 58 },
    calls: [{ on: '2026-02-09', amount: 0.5, what: 'fees' }], payouts: [{ on: '2025-10-20', amount: 7.3, recallable: 0, what: 'shares in a listed robotics company, sold on the market' }, { on: '2026-04-27', amount: 3.9, recallable: 0, what: 'the sale of a chip design company' }],
    growth: [4, 6, -8, -5, 2], audit: { off: 3.4, why: 'the last funding round of the largest holding was priced lower than expected' }, fee: { agreement: 2.5, ours: 2.5 }, irr: { gross: 34, net: 25, line: 26 },
    holdings: [{ name: 'Pellowick Robotics', what: 'robots that inspect tunnels and pipes', mark: 125, multiple: 'the price of the last funding round' }, { name: 'Oort Compute', what: 'cooling for data centres', mark: 720, multiple: 'the price of the last funding round' }],
    events: [{ on: '2026-09-21', kind: 'extension', say: ['The fund ends on 31 March 2027 and asks for one more year.', 'It needs the consent of two thirds of the investors by 18 December 2026.', 'The fee falls to 1.0% in the extra year.'] }],
    said: [{ promise: 'to pay back the full money invested by the end of 2025', outcome: 'DPI stood at 0.76 times at the end of 2025', kept: false }], view: ['Nearly all the value sits in one company, Oort Compute.', 'We should agree to the extra year only with the lower fee.'] },
  { id: 'esker', name: 'Eskerdale Infrastructure IV', manager: 'Eskerdale', domain: 'eskerdale.example', partner: 'Lena Bjorkqvist', relations: 'Pascal Duro', what: 'power grids and storage in northern Europe', commitment: 75, vintage: 2024, before: { called: 12, paid: 0, nav: 11.1 },
    calls: [{ on: '2025-08-25', amount: 8, what: 'a battery park in Denmark' }, { on: '2025-12-15', amount: 6.4, what: 'a heat network in Finland' }, { on: '2026-04-20', amount: 9.6, what: 'the second part of the battery park' }, { on: '2026-10-12', amount: 7, what: 'a stake in a grid company', corrected: 7.7 }], payouts: [],
    growth: [0.5, 1, 1.5, 2, 2], audit: { off: 0.6, why: 'costs of buying were written off at once' }, fee: { agreement: 1.5, ours: 1.2 }, irr: { gross: 11, net: 6, line: 8 },
    holdings: [{ name: 'Nordbatteri Park', what: 'a battery park in Denmark', mark: 340, multiple: 'a discounted cash flow at 8.5%' }],
    events: [{ on: '2026-05-25', kind: 'consent', say: ['Eskerdale offers investors a stake next to the fund in a grid company in Estonia.', 'The offer to us is US$15.0m, with no fee and no share of profits for the manager.', 'We have to answer by 26 June 2026.'] }],
    said: [{ promise: 'to connect the battery park to the grid by the end of June 2026', outcome: 'it was connected on 11 June 2026', kept: true }], view: ['Slow and steady, on plan.', 'We said no to the stake in the Estonian grid company, because we have enough in the region.'] },
  { id: 'fairlie', name: 'Fairlight Healthcare Partners II', manager: 'Fairlight Partners', domain: 'fairlight.example', partner: 'Dr Camille Roussel', relations: 'Bastien Kerr', what: 'health care services in Europe', commitment: 35, vintage: 2021, before: { called: 27.3, paid: 6.4, nav: 33.9 },
    calls: [{ on: '2025-10-27', amount: 1.9, what: 'fees and an addition to a dental group' }, { on: '2026-06-08', amount: 2.2, what: 'a new laboratory company' }], payouts: [{ on: '2026-03-30', amount: 8.8, recallable: 3, what: 'the sale of a dental group' }],
    growth: [3, 3, 2, 3.5, 2.5], audit: { off: 0.9, why: 'a payment due from a buyer was judged unlikely' }, fee: { agreement: 2, ours: 1.8 }, irr: { gross: 27, net: 19, line: 21 },
    holdings: [{ name: 'Physiora Group', what: 'physiotherapy clinics', mark: 150, multiple: '12.0 times EBITDA' }],
    events: [{ on: '2026-07-20', kind: 'consent', say: ['Physiora Group, a holding of the fund, has bought Caldermoor Clinics.', 'The price was US$66.0m.'] }],
    said: [{ promise: 'to pay back US$8m or more to us in 2026', outcome: 'US$8.8m came back in March 2026', kept: true }], view: ['The best manager we have in Europe.', 'We want at least US$45m in the next fund.'] },
];

const quarters = [['2025-09-30', 'Q3 2025'], ['2025-12-31', 'Q4 2025'], ['2026-03-31', 'Q1 2026'], ['2026-06-30', 'Q2 2026'], ['2026-09-30', 'Q3 2026']] as const;
interface Account { end: string; name: string; opening: number; called: number; paid: number; gain: number; nav: number; totalCalled: number; totalPaid: number; unfunded: number; audited?: number }
const due = (c: Fund['calls'][number]) => c.corrected ?? c.amount;

/** The account quarter by quarter. The audit moves the opening value of the first quarter of 2026. */
function accounts(f: Fund): Account[] {
  let [open, called, paid, from] = [f.before.nav, f.before.called, f.before.paid, '2025-06-30'];
  let unfunded = f.commitment - called;
  return quarters.map(([end, name], i) => {
    const within = (on: string) => on > from && on <= end;
    const [inn, out] = [f.calls.filter((c) => within(c.on)), f.payouts.filter((p) => within(p.on))];
    const [plus, minus] = [round(inn.reduce((n, c) => n + due(c), 0)), round(out.reduce((n, p) => n + p.amount, 0))];
    const gain = round((open + plus - minus) * (f.growth[i]! / 100));
    const nav = round(open + plus - minus + gain);
    [called, paid] = [round(called + plus), round(paid + minus)];
    unfunded = round(unfunded - plus + out.reduce((n, p) => n + p.recallable, 0));
    const a: Account = { end, name, opening: open, called: plus, paid: minus, gain, nav, totalCalled: called, totalPaid: paid, unfunded };
    from = end; open = nav;
    if (name === 'Q4 2025') { a.audited = round(nav - f.audit.off); open = a.audited; }
    return a;
  });
}
const times = (n: number) => `${n.toFixed(2)} times`;

export function addFunds(world: World): void {
  for (const f of funds) fund(world.story(f.id, f.name), f);
  acrossFunds(world.story('across-funds'));
}

function fund(s: Story, f: Fund): void {
  const them = company(f.domain);
  const [partner, relations] = [them(f.partner, `managing partner, ${f.manager}`), them(f.relations, `investor relations, ${f.manager}`)];
  const office: Person = { name: `${f.manager} Fund Administration`, mail: `notices@${f.domain}`, role: 'fund administrator' };
  const books = accounts(f);
  const upTo = (on: string) => ({ called: round(f.before.called + f.calls.filter((c) => c.on < on).reduce((n, c) => n + due(c), 0)), back: f.payouts.filter((p) => p.on < on).reduce((n, p) => n + p.recallable, 0) });

  s.file('agreement', '2025-07-07', fiona, `${f.name}: main terms of the partnership agreement`, `# ${f.name}: main terms\n\nFrom the signed partnership agreement, for all investors.\n\n${table([['Term', 'Agreement'], ['Manager', f.manager], ['Strategy', f.what], ['Our commitment', usd(f.commitment)], ['First year', String(f.vintage)], ['Management fee', `${f.fee.agreement}% a year of commitments`], ['Share of profits', '20% above a return of 8% a year'], ['Term', 'ten years from the first closing, plus two extensions of one year with consent'], ['Money paid back that may be called again', 'only if the notice says so']])}`);
  if (f.fee.ours !== f.fee.agreement) s.file('side-letter', '2025-07-08', fiona, `${f.name}: side letter with ${FIRM}`, `# Side letter\n\nBetween ${f.manager} and ${FIRM}. It goes before the partnership agreement where the two differ, for us only.\n\n1. Our management fee is ${f.fee.ours}% a year, not ${f.fee.agreement}%.\n2. We may send one person to the advisory committee.\n3. We are told of offers to invest next to the fund at the same time as the largest investors.\n4. The terms of this letter are confidential.`);
  s.ask('conflict', 'fee', greta, `What management fee do we pay ${f.manager} on ${f.name}?`, [`We pay ${f.fee.ours}% a year.`, ...(f.fee.ours === f.fee.agreement ? [] : ['Our side letter sets it, below the partnership agreement.'])], [`${s.id}/${f.fee.ours === f.fee.agreement ? 'agreement' : 'side-letter'}`], f.fee.ours === f.fee.agreement ? [] : [`${f.fee.agreement}%, the rate for the other investors`]);

  for (const [i, c] of f.calls.entries()) {
    const before = upTo(c.on);
    const notice = (amount: number, again: boolean) => `${again ? 'THIS NOTICE REPLACES THE ONE WE SENT EARLIER. PLEASE USE THE AMOUNT BELOW.\n\n' : ''}CAPITAL CALL NOTICE\n\nFund: ${f.name}\nInvestor: ${FIRM}\nPayment due: ${day(addDays(c.on, 14))}\n\n${table([['US$m', 'Amount'], ['Commitment', n1(f.commitment)], ['Called before this notice', n1(before.called)], ['This call', n1(amount)], ['Called after this notice', n1(before.called + amount)], ['Paid back and open to be called again', n1(before.back)], ['Still open after this notice', n1(f.commitment - before.called - amount + before.back)]])}\n\nThe money is for ${c.what}.\n\nBank details are unchanged and are in the investor portal. We never send new bank details by email.`;
    s.mail(`call-${i + 1}`, c.on, office, [owen, greta], `${f.name}: capital call notice ${i + 1}`, notice(c.amount, false));
    if (c.corrected) {
      s.mail(`call-${i + 1}-again`, addDays(c.on, 3), office, [owen, greta], `${f.name}: capital call notice ${i + 1} (replacement)`, notice(c.corrected, true));
      s.ask('latest', `call-${i + 1}`, greta, `How much did we have to pay on the ${f.name} call that fell due in ${day(addDays(c.on, 14)).split(' ').slice(1).join(' ')}?`, [`${usd(c.corrected)}.`], [`${s.id}/call-${i + 1}-again`], [`${usd(c.amount)}, from the notice that was replaced`]);
    }
  }
  for (const [i, p] of f.payouts.entries()) s.mail(`payout-${i + 1}`, p.on, office, [owen, greta], `${f.name}: distribution notice ${i + 1}`, `DISTRIBUTION NOTICE\n\nFund: ${f.name}\nInvestor: ${FIRM}\nPayment date: ${day(addDays(p.on, 3))}\n\nWe will pay you ${usd(p.amount)}. It comes from ${p.what}.\n\n${p.recallable ? `Note: ${usd(p.recallable)} of this amount may be called again and is added back to your open commitment.` : 'No part of this amount can be called again.'}\n\nThis notice is not a tax document.`);
  const again = f.payouts.filter((p) => p.recallable);
  if (again.length) s.ask('lookup', 'recallable', owen, `How much of the money ${f.name} has paid back to us since the middle of 2025 can be called again?`, [`${usd(round(again.reduce((n, p) => n + p.recallable, 0)))}.`], again.map((p) => `${s.id}/payout-${f.payouts.indexOf(p) + 1}`));

  for (const [i, a] of books.entries()) {
    const out = addDays(a.end, a.name === 'Q3 2026' ? 45 : 58);
    s.file(`statement-${i + 1}`, out, office, `${f.name}: capital account statement ${a.name}${a.audited ? ' (preliminary)' : ''}`, `# Capital account statement\n\nFund: ${f.name}\nInvestor: ${FIRM}\nQuarter ended: ${day(a.end)}${a.audited ? '\nStatus: PRELIMINARY, not audited' : '\nStatus: not audited'}\n\n${table([['US$m', 'Quarter'], [`Opening value${a.name === 'Q1 2026' ? ' (after audit)' : ''}`, n1(a.opening)], ['Money called', n1(a.called)], ['Money paid back', n1(-a.paid)], ['Gains less fees', n1(a.gain)], ['Closing value', n1(a.nav)]])}\n\n${table([['Since the start', 'US$m'], ['Called', n1(a.totalCalled)], ['Paid back', n1(a.totalPaid)], ['Still open to be called', n1(a.unfunded)]])}\n\nDPI ${(a.totalPaid / a.totalCalled).toFixed(2)}x, TVPI ${((a.totalPaid + a.nav) / a.totalCalled).toFixed(2)}x`);
    s.file(`letter-${i + 1}`, addDays(out, 3), partner, `${f.name}: letter to investors, ${a.name}`, { form: `a quarterly letter from the managing partner of an investment fund to its investors, two pages, personal style, ${f.growth[i]! < 0 ? 'putting a bad quarter in a good light' : 'confident'}. It opens with the economy in general words without figures`, words: 560,
      say: [`The value of the fund ${f.growth[i]! < 0 ? 'fell' : 'rose'} by ${Math.abs(f.growth[i]!)}% in the quarter.`, `Gross return since the start is ${f.irr.gross}% a year.`, ...f.holdings.map((h) => `${h.name}, ${h.what}, is held at ${h.multiple}.`), ...f.calls.filter((c) => c.on <= a.end && c.on > addDays(a.end, -92)).map((c) => `Money was called for ${c.what}.`), ...(i === 1 ? (f.said ?? []).map((x) => `The manager promises ${x.promise}.`) : [])] });
  }
  const [year, last] = [books[1]!, books.at(-1)!];
  s.file('audited', '2026-04-28', office, `${f.name}: audited accounts 2025, investor extract`, `# Audited accounts for the year ended 31 December 2025\n\nInvestor: ${FIRM}\n\n${table([['US$m', 'Amount'], ['Closing value in the preliminary statement', n1(year.nav)], ['Change made in the audit', n1(-f.audit.off)], ['Closing value, audited', n1(year.audited!)]])}\n\nReason for the change: ${f.audit.why}.\n\nNet return to investors since the start: ${f.irr.net}% a year without the credit line, ${f.irr.line}% with it.`);
  s.ask('conflict', 'year-end', samir, `What was our stake in ${f.name} worth at the end of 2025, for our accounts?`, [`${usd(year.audited!)}, the audited value.`], [`${s.id}/audited`], [`${usd(year.nav)}, the preliminary value`]);
  s.ask('latest', 'open', greta, `How much can ${f.name} still call from us?`, [(() => { const later = f.calls.filter((c) => c.on > last.end).reduce((n, c) => n + due(c), 0); return `${usd(round(last.unfunded - later))} is still open${later ? `, after the October 2026 call; the September statement still showed ${usd(last.unfunded)}` : ''}.`; })()], [f.calls.at(-1)!.on > last.end ? `${s.id}/call-${f.calls.length}${f.calls.at(-1)!.corrected ? '-again' : ''}` : `${s.id}/statement-5`], [`commitment less all calls, without what may be called again`]);
  s.ask('conflict', 'return', beatriz, `What return is ${f.name} really making for investors like us?`, [`${f.irr.net}% a year net, without the credit line.`, `The ${f.irr.gross}% in the manager's letters is gross.`], [`${s.id}/audited`, `${s.id}/letter-5`], [`${f.irr.gross}% as our return`]);
  s.ask('past', 'dpi', hana, `What was the DPI of ${f.name} at the end of March 2026?`, [`${(books[2]!.totalPaid / books[2]!.totalCalled).toFixed(2)} times.`], [`${s.id}/statement-3`], [times(last.totalPaid / last.totalCalled)]);

  for (const [i, e] of f.events.entries()) s.mail(`event-${i + 1}`, e.on, relations, [beatriz, owen], `${f.name}: ${{ 'key person': 'important notice to investors', consent: 'notice to the advisory committee', extension: 'request to extend the fund', successor: 'our next fund' }[e.kind]}`, { form: 'a formal email from the investor relations team of a fund manager, careful wording', words: 240, say: e.say });
  if (f.said) {
    s.meeting('annual-meeting', '2026-10-14', hana, [beatriz, partner, relations], `${f.name}: notes from the annual meeting`, { form: 'notes by an analyst from the yearly investor meeting of a fund, by topic, with dry remarks', words: 480, say: [`${f.partner === 'Wen Jiahui' ? 'Farah Iskandar' : f.partner} presented.`, ...f.said.map((x) => `On the promise ${x.promise}: ${x.outcome}.`), ...f.holdings.map((h) => `${h.name} was discussed for a long time.`), 'The food was better than last year.'] });
    s.ask('across', 'promises', owen, `Did ${f.manager} do what it promised investors at the end of 2025?`, f.said.map((x) => `It promised ${x.promise}: ${x.kept ? 'kept' : 'not kept'}, ${x.outcome}.`), [`${s.id}/letter-2`, `${s.id}/annual-meeting`]);
  }
  s.file('review', '2026-11-05', hana, `${f.name}: yearly review`, { form: 'an internal review of a fund by an analyst at the investor, one and a half pages, frank', words: 420, say: [...f.view, `We have a commitment of ${usd(f.commitment)}.`, `At the end of September 2026 the stake was worth ${usd(last.nav)}.`, `DPI is ${times(last.totalPaid / last.totalCalled)} and TVPI is ${times((last.totalPaid + last.nav) / last.totalCalled)}.`] });
  s.ask('source', 'view', eleanor, `What does our own team think of ${f.manager}?`, f.view, [`${s.id}/review`], ['what the manager says about itself']);
  s.chat('corridor', addDays('2026-11-09', between(f.id, 0, 7)), [owen, hana], f.name, { form: 'a chat between Owen Tregarth and Hana Kurosawa, each line starting with a first name and a time, quick and casual', words: 110, say: [f.view.at(-1)!, 'Owen will put it on the list for the December meeting.'] });
}

function acrossFunds(s: Story): void {
  const last = new Map(funds.map((f) => [f, accounts(f).at(-1)!]));
  const dpi = (f: Fund) => last.get(f)!.totalPaid / last.get(f)!.totalCalled;
  s.file('valuation-oaklume', '2026-10-22', samir, 'Valuation committee: Oaklume Software, 30 September 2026', { form: 'a paper for the valuation committee of an investment firm: method, inputs, conclusion, dry', words: 330, say: ['We value all of Oaklume Software at US$185m, which is 6.5 times revenue.', 'Alderpeak, whose fund we are in, uses US$210m and 7.5 times revenue.', 'We use the lower multiple because growth in Germany slowed.'] });
  s.file('falcon-look', '2026-10-28', samir, 'Two of our interests in one hospital group', { form: 'an internal note, short, a little worried', words: 200, say: ['Lotus Bay Hospitals is held by Cedarvane Asia Buyout II, in which we are invested.', 'The Lotus Bay group is also the largest customer of Veridane Diagnostics, which we own.', 'The new central laboratory of Lotus Bay is good for one and bad for the other.'] });
  s.ask('conflict', 'oaklume-mark', samir, 'What is Oaklume Software worth now? I see different numbers.', ['We value it at US$185m, at 6.5 times revenue.', 'Alderpeak values it at US$210m, at 7.5 times revenue.', 'The difference comes from the multiple: we use a lower one because growth in Germany slowed.'], [`${s.id}/valuation-oaklume`]);
  s.ask('across', 'lotus', eleanor, 'In how many ways are we exposed to Lotus Bay, and do they pull in different directions?', ['Through Cedarvane Asia Buyout II, which holds Lotus Bay Hospitals.', 'Through Veridane Diagnostics, whose largest customer group it is.', 'The new central laboratory helps the first and hurts the second.'], [`${s.id}/falcon-look`]);
  s.ask('across', 'best-dpi', beatriz, 'Rank our fund investments by DPI at the end of September 2026.', [...funds].sort((a, b) => dpi(b) - dpi(a)).map((f, i) => `${i + 1}. ${f.name}, ${dpi(f).toFixed(2)} times.`), funds.map((f) => `${f.id}/statement-5`));
  s.ask('across', 'thistle-later', team.ingrid, 'We walked away from Caldermoor Clinics. Who bought it in the end, for how much, and do we own any of it?', ['Physiora Group bought it.', 'The price was US$66.0m.', 'Yes, indirectly: Physiora is a holding of Fairlight Healthcare Partners II, in which we are invested.'], ['fairlie/event-1', 'fairlie/agreement', 'thistle/pass-internal']);
  s.ask('across', 'answers-due', fiona, 'Which fund managers are waiting for a consent from us, and by when?', ['Bramblecote Credit Fund V: lending up to 12% to one borrower, by 4 December 2026.', 'Dorrance Ventures VI: one more year for the fund, by 18 December 2026.'], ['bramble/event-1', 'dorset/event-1'], ['Eskerdale, which was answered in the summer']);
  s.ask('across', 'linnet-owner', team.devraj, 'Do we already own part of Pellowick Robotics through any of our funds? At what value is it held there?', ['Yes, through Dorrance Ventures VI.', 'The fund holds it at the price of the last funding round.'], ['dorset/letter-5']);
  s.ask('absent', 'esker-payout', hana, 'When did Eskerdale Infrastructure IV last pay money back to us?', ['It has not paid anything back yet.'], ['esker/statement-5']);
  s.ask('past', 'key-person', owen, 'Was Cedarvane allowed to make new investments in April 2026?', ['No: new investments were stopped when Wen Jiahui left, until the investors approved Farah Iskandar on 19 June 2026.'], ['cedar/event-1', 'cedar/event-2']);
}
