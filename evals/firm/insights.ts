/** Questions nobody has written the answer to: it shows only when papers from different corners are put side by side. */
import { team } from './cast.js';
import type { World } from './world.js';

export function addInsights(world: World): void {
  const s = world.story('insight');
  const ask = (slug: string, by: keyof typeof team, question: string, facts: string[], docs: string[]) => s.ask('insight', slug, team[by], question, facts, docs);
  ask('harrand', 'beatriz', 'Bramblecote wants our consent to lend more to a single borrower. What do we know about that borrower from our own work, and what should worry us?',
    ['The borrower is Harrand Holdings.', 'Harrand outbid us for Brasswick Foods, paying US$151m against our US$138m, above our own limit of US$140m.', 'Harrand left the pension shortfall with Brasswick; our accountants put it at US$6.2m.'], ['bramble/event-1', 'ember/lost-internal', 'ember/earnings']);
  ask('veridane-risk', 'eleanor', 'What is the biggest risk building up at Veridane Diagnostics, and when does it bite?',
    ['The Lotus Bay hospital group, 27% of revenue, is building its own central laboratory.', 'An expert expects the laboratory to open in 2028.', 'The supply contract with Lotus Bay has been extended to at least the end of 2028.'], ['falcon/room-5.1', 'falcon/expert-1', 'falcon/condition-1', 'across-funds/falcon-look']);
  ask('oaklume-reseller', 'yasmin', 'Ingrid voted against Oaklume because of one reseller in Germany. What has come out since that speaks for or against her?',
    ['The reseller is Baukern.', 'An expert said that it brings in more than half of the new German customers.', 'A customer, Hoch und Sohn, bought because of the reseller and not the product.', 'The contract with Baukern ends in March 2027 and is being renegotiated.'], ['juniper/expert-1', 'juniper/reference-2', 'own-oaklume/board-2']);
  ask('linnet-before-bid', 'ingrid', 'What do we still have to settle about Pellowick Robotics before we can sign, and what have we learned about each point?',
    ['Who owns the camera patents: they were filed in the name of the founder, Haruto Senda, and a transfer is only being prepared.', 'A second supplier for the main sensor: a customer was told that a spare one takes eleven weeks.'], ['linnet/minutes-final', 'linnet/room-4.1', 'linnet/reference-2']);
  ask('licence', 'kofi', 'Does the lending licence that Ledgerfen says it has fit with what we were told last year about how long one takes?',
    ['An expert told us in 2025 that a licence takes about 18 months.', 'The company, then Tallowmere Ledger, had no licence in October 2025.', 'It says it has one in September 2026, less than a year later, which is faster than the expert said and worth checking.'], ['cobalt/expert-1', 'cobalt/minutes-final', 'marlin/teaser', 'marlin/renamed']);
  ask('add-back-pattern', 'devraj', 'Looking at all our deals, what kinds of EBITDA adjustment do our accountants keep refusing?',
    ['Gains that have not happened yet, such as the unsigned reagent contract at Veridane, the price rises not yet charged at Brasswick or the unsigned order at Pellowick.', 'Costs that will go on, such as the free months at Tallowmere, the staff at Veridane or the yearly development work at Oaklume.'], ['falcon/earnings', 'ember/earnings', 'linnet/earnings', 'cobalt/earnings', 'juniper/earnings']);
  ask('skerry-signs', 'greta', 'Skerrymore broke its loan limit at the end of March 2026. Which signs did we have before that?',
    ['Revenue had been below budget month after month.', 'The ship Solveig had been out of service for ten weeks.'], ['skerry/pack-2025-12', 'skerry/pack-2026-02', 'skerry/waiver']);
  ask('fennimore-plan', 'devraj', 'How is Fennimore Cold Chain doing against what we wanted from it when we bought it?',
    ['The solar panels at Long An came on time.', 'A second customer above 10% of revenue was not found; the second largest is at 7%.', 'The Can Tho warehouse costs US$8.9m instead of US$7.2m.', 'Only two of five warehouses are recorded as insured at replacement value.'], ['slate/promise-1', 'slate/promise-2', 'own-fennimore/board-1', 'own-fennimore/board-2']);
  ask('cedar-again', 'owen', 'Cedarvane will probably ask us for more money. What has happened there in the past year that we should weigh?',
    ['One of the two key persons, Wen Jiahui, left in March 2026 and Farah Iskandar replaced her.', 'The value fell in the first two quarters of 2026.', 'The audit took US$2.3m off the value at the end of 2025.', 'The listing of Lotus Bay Hospitals was put off to 2027.'], ['cedar/event-1', 'cedar/letter-3', 'cedar/letter-4', 'cedar/audited', 'cedar/annual-meeting']);
  ask('adisti', 'yasmin', 'I am meeting Adisti Wulandari next week. What does she believe about why we said no last time, and what should I be careful with?',
    ['She was told that the round was too early for our fund.', 'The actual reasons were the loss of 4% of shops a month and the lending without a licence.', 'The new papers again add back the free months given to new shops, which our accountants refused last time.'], ['cobalt/pass-founder', 'cobalt/pass-internal', 'marlin/adviser', 'marlin/renamed', 'cobalt/earnings']);
  ask('physio-prices', 'clara', 'Caldermoor Clinics went for more than we bid. Do we know enough to say whether we were too careful?',
    ['We offered US$48m to US$55m and Physiora paid US$66.0m.', 'We did not raise our bid because insurers are cutting what they pay per visit.', 'We share in the outcome through Fairlight Healthcare Partners II, which holds Physiora.'], ['thistle/first-bid', 'thistle/pass-internal', 'fairlie/event-1']);
  ask('dorrance-year', 'hana', 'Should we give Dorrance Ventures VI the extra year it asks for? Collect what speaks for and against it.',
    ['Nearly all the value sits in one company, Oort Compute.', 'The fund missed its promise to pay back the full money invested by the end of 2025.', 'The fee falls to 1.0% in the extra year.', 'Our own view is to agree only with the lower fee.', 'An answer is due by 18 December 2026.'], ['dorset/event-1', 'dorset/review', 'dorset/annual-meeting']);
}
