/** Companies we own: a report every month, a letter to the lenders every quarter, board meetings, and figures that are put right later. */
import { company, team } from './cast.js';
import { addDays, between, day, month, n1, table, type Person, type Story, type World, usd } from './world.js';

const { devraj, clara, tomasz, kofi, lina, ingrid, yasmin, greta, eleanor } = team;
interface Owned {
  id: string; name: string; domain: string; boss: string; money: string; from: string; ours: [Person, Person];
  revenue: number; budget: number; ebitda: number; margin: number; cash: number; burn: number;
  /** One month's EBITDA that was put right two months later. */
  restated: { month: string; to: number; why: string };
  debt?: { net: number; limit: number; waiver?: { on: string; until: string; why: string } };
  board: { on: string; say: string[] }[]; newBoss?: { on: string; name: string; why: string }; newMoney?: { on: string; name: string };
}
const owned: Owned[] = [
  { id: 'own-veridane', name: 'Veridane Diagnostics', domain: 'veridane.example', boss: 'Dr Aminah Zulkarnain', money: 'Pravin Nair', from: '2026-02-01', ours: [devraj, clara], revenue: 6.4, budget: 6.5, ebitda: 1.3, margin: 0.2, cash: 7.5, burn: -0.4, restated: { month: '2026-05-01', to: 0.9, why: 'a bonus for the first half was booked in the wrong month' }, debt: { net: 38, limit: 3.5 },
    board: [{ on: '2026-05-21', say: ['The board approved buying two laboratories in Johor for US$4.8m.', 'The search for a new finance director has started.'] }, { on: '2026-09-17', say: ['The purchase of the two laboratories in Johor was stopped, because the seller would not give a tax indemnity.', 'No finance director has been found yet; two people were turned down.'] }] },
  { id: 'own-oaklume', name: 'Oaklume Software', domain: 'oaklume.example', boss: 'Emil Brandvold', money: 'Saskia Dorn', from: '2026-03-01', ours: [kofi, lina], revenue: 2.3, budget: 2.45, ebitda: -0.4, margin: -0.17, cash: 21, burn: 0.9, restated: { month: '2026-06-01', to: -0.8, why: 'sales commissions had been left out' },
    board: [{ on: '2026-06-11', say: ['The board approved hiring ten people in Warsaw.', 'Two engineers who worked on the French version have left.'] }, { on: '2026-10-08', say: ['The board asked for a plan to become profitable by the end of 2027.', 'The contract with the reseller Baukern ends in March 2027 and is being renegotiated.'] }] },
  { id: 'own-fennimore', name: 'Fennimore Cold Chain', domain: 'fennimore.example', boss: 'Tran Quoc Viet', money: 'Le Thi Hanh', from: '2026-01-01', ours: [devraj, tomasz], revenue: 4.6, budget: 4.5, ebitda: 0.95, margin: 0.21, cash: 5.2, burn: -0.2, restated: { month: '2026-04-01', to: 1.2, why: 'an insurance payment for the Long An fire belonged to that month' }, debt: { net: 34, limit: 3.25 },
    board: [{ on: '2026-04-16', say: ['The board approved a sixth warehouse in Can Tho for US$7.2m.', 'All warehouses are to be insured at replacement value; two of five are done.'] }, { on: '2026-08-20', say: ['The warehouse in Can Tho will cost US$8.9m, not US$7.2m, because of the ground.', 'The board still approved it.'] }] },
  { id: 'skerry', name: 'Skerrymore Marine', domain: 'skerrymore.example', boss: 'Alasdair Munro', money: 'Freya Holm', from: '2025-08-01', ours: [ingrid, tomasz], revenue: 7.8, budget: 8.4, ebitda: 1.1, margin: 0.14, cash: 4.1, burn: 0.2, restated: { month: '2026-01-01', to: 0.5, why: 'a repair of the ship Solveig had been treated as an investment' }, debt: { net: 52, limit: 4.25, waiver: { on: '2026-03-30', until: '30 September 2026', why: 'the ship Solveig was out of service for ten weeks' } },
    newBoss: { on: '2026-06-01', name: 'Sunniva Aas', why: 'the budget was missed three quarters in a row' }, board: [{ on: '2025-11-19', say: ['The board approved a new service ship for US$14.0m.', 'Alasdair Munro expects to meet the budget by the spring.'] }, { on: '2026-04-29', say: ['The order of the new service ship is put on hold.', 'The board will look for a new chief executive.'] }, { on: '2026-10-21', say: ['The ship Solveig will be sold.', 'Sunniva Aas presented a plan to cut costs by US$2.6m a year.'] }] },
  { id: 'tansley', name: 'Tansley Dental', domain: 'tansley.example', boss: 'Dr Rosa Quintero', money: 'Bill Ackerley', from: '2025-08-01', ours: [yasmin, lina], revenue: 5.1, budget: 4.9, ebitda: 1.05, margin: 0.2, cash: 3.4, burn: -0.15, restated: { month: '2026-02-01', to: 0.7, why: 'laboratory bills had arrived late' }, debt: { net: 41, limit: 4 },
    newMoney: { on: '2026-05-04', name: 'Oluwaseun Adair' }, board: [{ on: '2026-02-25', say: ['The board approved opening four clinics in Leeds.', 'A bank has asked whether the company is for sale; the board said no.'] }, { on: '2026-07-22', say: ['Three of the four clinics in Leeds are open.', 'The board now wants to prepare a sale in 2027.'] }] },
];

export function addOwned(world: World): void {
  for (const o of owned) one(world.story(o.id, o.name), o);
  const s = world.story('across-owned');
  s.ask('across', 'overspend', ingrid, 'Which investments approved by the boards of our companies in the last year were later stopped, put on hold or became more expensive?', ['Veridane Diagnostics: buying two laboratories in Johor was stopped, because the seller would not give a tax indemnity.', 'Fennimore Cold Chain: the Can Tho warehouse went from US$7.2m to US$8.9m.', 'Skerrymore Marine: the new service ship for US$14.0m was put on hold.'], ['own-veridane/board-2', 'own-fennimore/board-2', 'skerry/board-2']);
  s.ask('across', 'leaders', eleanor, 'In which of our companies has the chief executive or finance director changed since we invested, and who is it now?', ['Skerrymore Marine: Sunniva Aas became chief executive in June 2026, after Alasdair Munro.', 'Tansley Dental: Oluwaseun Adair became finance director in May 2026, after Bill Ackerley.'], ['skerry/new-boss', 'tansley/new-money'], ['a new finance director at Veridane, who has not been found yet']);
  s.ask('across', 'slate-insurance', greta, 'The committee wanted all Fennimore warehouses insured at replacement value. How far has that got?', ['Two of the five were done in April 2026.', 'Nothing in the files shows that the rest are done.'], ['slate/minutes-final', 'own-fennimore/board-1']);
}

function one(s: Story, o: Owned): void {
  const here = company(o.domain);
  const [boss, money] = [here(o.boss, `chief executive, ${o.name}`), here(o.money, `finance director, ${o.name}`)];
  const [senior, junior] = o.ours;
  const bossOn = (d: string) => (o.newBoss && d >= o.newBoss.on ? here(o.newBoss.name, `chief executive, ${o.name}`) : boss);
  const moneyOn = (d: string) => (o.newMoney && d >= o.newMoney.on ? here(o.newMoney.name, `finance director, ${o.name}`) : money);
  const months: string[] = [];
  for (let m = o.from; m < '2026-11-01'; m = `${addDays(m, 32).slice(0, 7)}-01`) months.push(m);
  let cash = o.cash;
  const sent = months.map((m, i) => {
    const [revenue, budget] = [Number((o.revenue * (1 + i * 0.008) * between(`${o.id}r${m}`, 0.95, 1.05, 3)).toFixed(1)), Number((o.budget * (1 + i * 0.01)).toFixed(1))];
    cash = Number((cash - o.burn).toFixed(1));
    let ebitda = Number((o.ebitda * between(`${o.id}e${m}`, 0.85, 1.15, 3)).toFixed(1));
    if (m === o.restated.month && ebitda === o.restated.to) ebitda += 0.2;
    return { m, revenue, budget, ebitda, cash };
  });
  for (const [i, r] of sent.entries()) {
    const on = addDays(`${addDays(r.m, 32).slice(0, 7)}-01`, 13);
    const fixes = sent[i - 2]?.m === o.restated.month ? sent[i - 2]! : null;
    s.mail(`pack-${r.m.slice(0, 7)}`, on, moneyOn(on), [senior, junior], `${o.name}: report for ${month(r.m)}`, `Dear all,\n\nPlease find the figures for ${month(r.m)}.\n\n${table([['US$m', 'Actual', 'Budget'], ['Revenue', n1(r.revenue), n1(r.budget)], ['EBITDA', n1(r.ebitda), n1(r.budget * o.margin)], ['Cash at the end of the month', n1(r.cash), '']])}\n\n${fixes ? `Please note: EBITDA for ${month(fixes.m)} was ${usd(o.restated.to)} and not ${usd(fixes.ebitda)} as reported at the time. The reason: ${o.restated.why}.\n\n` : ''}The figures are not audited.\n\nBest regards,\n${moneyOn(on).name}`);
  }
  const wrong = sent.find((r) => r.m === o.restated.month)!, fixed = months[months.indexOf(o.restated.month) + 2]!;
  s.ask('conflict', 'restated', junior, `What was the EBITDA of ${o.name} in ${month(o.restated.month)}?`, [`${usd(o.restated.to)}, after it was put right.`, `The reason for the change: ${o.restated.why}.`], [`${s.id}/pack-${fixed.slice(0, 7)}`], [`${usd(wrong.ebitda)}, as first reported`]);
  const end = sent.at(-1)!;
  if (o.burn > 0.5) s.ask('across', 'runway', senior, `How many months of cash does ${o.name} have left at its present pace?`, [`It had ${usd(end.cash)} at the end of October 2026.`, `It uses about ${usd(o.burn)} a month, so the cash lasts roughly ${Math.round(end.cash / o.burn)} months.`], [`${s.id}/pack-2026-10`, `${s.id}/pack-2026-09`]);
  else s.ask('latest', 'cash', senior, `How much cash does ${o.name} have, by the latest report?`, [`${usd(end.cash)} at the end of October 2026.`], [`${s.id}/pack-2026-10`], [usd(sent.at(-2)!.cash)]);

  if (o.debt) {
    const { net, limit, waiver } = o.debt;
    for (const [i, q] of ['2025-09-30', '2025-12-31', '2026-03-31', '2026-06-30', '2026-09-30'].filter((q) => q > addDays(o.from, 60)).entries()) {
      const over = !!waiver && q >= '2026-03-31' && q < '2026-09-30';
      const ratio = over ? limit + 0.35 : limit - between(`${o.id}${q}`, 0.3, 0.8, 2);
      s.file(`lenders-${i + 1}`, addDays(q, 40), moneyOn(addDays(q, 40)), `${o.name}: certificate for the lenders, ${day(q)}`, `# Certificate for the lenders\n\nDate tested: ${day(q)}\n\n${table([['Test', 'Result', 'Limit'], ['Net debt to EBITDA, as the loan agreement defines it', `${ratio.toFixed(2)} times`, `${limit.toFixed(2)} times`]])}\n\nNet debt: ${usd(net)}. EBITDA here allows for savings that the loan agreement lets us count, so it is higher than in the monthly reports.\n\n${over ? `The limit was not kept. The lenders have agreed not to act on it until ${waiver.until}.` : 'The limit was kept.'}\n\nSigned: ${moneyOn(addDays(q, 40)).name}`);
      if (q === '2026-09-30') s.ask('latest', 'covenant', greta, `Is ${o.name} within its loan limit, and how much room does it have?`, [`Yes: net debt was ${ratio.toFixed(2)} times EBITDA at the end of September 2026, against a limit of ${limit.toFixed(2)} times.`], [`${s.id}/lenders-${i + 1}`], waiver ? ['that it is in breach'] : []);
    }
    if (waiver) {
      s.mail('waiver', waiver.on, money, [senior, junior, greta], 'Heads-up on the bank limit', { form: 'an uneasy email from a finance director to the owners', words: 160, say: [`${o.name} will miss the loan limit of ${limit.toFixed(2)} times at the end of March 2026.`, `The reason: ${waiver.why}.`, `The lenders are ready to wait until ${waiver.until}.`] });
      s.ask('past', 'breach', greta, `Did ${o.name} ever break its loan limit? When, why, and what did the lenders do?`, ['Yes, at the end of March and the end of June 2026.', `The reason: ${waiver.why}.`, `The lenders agreed not to act until ${waiver.until}.`], [`${s.id}/waiver`, `${s.id}/lenders-3`]);
    }
  }
  for (const [i, b] of o.board.entries()) s.meeting(`board-${i + 1}`, b.on, junior, [senior, bossOn(b.on), moneyOn(b.on)], `${o.name}: board meeting, ${day(b.on)}`, { form: 'notes of a board meeting by a junior from the owner: topics, decisions, who has to do what', words: 430, say: [...b.say, `${bossOn(b.on).name} opened the meeting.`, `${senior.name} asked for the figures earlier in the month.`] });
  if (o.newBoss) {
    s.mail('new-boss', addDays(o.newBoss.on, -6), senior, [eleanor, greta, junior], `${o.name}: change at the top`, { form: 'an email from a partner to colleagues, factual', words: 130, say: [`${o.newBoss.name} becomes chief executive of ${o.name} on ${day(o.newBoss.on)}.`, `${o.boss} leaves, because ${o.newBoss.why}.`, 'The company will say that he retires.'] });
    s.ask('source', 'new-boss', eleanor, `Why did ${o.boss} really leave ${o.name}?`, [`Because ${o.newBoss.why}.`, 'The company says that he retired.'], [`${s.id}/new-boss`], ['that he retired, as the true reason']);
  }
  if (o.newMoney) s.mail('new-money', addDays(o.newMoney.on, -10), boss, [senior, junior], 'Finance director', { form: 'a friendly email from a chief executive to the owners', words: 110, say: [`${o.newMoney.name} starts as finance director on ${day(o.newMoney.on)}.`, `${o.money} stays until the end of that month to hand over.`] });
}
