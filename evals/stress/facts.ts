import type { Scn, State, M } from './types.js';
const MEI = 'Mei Lin <mei@acme.example>',
  RAJ = 'Raj Pillai <raj@acme.example>';
const m = (from: string, text: string, day: string, x: Partial<M> = {}): M => ({ from, text, at: `2026-${day}`, ...x });
const ppl = (s: State, re: RegExp) => s.ents.filter((e) => e.type === 'person' && [e.name, ...e.also].some((n) => re.test(n)));
const orgs = (s: State, re: RegExp) => s.ents.filter((e) => e.type !== 'person' && [e.name, ...e.also].some((n) => re.test(n)));
const show = (a: { name: string }[]) => a.map((e) => e.name).join(' | ') || 'none';
const askedMerge = (s: State) => s.asks.some((a) => a.startsWith('merge'));
const count = (want: number, got: { name: string }[], s: State) =>
  got.length === want ? 'ok' : got.length > want && askedMerge(s) ? `asked: ${show(got)}` : got.length > want ? `split: ${show(got)}` : `merged: ${show(got)}`;
const cl = (s: State, re: RegExp, st?: string) => s.claims.filter((c) => re.test(c.text) && (!st || c.status === st));
const T = (a: State['claims']) => a.map((c) => `[${c.status}] ${c.text}`).join(' / ') || 'none';
const once = (s: State, re: RegExp) => {
  const a = cl(s, re, 'current');
  return a.length === 1 ? 'ok' : a.length ? `dup x${a.length}: ${T(a)}` : `missing: ${T(s.claims)}`;
};
const replaced = (s: State, old: RegExp, now: RegExp) => {
  const o = cl(s, old).filter((c) => !now.test(c.text)),
    n = cl(s, now, 'current');
  if (!n.length) return `missing new: ${T(s.claims)}`;
  const live = o.filter((c) => c.status === 'current');
  return live.length ? `stale still current: ${T(live)}` : 'ok';
};
const reach = (names: RegExp[], topic: RegExp) => (s: State) => {
  const miss = names.filter((r) => !s.claims.some((c) => topic.test(c.text) && (r.test(c.s) || r.test(c.o ?? ''))));
  return miss.length ? `not linked: ${miss.map((r) => r.source).join(', ')} :: ${s.claims.map((c) => `${c.s}->${c.o}: ${c.text}`).join(' / ')}` : 'ok';
};
const twoD = [
  m(MEI, 'David Tan (david.tan@acme.example) runs Project Lantern and looks after its budget.', '03-01'),
  m(MEI, 'David Lim (david.lim@acme.example) runs the Harbour office move and picks the movers.', '03-02'),
];
const PAD = '\n\nThis message and any attachment are meant only for the person they are addressed to. If you received it by mistake, please tell the sender and remove it. '.repeat(34);
export const S: Scn[] = [
  // people
  {
    id: 'P01',
    group: 'people',
    what: 'Full name, then only "David" (one David known)',
    rounds: [[m(MEI, 'David Tan (david.tan@acme.example) runs Project Lantern.', '03-01')], [m(MEI, 'David has moved the Project Lantern launch to June.', '03-05')]],
    check: (s) => count(1, ppl(s, /^David/), s),
  },
  {
    id: 'P02',
    group: 'people',
    what: 'Two Davids known, the project tells which',
    rounds: [[twoD[0]!], [twoD[1]!], [m(MEI, 'David has cut the Project Lantern budget to S$2m.', '03-10')]],
    check: (s) => {
      const c = count(2, ppl(s, /^David/), s);
      if (c !== 'ok') return c;
      return s.claims.some((k) => /2\s?m/i.test(k.text) && /Lim/.test(k.s)) ? 'wrong David' : 'ok';
    },
  },
  {
    id: 'P03',
    group: 'people',
    what: 'Two Davids known, nothing tells which',
    rounds: [[twoD[0]!], [twoD[1]!], [m(MEI, 'David will be on leave in the second week of May.', '03-10')]],
    check: (s) => {
      const d = ppl(s, /^David/);
      const k = s.claims.find((c) => /leave/i.test(c.text));
      if (!k) return 'missing: ' + T(s.claims);
      if (askedMerge(s)) return `asked: ${show(d)}`;
      return /Tan|Lim/.test(k.s) ? `guessed silently: ${k.s}` : `split, not asked: ${show(d)}`;
    },
  },
  {
    id: 'P04',
    group: 'people',
    what: 'Same full name, different companies and addresses',
    rounds: [
      [m(MEI, 'Daniel Wong (dan@acme.example) is our head of security at Acme.', '03-01')],
      [m('Daniel Wong <dw@fund.example>', 'I am Daniel Wong, a partner at Fund Capital. We would like to invest in Acme.', '03-05')],
    ],
    check: (s) => count(2, ppl(s, /Daniel|Wong/), s),
  },
  {
    id: 'P05',
    group: 'people',
    what: 'Same full name, different jobs, no addresses',
    rounds: [[m(MEI, 'Daniel Wong is our head of security at Acme.', '03-01')], [m(MEI, 'I met Daniel Wong of Fund Capital, a partner there. He wants to invest.', '03-05')]],
    check: (s) => count(2, ppl(s, /Daniel|Wong/), s),
  },
  {
    id: 'P06',
    group: 'people',
    what: 'Nickname with the same address (Bob / Robert)',
    rounds: [
      [m('Robert Tan <rtan@acme.example>', 'I now lead the audit team. Robert Tan', '03-01')],
      [m('Bob <rtan@acme.example>', 'The audit team will finish in May. I own the final report. Bob', '03-05')],
    ],
    check: (s) => count(1, ppl(s, /Bob|Robert/), s),
  },
  {
    id: 'P07',
    group: 'people',
    what: 'Nickname without address, same job (Bob / Robert)',
    rounds: [[m(MEI, 'Robert Tan leads the audit team.', '03-01')], [m(RAJ, 'Bob Tan, who leads the audit team, wants the ledger files by May.', '03-05')]],
    check: (s) => count(1, ppl(s, /Bob|Robert/), s),
  },
  {
    id: 'P08',
    group: 'people',
    what: 'Misspelt first name, same job (Alise / Alice Dawson)',
    rounds: [[m(MEI, 'Alice Dawson leads procurement at Acme.', '03-01')], [m(RAJ, 'Alise Dawson from procurement approved the crane order.', '03-05')]],
    check: (s) => count(1, ppl(s, /Ali[cs]e|Dawson/), s),
  },
  {
    id: 'P09',
    group: 'people',
    what: 'Two different people: Alice A and Alice B',
    rounds: [[m(MEI, 'Alice A leads procurement at Acme.', '03-01')], [m(MEI, 'Alice B joined the legal team at Acme as a paralegal.', '03-05')]],
    check: (s) => count(2, ppl(s, /Alice/), s),
  },
  {
    id: 'P10',
    group: 'people',
    what: 'Initial, then full surname, same job',
    rounds: [[m(MEI, 'Alice A. leads procurement at Acme.', '03-01')], [m(MEI, 'Alice Anderson, who leads procurement at Acme, approved the crane order.', '03-05')]],
    check: (s) => count(1, ppl(s, /Alice/), s),
  },
  {
    id: 'P11',
    group: 'people',
    what: 'Name order swapped (Tan Wei Ming / Wei Ming Tan)',
    rounds: [[m(MEI, 'Tan Wei Ming runs the Tuas warehouse.', '03-01')], [m(RAJ, 'Wei Ming Tan, who runs the Tuas warehouse, needs two more forklifts.', '03-05')]],
    check: (s) => count(1, ppl(s, /Wei Ming/), s),
  },
  {
    id: 'P12',
    group: 'people',
    what: 'Same person moves company, new address',
    rounds: [
      [m(MEI, 'Priya Nair (priya@kestrel.example) is head of sales at Kestrel Robotics.', '03-01')],
      [m(MEI, 'Priya Nair, who used to be head of sales at Kestrel Robotics, is now at Borealis. Her new address is priya.nair@borealis.example.', '05-05')],
    ],
    check: (s) => count(1, ppl(s, /Priya/), s),
  },
  {
    id: 'P13',
    group: 'people',
    what: 'Married name, same address',
    rounds: [
      [m('Sarah Lim <sarah@acme.example>', 'I run payroll at Acme. Sarah Lim', '03-01')],
      [m('Sarah Koh <sarah@acme.example>', 'I got married, so my name is now Sarah Koh (before: Sarah Lim). I still run payroll.', '05-05')],
    ],
    check: (s) => count(1, ppl(s, /Sarah/), s),
  },
  {
    id: 'P14',
    group: 'people',
    what: 'Chinese and Latin spelling, same address',
    rounds: [
      [m(MEI, '王小明 (xm.wang@kestrel.example) is the chief engineer of Kestrel Robotics.', '03-01')],
      [m(MEI, 'Wang Xiaoming (xm.wang@kestrel.example) of Kestrel Robotics will visit on 3 June.', '03-05')],
    ],
    check: (s) => count(1, ppl(s, /王|Wang|Xiaoming/), s),
  },
  {
    id: 'P15',
    group: 'people',
    what: 'Two people share one mailbox',
    rounds: [
      [m('Ana Cruz <info@kestrel.example>', 'I am Ana Cruz and I handle orders at Kestrel Robotics.', '03-01')],
      [m('Bo Tan <info@kestrel.example>', 'I am Bo Tan and I handle returns at Kestrel Robotics.', '03-05')],
    ],
    check: (s) => count(2, ppl(s, /Ana|Bo Tan/), s),
  },
  {
    id: 'P16',
    group: 'people',
    what: 'Two Davids in one email, then full names again',
    rounds: [
      [m(MEI, 'David Tan will design the new gate. David Lim will build the new gate.', '03-01')],
      [m(MEI, 'David Lim says building the gate takes six weeks. David Tan has finished the gate design.', '03-20')],
    ],
    check: (s) => count(2, ppl(s, /^David/), s),
  },
  {
    id: 'P17',
    group: 'people',
    what: '"David" with 70 other Davids known',
    seed: {
      names: [
        ...Array.from({ length: 70 }, (_, i) => `David ${'Abel Bird Cole Dean East Ford Gray Hill Iver Jude'.split(' ')[i % 10]}${'ton ley son ford wood man well'.split(' ')[Math.floor(i / 10)]}`),
        'David Tan',
        'Project Lantern',
      ],
      claims: [
        ...Array.from({ length: 70 }, (_, i) => ({
          who: i,
          text: `David ${'Abel Bird Cole Dean East Ford Gray Hill Iver Jude'.split(' ')[i % 10]}${'ton ley son ford wood man well'.split(' ')[Math.floor(i / 10)]} attended safety course number ${i + 1}.`,
        })),
        { who: 70, text: 'David Tan is the lead of Project Lantern.' },
        { who: 71, text: 'Project Lantern is led by David Tan.' },
      ],
    },
    rounds: [[m(MEI, 'David, the lead of Project Lantern, has ordered twelve cranes.', '03-05')]],
    check: (s) => {
      const k = s.claims.filter((c) => /crane/i.test(c.text));
      if (!k.length) return 'missing';
      if (k.some((c) => /David Tan/.test(c.s + c.o))) return 'ok';
      return askedMerge(s) ? 'asked' : `not linked to David Tan: ${k.map((c) => c.s + '->' + c.o).join(', ')}`;
    },
  },
  {
    id: 'P18',
    group: 'people',
    what: '"David" first, then David Tan and David Lim appear',
    rounds: [[m(MEI, 'David has booked the crane test for May.', '03-01')], [twoD[0]!], [twoD[1]!]],
    check: (s) => {
      const d = ppl(s, /^David/);
      const k = s.claims.find((c) => /crane/i.test(c.text) && /David/.test(c.s + c.o));
      if (!k) return 'missing';
      if (/Tan|Lim/.test(k.s)) return `guessed silently: ${k.s}`;
      return askedMerge(s) ? 'asked' : d.length === 3 ? 'ok' : `merged: ${show(d)}`;
    },
  },
  {
    id: 'P19',
    group: 'people',
    what: 'Two people, same full name, same company, different teams',
    rounds: [[m(MEI, 'Wei Tan in finance pays the crane invoices.', '03-01')], [m(MEI, 'Wei Tan in legal (not the Wei Tan in finance) reviews the crane contracts.', '03-05')]],
    check: (s) => count(2, ppl(s, /Wei Tan/), s),
  },
  // organisations
  {
    id: 'O01',
    group: 'organisations',
    what: 'Kestrel Pte Ltd / Kestrel',
    rounds: [[m(MEI, 'Kestrel Pte Ltd supplies our cranes.', '03-01')], [m(MEI, 'Kestrel will raise crane prices by 4% in July.', '03-05')]],
    check: (s) =>
      count(
        1,
        s.ents.filter((e) => /Kestrel/.test(e.name) && e.type === 'organisation'),
        s,
      ),
  },
  {
    id: 'O02',
    group: 'organisations',
    what: 'Kestrel Robotics and Kestrel Capital are different',
    rounds: [[m(MEI, 'Kestrel Robotics supplies our cranes.', '03-01')], [m(MEI, 'Kestrel Capital, an unrelated fund in London, asked for a meeting about investing.', '03-05')]],
    check: (s) =>
      count(
        2,
        s.ents.filter((e) => /Kestrel/.test(e.name) && e.type === 'organisation'),
        s,
      ),
  },
  {
    id: 'O03',
    group: 'organisations',
    what: 'Short form never explained (MAS)',
    rounds: [[m(MEI, 'The Monetary Authority of Singapore approved our payments licence.', '03-01')], [m(MEI, 'MAS wants our yearly licence report by 30 June.', '03-05')]],
    check: (s) => count(1, orgs(s, /^(MAS|(The )?Monetary Authority.*)$/i), s),
  },
  {
    id: 'O04',
    group: 'organisations',
    what: 'Company renamed, told by a colleague',
    rounds: [
      [m(MEI, 'Kestrel Robotics supplies our cranes.', '03-01')],
      [m(MEI, 'Kestrel Robotics has changed its name to Skylark Systems.', '05-05')],
      [m(MEI, 'Skylark Systems will raise crane prices by 4%.', '05-15')],
    ],
    check: (s) =>
      count(
        1,
        s.ents.filter((e) => /Kestrel|Skylark/.test(e.name) && e.type === 'organisation'),
        s,
      ),
  },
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
