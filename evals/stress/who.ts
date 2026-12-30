/** Stories about who is who: people and organisations. */
import { MEI, RAJ, m, ppl, orgs, show, askedMerge, count, T, twoD } from './checks.js';
import type { Scn } from './types.js';
export const who: Scn[] = [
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
];
