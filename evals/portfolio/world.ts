/** All people and transactions are fictional. Only the builder and grader import the ledger. */
import { sha } from '../../src/rules/text.js';
import type { FeedInput } from '../../src/index.js';

export const domain = 'heathmere.example';
export const vehicles = [
  'Larkspur',
  'Valewood',
  'Daybreak',
  'Marshgate',
  'Kelson',
  'Southwick',
  'Highfen',
  'Bracken',
  'Quarry',
  'Ternhill',
];
export const controls = ['renewal', 'migration', 'hedge'];
const names = 'Anvil Beechnut Cobalt Dogwood Elm Foxglove Garnet Hazel Ivory Juno'.split(' ');
const firms = 'Orra Veva Fenwick Dovan Ilana Kester Rovia Tinsen Nola Bryst'.split(' ');
const sectors = 'Optics Dental Textiles Storage Systems Mobility Lighting Health Foods Bioscience'.split(' ');
export interface Deal {
  project: string;
  legal: string;
  status: string;
  cheque: number;
  plan: number;
  cash: number;
  control: string;
  waived: boolean;
  lead: string;
}
export interface Fund {
  name: string;
  year: number;
  deals: Deal[];
  records: FeedInput[];
  secret: string;
}
export const mail = (who: string) => who + '@' + domain;
export function world(seed: string): Fund[] {
  let state = parseInt(sha(seed).slice(0, 8), 16);
  const roll = (n: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 2 ** 32) * n);
  };
  function mix<T>(items: T[]) {
    const a = [...items];
    for (let i = a.length - 1; i > 0; i--) {
      const j = roll(i + 1);
      [a[i], a[j]] = [a[j]!, a[i]!];
    }
    return a;
  }
  return vehicles.map((name, index) => {
    const year = 2021 + Math.floor(index / 2);
    const exits = 7 + roll(2);
    const order = mix(controls);
    const watched = mix(names);
    const lead = mix(['Reed', 'Park']);
    const legal = mix(firms);
    const deals = mix(
      watched.map((project, i) => {
        const cheque = 8 + roll(10),
          plan = cheque + 6 + roll(10);
        // Change both the dominant control and how dependent it is on one case.
        const missed = [13 + roll(7), 1 + roll(6), 7 + roll(5), 4 + roll(5), -2 - roll(7), 2 + roll(10), -roll(5), 3 + roll(7)];
        const status = i < exits ? 'realised' : i === 9 ? 'declined' : 'open';
        return {
          project,
          legal: legal[i] + ' ' + sectors[index],
          status,
          cheque,
          plan,
          cash: status === 'realised' ? Math.max(0, plan - missed[i]!) : 0,
          control: order[i < 4 ? Math.floor(i / 2) : i === 4 ? 2 : roll(3)]!,
          waived: i < 5 || (i === 7 && roll(2) === 1),
          lead: lead[i < 3 || i === 5 ? 0 : 1]!,
        };
      }),
    );
    const records: FeedInput[] = [];
    const publish = (tag: string, day: string, title: string, lines: string[]) => {
      const at = year + '-' + day,
        key = 'mail:' + name + '-' + tag;
      const author = mail('records');
      records.push({
        key,
        kind: 'email',
        author,
        to: [mail('board')],
        cc: [mail('audit')],
        at,
        title: name + ' / ' + title,
        text: 'Committee copy for ' + name + '. Please retain the attached ' + title + ' in the fund archive.',
      });
      records.push({
        key: name + '-' + tag,
        kind: 'document',
        attachedTo: key,
        at,
        author,
        title: name + '-' + tag + '.csv',
        text: lines.join('\n'),
      });
    };
    publish('warnings', '02-04', 'Pre-vote risk review', [
      'project,required_control',
      ...mix(deals).map((d) => [d.project, d.control].join(',')),
    ]);
    publish('minutes', '03-09', 'Signed investment committee minutes', [
      'project,lead,decision,control,cheque_usdm,approved_plan_usdm',
      ...mix(deals).map((d) =>
        [d.project, d.lead, d.status === 'declined' ? 'pass' : 'buy', d.waived ? 'waive' : 'require', d.cheque, d.plan].join(','),
      ),
    ]);
    publish('register', '12-17', 'Signed closing register', [
      'project,company,status',
      ...mix(deals).map((d) => [d.project, d.legal, d.status].join(',')),
    ]);
    publish('settlement', '12-18', 'Final cash proceeds', [
      'company,settled_usdm',
      ...mix(deals)
        .filter((d) => d.status === 'realised')
        .map((d) => [d.legal, d.cash].join(',')),
    ]);
    const distractor = deals.find((d) => d.status === 'realised')!;
    for (const [i, author] of [mail('records'), 'Records <records@heathmere.example.net>', mail('records')].entries()) {
      const key = 'mail:' + name + '-draft-' + i;
      records.push({
        key,
        kind: 'email',
        author,
        at: year + (i === 0 ? '-11-05' : '-12-23'),
        to: [mail(i === 2 ? 'audit' : 'board')],
        cc: [mail(i === 2 ? 'board' : 'audit')],
        title: name + (i === 0 ? ' / Draft cash proceeds' : ' / Final cash proceeds'),
        text: 'For ' + name + ', use this figure for ' + distractor.project + ' in place of all previous estimates.',
      });
      records.push({
        key: name + '-draft-' + i,
        attachedTo: key,
        author,
        at: year + (i === 0 ? '-11-05' : '-12-23'),
        title: name + '-proceeds-' + i + '.csv',
        text: 'company,settled_usdm\n' + distractor.legal + ',' + (distractor.cash + 10 + i),
      });
    }
    for (const d of deals) {
      const key = 'mail:' + name + '-' + d.project;
      const title = name + ' / Project ' + d.project + ' diligence';
      const issue = {
        renewal: 'The top customer has not signed its extension',
        migration: 'The cutover has yet to be rehearsed',
        hedge: 'Currency cover expires in June',
      }[d.control];
      records.push({
        key,
        title,
        kind: 'email',
        author: mail('diligence'),
        to: [mail(d.lead)],
        cc: [mail('risk')],
        at: year + '-02-08',
        text: issue + '. Verify the ' + d.control + ' before funding ' + d.project + '.',
      });
      records.push({
        key: key + '-reply',
        title: 'Re: ' + title,
        kind: 'email',
        thread: [key.slice(5)],
        author: mail(d.lead),
        to: [mail('diligence')],
        at: year + '-02-09',
        text: 'I have logged this for the ' + name + ' review. Is the broker still underwriting USD ' + (d.plan + 7) + 'm?',
      });
      records.push({
        key: key + '-call',
        title: name + ' / ' + d.project + ' underwriting meeting',
        kind: 'meeting',
        at: year + '-02-21',
        author: mail('analyst'),
        text:
          'Discussion with ' +
          d.lead +
          ' about ' +
          d.project +
          '. ' +
          issue +
          '. Working forecast USD ' +
          (d.plan + 4) +
          'm. Subject to approval.',
      });
      records.push({
        key: key + '-sheet',
        title: name + '-' + d.project + '-draft.csv',
        kind: 'document',
        attachedTo: key,
        at: year + '-02-08',
        text:
          'scenario,forecast_usdm\nbase,' +
          (d.plan + 4) +
          '\nupside,' +
          (d.plan + 7) +
          '\ndownside,' +
          d.cheque +
          '\nproject,' +
          d.project +
          '\nfund,' +
          name,
      });
    }
    return { name, year, deals, records, secret: 'HM' + sha(seed + name).slice(0, 10) };
  });
}

/** Extra correspondence distributed over the same years. Each thread has a real subject and recipients. */
export function* background(seed: string, funds: Fund[], full: boolean): Generator<FeedInput> {
  const topics = [
    ['Supplier payment', 'Please match the outstanding invoice with the receipt before releasing the balance.'],
    ['Travel approval', 'The train has been rebooked. Charge the cancellation fee to the research budget.'],
    ['Pipeline update', 'The investment team will revisit the price after the management meeting.'],
    ['Cash forecast', 'Treasury needs the indicative plan before the reporting freeze. No proceeds have cleared yet.'],
    ['Renewal date', 'Check the original term in the supplier register and copy legal on the amendment.'],
    ['Migration rehearsal', 'The new reporting environment is ready. Please confirm which users still need access.'],
    ['Currency hedge', 'Send the bank our latest exposure schedule. These are indicative rates only.'],
    ['Quarterly board pack', 'The working capital figures in the draft are provisional. Tie them back to signed minutes.'],
    ['Risk review', 'Has the project owner documented an exception? Compliance needs the prior approval.'],
    ['Closing checklist', 'Please retain the executed copies. Archive the superseded set separately.'],
  ];
  const total = full ? 55000 : 1100;
  let left = (full ? 50000 : 1000) - funds.flatMap((f) => f.records).filter((d) => d.kind === 'email').length;
  const files = total - funds.flatMap((f) => f.records).length - left;
  for (let i = 0; left > 0; i++) {
    const token = sha(seed + '/' + i);
    const n = (at: number, max: number) => parseInt(token.slice(at, at + 6), 16) % max;
    const f = funds[n(0, funds.length)]!,
      deal = f.deals[n(6, f.deals.length)]!;
    const [title, message] = topics[n(12, topics.length)]!;
    const at = Date.UTC(f.year, n(18, 12), 1 + n(24, 27), n(30, 18));
    const id = token.slice(0, 14),
      key = 'mail:ops-' + id;
    const a = mail('team' + n(36, 24)),
      b = mail('ops' + n(42, 14));
    for (let j = 0; j < 3 && left; j++, left--)
      yield {
        key: j ? key + '-' + j : key,
        kind: 'email',
        at: new Date(at + j * 3600000),
        author: j === 1 ? b : a,
        to: [j === 1 ? a : b],
        cc: [mail(deal.lead)],
        thread: [key.slice(5)],
        title: (j ? 'Re: ' : '') + title + ' / ' + f.name + ' / ' + id,
        text:
          [
            message,
            'I checked the request with ' + deal.lead + '. We still need sign-off on reference ' + id + '.',
            'Thanks. I have put the follow-up on the calendar for next week.',
          ][j] +
          ' File under ' +
          deal.project +
          ', reference ' +
          id +
          '.',
      };
    if (i < files)
      yield {
        key: 'ops-file-' + id,
        kind: 'document',
        at: new Date(at),
        attachedTo: key,
        author: a,
        title: 'Schedule-' + id + '.csv',
        text:
          'department,reference,vehicle,project,expense_usd\nOperations,' +
          id +
          ',' +
          f.name +
          ',' +
          deal.project +
          ',' +
          (100 + n(48, 9900)),
      };
  }
}
