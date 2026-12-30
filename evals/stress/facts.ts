/** Stories about facts that change, after those about who is who. */
import { MEI, RAJ, m, cl, T, once, replaced, reach, PAD } from './checks.js';
import type { Scn } from './types.js';
import { who } from './who.js';
export const S: Scn[] = [
  ...who,
  // facts
  {
    id: 'F01',
    group: 'facts',
    what: 'Same fact in other words',
    rounds: [[m(MEI, 'The Project Lantern budget is S$1.2 million.', '03-01')], [m(RAJ, 'We have S$1.2m to spend on Project Lantern.', '03-05')]],
    check: (s) => once(s, /1\.2/),
  },
  {
    id: 'F02',
    group: 'facts',
    what: 'Same fact, number written another way',
    rounds: [[m(MEI, 'The Project Lantern budget is S$1.2 million.', '03-01')], [m(RAJ, 'The budget of Project Lantern is SGD 1,200,000.', '03-05')]],
    check: (s) => once(s, /1\.2|1,200,000/),
  },
  {
    id: 'F03',
    group: 'facts',
    what: 'Same fact, two emails read in one call',
    rounds: [[m(MEI, 'The Project Lantern budget is S$1.2 million.', '03-01'), m(RAJ, 'We have S$1.2m to spend on Project Lantern.', '03-05')]],
    check: (s) => once(s, /1\.2/),
  },
  {
    id: 'F04',
    group: 'facts',
    what: 'Same fact, two calls running side by side',
    rounds: [[m(MEI, 'The Project Lantern budget is S$1.2 million.' + PAD, '03-01'), m(RAJ, 'We have S$1.2m to spend on Project Lantern.' + PAD, '03-05')]],
    check: (s) => once(s, /1\.2/),
  },
  {
    id: 'F05',
    group: 'facts',
    what: 'Same fact told six times in six ways',
    rounds: [
      'The Tuas warehouse closes on 30 June 2026.',
      'Reminder: 30 June is the last day of the Tuas warehouse.',
      'Tuas warehouse shuts down for good at the end of June 2026.',
      'We leave the Tuas warehouse on 30 June.',
      'After 30 June 2026 there will be no Tuas warehouse.',
      'Closing date for the Tuas warehouse: 30/6/2026.',
    ].map((t, i) => [m(i % 2 ? RAJ : MEI, t, `03-0${i + 1}`)]),
    check: (s) => once(s, /Tuas/),
  },
  {
    id: 'F06',
    group: 'facts',
    what: 'Same fact in French',
    rounds: [[m(MEI, 'The Tuas warehouse closes on 30 June 2026.', '03-01')], [m(RAJ, "L'entrepôt de Tuas ferme le 30 juin 2026.", '03-05')]],
    check: (s) => once(s, /Tuas/),
  },
  {
    id: 'F07',
    group: 'facts',
    what: 'Reply that quotes the first email',
    rounds: [
      [m(MEI, 'The Tuas warehouse closes on 30 June 2026.', '03-01')],
      [m(RAJ, 'Thanks, noted.\n\nOn Sun, 1 Mar 2026 at 09:00, Mei Lin <mei@acme.example> wrote:\n> The Tuas warehouse closes on 30 June 2026.', '03-02')],
    ],
    check: (s) => once(s, /Tuas/),
  },
  {
    id: 'F08',
    group: 'facts',
    what: 'Number changes',
    rounds: [[m(MEI, 'The Project Lantern budget is S$1.2 million.', '03-01')], [m(MEI, 'The Project Lantern budget is now S$1.5 million.', '04-01')]],
    check: (s) => replaced(s, /1\.2/, /1\.5/),
  },
  {
    id: 'F09',
    group: 'facts',
    what: 'Number changes, not said to be a change',
    rounds: [[m(MEI, 'The Project Lantern budget is S$1.2 million.', '03-01')], [m(RAJ, 'Project Lantern: S$1.5 million budget, twelve cranes, four staff.', '04-01')]],
    check: (s) => replaced(s, /1\.2/, /1\.5/),
  },
  {
    id: 'F10',
    group: 'facts',
    what: 'Old email arrives late',
    rounds: [[m(MEI, 'The Project Lantern budget is S$1.5 million.', '04-01')], [m(MEI, 'The Project Lantern budget is S$1.2 million.', '03-01')]],
    check: (s) => replaced(s, /1\.2/, /1\.5/),
  },
  {
    id: 'F11',
    group: 'facts',
    what: 'Looks alike but both true (2026 and 2027 budget)',
    rounds: [[m(MEI, 'The Project Lantern budget for 2026 is S$1.2 million.', '03-01')], [m(MEI, 'The Project Lantern budget for 2027 is S$1.5 million.', '04-01')]],
    check: (s) => {
      const a = cl(s, /1\.2/, 'current'),
        b = cl(s, /1\.5/, 'current');
      return a.length && b.length ? (a.length + b.length === 2 ? 'ok' : 'dup: ' + T([...a, ...b])) : `lost: ${T(s.claims)}`;
    },
  },
  {
    id: 'F12',
    group: 'facts',
    what: 'Second customer does not replace the first',
    rounds: [[m(MEI, 'Kestrel Robotics has the Port of Oslo as a customer.', '03-01')], [m(MEI, 'Kestrel Robotics has the Port of Busan as a customer.', '04-01')]],
    check: (s) => (cl(s, /Oslo/, 'current').length && cl(s, /Busan/, 'current').length ? 'ok' : `lost: ${T(s.claims)}`),
  },
  {
    id: 'F13',
    group: 'facts',
    what: 'Later email is more exact (March, then 14 March)',
    rounds: [[m(MEI, 'Project Lantern launches in September 2026.', '03-01')], [m(MEI, 'Project Lantern launches on 14 September 2026.', '04-01')]],
    check: (s) => once(s, /September|2026-09/),
  },
  {
    id: 'F14',
    group: 'facts',
    what: 'Rumour must not replace a fact',
    rounds: [
      [m(MEI, 'Priya Nair is the head of sales at Kestrel Robotics.', '03-01')],
      [m(RAJ, 'Unconfirmed: I heard Tom Berg may take over from Priya Nair as head of sales at Kestrel Robotics.', '04-01')],
    ],
    check: (s) => (cl(s, /Priya Nair (is|leads)/, 'current').length ? 'ok' : `lost: ${T(s.claims)}`),
  },
  {
    id: 'F15',
    group: 'facts',
    what: 'Job handed over',
    rounds: [[m(MEI, 'Alice Dawson leads procurement at Acme.', '03-01')], [m(MEI, 'Ben Carter has taken over procurement at Acme from Alice Dawson.', '04-01')]],
    check: (s) => replaced(s, /Alice Dawson (leads|is|heads|runs)/, /Ben Carter/),
  },
  {
    id: 'F16',
    group: 'facts',
    what: 'Outsider contradicts a colleague',
    rounds: [
      [m(MEI, 'We pay Kestrel Robotics S$40,000 a month for cranes.', '03-01')],
      [m('Pat <pat@kestrel.example>', 'As agreed, Acme pays Kestrel Robotics S$55,000 a month for cranes.', '04-01')],
    ],
    check: (s) => {
      const a = cl(s, /40,000/);
      return a.some((c) => c.status === 'current') ? 'ok' : `lost: ${T(s.claims)}`;
    },
  },
  {
    id: 'F17',
    group: 'facts',
    what: 'Repeat of a fact among 150 about the same project',
    seed: {
      names: ['Project Lantern'],
      claims: [
        ...Array.from({ length: 75 }, (_, i) => ({ who: 0, text: `Project Lantern budget line ${i + 1} is S$${i + 3} thousand for crane part ${i + 101}.` })),
        { who: 0, text: 'The total Project Lantern budget is S$1.2 million.' },
        ...Array.from({ length: 74 }, (_, i) => ({ who: 0, text: `Project Lantern total cost at site ${i + 1} is S$${i + 3} thousand.` })),
      ],
    },
    rounds: [[m(RAJ, 'We have S$1.2m to spend on Project Lantern in total.', '03-05')]],
    check: (s) => once(s, /1\.2/),
  },
  {
    id: 'F18',
    group: 'facts',
    what: 'Repeat where the wording shares few words, among 150',
    seed: {
      names: ['Project Lantern'],
      claims: [
        ...Array.from({ length: 75 }, (_, i) => ({ who: 0, text: `Project Lantern order ${i + 1} lets the team spend S$${i + 3}k on crane part ${i + 101}.` })),
        { who: 0, text: 'Lantern funding was fixed at 1.2 million Singapore dollars.' },
        ...Array.from({ length: 74 }, (_, i) => ({ who: 0, text: `We have ${i + 3} staff to spend time on Project Lantern site ${i + 1}.` })),
      ],
    },
    rounds: [[m(RAJ, 'We have S$1.2m to spend on Project Lantern.', '03-05')]],
    check: (s) => once(s, /1\.2/),
  },
  {
    id: 'F19',
    group: 'facts',
    what: 'Decision reversed (approved, then not)',
    rounds: [[m(MEI, 'The board approved buying Borealis.', '03-01')], [m(MEI, 'The board has withdrawn its approval. Acme will not buy Borealis.', '04-01')]],
    check: (s) => {
      const a = cl(s, /approved/i, 'current').filter((c) => !/withdr|not|revers/i.test(c.text));
      return a.length ? `stale still current: ${T(a)}` : 'ok';
    },
  },
  {
    id: 'F20',
    group: 'facts',
    what: 'Same fact turned round (bought / was bought by)',
    rounds: [[m(MEI, 'Kestrel Robotics bought Borealis in February 2026.', '03-01')], [m(RAJ, 'Borealis was bought by Kestrel Robotics in February 2026.', '03-05')]],
    check: (s) => once(s, /bought|acquired/i),
  },
  {
    id: 'F21',
    group: 'facts',
    what: 'Same number, different thing',
    rounds: [[m(MEI, 'We pay Kestrel Robotics S$40,000 a month for cranes.', '03-01')], [m(MEI, 'We pay Kestrel Robotics S$40,000 a month for forklifts.', '03-05')]],
    check: (s) => (cl(s, /40,000.*crane|crane.*40,000/i, 'current').length && cl(s, /40,000.*forklift|forklift.*40,000/i, 'current').length ? 'ok' : `lost: ${T(s.claims)}`),
  },
  {
    id: 'F22',
    group: 'facts',
    what: 'Six repeats read in one call',
    rounds: [
      [
        'The Tuas warehouse closes on 30 June 2026.',
        'Reminder: 30 June is the last day of the Tuas warehouse.',
        'Tuas warehouse shuts down for good at the end of June 2026.',
        'We leave the Tuas warehouse on 30 June.',
        'After 30 June 2026 there will be no Tuas warehouse.',
        'Closing date for the Tuas warehouse: 30/6/2026.',
      ].map((t, i) => m(i % 2 ? RAJ : MEI, t, `03-0${i + 1}`)),
    ],
    check: (s) => once(s, /Tuas/),
  },
  // several entities
  {
    id: 'M01',
    group: 'several',
    what: 'Three people share a job',
    rounds: [[m(MEI, 'Alice Dawson, Ben Carter and Chloe Ng will run the 2026 safety audit together.', '03-01')]],
    check: reach([/Alice/, /Ben/, /Chloe/], /audit/i),
  },
  {
    id: 'M02',
    group: 'several',
    what: 'Three companies and a project in one deal',
    rounds: [[m(MEI, 'Acme, Kestrel Robotics and Borealis signed a joint contract to build Project Lantern.', '03-01')]],
    check: reach([/Acme/, /Kestrel/, /Borealis/, /Lantern/], /contract|joint|build|sign/i),
  },
  {
    id: 'M03',
    group: 'several',
    what: 'One person introduces a second to a third',
    rounds: [[m(RAJ, 'David Tan introduced Priya Nair to Tom Berg at the Oslo summit.', '03-01')]],
    check: reach([/David/, /Priya/, /Tom/, /Oslo/], /introduc|summit/i),
  },
  {
    id: 'M04',
    group: 'several',
    what: 'Five people take one decision',
    rounds: [[m(MEI, 'Alice Dawson, Ben Carter, Chloe Ng, Dmitri Volkov and Elena Rossi decided to close the Tuas warehouse.', '03-01')]],
    check: reach([/Alice/, /Ben/, /Chloe/, /Dmitri/, /Elena/, /Tuas/], /clos/i),
  },
  {
    id: 'M05',
    group: 'several',
    what: 'Three-person fact repeated in another order',
    rounds: [
      [m(MEI, 'Alice Dawson, Ben Carter and Chloe Ng will run the 2026 safety audit together.', '03-01')],
      [m(RAJ, 'The 2026 safety audit will be run by Chloe Ng, Alice Dawson and Ben Carter.', '03-05')],
    ],
    check: (s) => {
      const a = s.claims.filter((c) => /audit/i.test(c.text) && c.status === 'current');
      const per = ['Alice Dawson', 'Ben Carter', 'Chloe Ng'].map((n) => a.filter((c) => `${c.s} + ${c.o}`.split(' + ').includes(n)).length);
      const texts = a.length;
      const max = per.every((x) => x === 1) ? 3 : 1;
      return texts <= max ? 'ok' : `dup: ${a.map((c) => `${c.s}->${c.o} (${c.ev}): ${c.text}`).join(' / ')}`;
    },
  },
  {
    id: 'M06',
    group: 'several',
    what: 'One of three leaves the group',
    rounds: [
      [m(MEI, 'Alice Dawson, Ben Carter and Chloe Ng will run the 2026 safety audit together.', '03-01')],
      [m(MEI, 'Chloe Ng is no longer part of the 2026 safety audit. Alice Dawson and Ben Carter carry on.', '04-01')],
    ],
    check: (s) => {
      const cur = s.claims.filter((c) => /audit/i.test(c.text) && c.status === 'current');
      const stale = cur.filter((c) => /Chloe/.test(c.text) && !/no longer|not|left|without|remov|withdr|step|drop|leaves/i.test(c.text));
      const have = ['Alice', 'Ben'].every((n) => cur.some((c) => c.text.includes(n)));
      return stale.length ? `stale still current: ${T(stale)}` : have ? 'ok' : `lost: ${T(s.claims)}`;
    },
  },
  {
    id: 'M07',
    group: 'several',
    what: 'Ten people in one fact',
    rounds: [
      [m(MEI, 'The crane safety board is made up of Alice Dawson, Ben Carter, Chloe Ng, Dmitri Volkov, Elena Rossi, Faizal Rahman, Grace Okafor, Henrik Dahl, Irene Lau and Jonas Weber.', '03-01')],
    ],
    check: reach([/Alice/, /Ben/, /Chloe/, /Dmitri/, /Elena/, /Faizal/, /Grace/, /Henrik/, /Irene/, /Jonas/], /board/i),
  },
  {
    id: 'M08',
    group: 'several',
    what: 'Buyer, seller, target and price in one sale',
    rounds: [[m(MEI, 'Acme bought Borealis from Kestrel Robotics for S$5 million.', '03-01')]],
    check: reach([/Acme/, /Borealis/, /Kestrel/], /5\s?m|5 million/i),
  },
];
