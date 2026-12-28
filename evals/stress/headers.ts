import type { Scn, State, M } from './types.js';
const MEI = 'Mei Lin <mei@acme.example>',
  DT = 'David Tan <david.tan@acme.example>',
  DL = 'David Lim <david.lim@acme.example>',
  PRI = 'Priya Nair <priya@acme.example>';
const m = (from: string, to: string[], text: string, day: string, x: Partial<M> = {}): M => ({ from, to, text, at: `2026-${day}`, ...x });
const T = (s: State) => s.claims.map((c) => `${c.s}->${c.o} [${c.status}]: ${c.text}`).join(' / ') || 'NO FACTS';
const on = (s: State, who: RegExp, topic: RegExp) => s.claims.some((c) => topic.test(c.text) && (who.test(c.s) || who.test(c.o ?? '')));
const has =
  (who: RegExp[], topic: RegExp, not: RegExp[] = []) =>
  (s: State) => {
    const miss = who.filter((w) => !on(s, w, topic)),
      bad = not.filter((w) => s.claims.some((c) => topic.test(c.text) && w.test(c.s)));
    return !miss.length && !bad.length ? 'ok' : `${miss.length ? `not linked ${miss.map((r) => r.source)}` : ''}${bad.length ? ` wrongly on ${bad.map((r) => r.source)}` : ''} :: ${T(s)}`;
  };
const ppl = (s: State, re: RegExp) => s.ents.filter((e) => e.type === 'person' && [e.name, ...e.also].some((n) => re.test(n)));
const intro = [m(MEI, [], 'David Tan (david.tan@acme.example) runs Project Lantern.', '03-01'), m(MEI, [], 'David Lim (david.lim@acme.example) runs the Harbour office move.', '03-02')];
export const S: Scn[] = [
  {
    id: 'E01',
    group: 'headers',
    what: '"Can you..." with the name only in To',
    rounds: [[m(MEI, [DT], 'Can you run the crane safety audit? It must be done by 30 June.', '03-01')]],
    check: has([/David Tan/], /audit/i),
  },
  {
    id: 'E02',
    group: 'headers',
    what: '"You are now..." with the name only in To',
    rounds: [[m(MEI, [DT], 'You are now the owner of the Project Lantern budget.', '03-01')]],
    check: has([/David Tan/], /budget/i),
  },
  {
    id: 'E03',
    group: 'headers',
    what: '"I will..." with the name only in From',
    rounds: [[m(MEI, [DT], 'I will take over procurement from 1 April.', '03-01')]],
    check: has([/Mei/], /procurement/i, [/David/]),
  },
  {
    id: 'E04',
    group: 'headers',
    what: '"You both..." with two people in To',
    rounds: [[m(MEI, [DT, PRI], 'You both own the crane contract review from today.', '03-01')]],
    check: has([/David Tan/, /Priya/], /contract/i),
  },
  {
    id: 'E05',
    group: 'headers',
    what: '"You..." to David, Priya only in Cc',
    rounds: [[m(MEI, [DT], 'You now own the crane contract review.', '03-01', { cc: [PRI] })]],
    check: has([/David Tan/], /contract/i, [/Priya/]),
  },
  {
    id: 'E06',
    group: 'headers',
    what: 'Two Davids known, body says "David", To shows which',
    rounds: [[intro[0]!], [intro[1]!], [m(MEI, [DL], 'David, please book the crane test for 5 May. You are the owner of it.', '03-10')]],
    check: (s) => {
      const c = has([/David Lim/], /crane test/i, [/David Tan/])(s);
      return c !== 'ok' ? c : ppl(s, /David/).length === 2 ? 'ok' : `split: ${ppl(s, /David/).map((e) => e.name)}`;
    },
  },
  {
    id: 'E07',
    group: 'headers',
    what: 'Two Davids known, body has no name at all',
    rounds: [[intro[0]!], [intro[1]!], [m(MEI, [DL], 'You are the owner of the crane test on 5 May.', '03-10')]],
    check: (s) => {
      const c = has([/David Lim/], /crane test/i, [/David Tan/])(s);
      return c !== 'ok' ? c : ppl(s, /David/).length === 2 ? 'ok' : `split: ${ppl(s, /David/).map((e) => e.name)}`;
    },
  },
  {
    id: 'E08',
    group: 'headers',
    what: 'To is only a known address, no name',
    rounds: [[intro[0]!], [m(MEI, ['david.tan@acme.example'], 'You are the owner of the crane test on 5 May.', '03-10')]],
    check: (s) => {
      const c = has([/David Tan/], /crane test/i)(s);
      return c !== 'ok' ? c : s.ents.filter((e) => e.type === 'person' && /david/i.test(e.name)).length === 1 ? 'ok' : 'split';
    },
  },
  {
    id: 'E09',
    group: 'headers',
    what: 'Request, then a one-line reply "Yes, I will"',
    rounds: [
      [m(MEI, [DT], 'Can you own the crane safety audit?', '03-01')],
      [m(DT, [MEI], 'Yes, I will do it.\n\nOn Sun, 1 Mar 2026 at 09:00, Mei Lin <mei@acme.example> wrote:\n> Can you own the crane safety audit?', '03-02')],
    ],
    check: has([/David Tan/], /audit/i),
  },
  {
    id: 'E10',
    group: 'headers',
    what: 'Same, but the reply does not quote the request',
    rounds: [[m(MEI, [DT], 'Can you own the crane safety audit?', '03-01', { title: 'Crane safety audit' })], [m(DT, [MEI], 'Yes, I will do it.', '03-02', { title: 'Re: Crane safety audit' })]],
    check: (s) =>
      s.claims.some((c) => /audit/i.test(c.text) && /David/.test(c.s + c.o) && /agree|accept|will|confirm|own/i.test(c.text) && !/ask|request/i.test(c.text)) ? 'ok' : `acceptance lost :: ${T(s)}`,
  },
  {
    id: 'E11',
    group: 'headers',
    what: '"We..." from a supplier; company only in signature',
    rounds: [[m('Pat Lim <pat@kestrel.example>', [MEI], 'We will raise our crane prices by 4% in July.\n\nPat Lim\nKestrel Robotics', '03-01')]],
    check: has([/Kestrel/], /price/i),
  },
  {
    id: 'E12',
    group: 'headers',
    what: '"We..." from a supplier; company only in address',
    rounds: [[m('Pat Lim <pat@kestrel.example>', [MEI], 'We will raise our crane prices by 4% in July.', '03-01')]],
    check: has([/Kestrel/i], /price/i),
  },
  {
    id: 'E13',
    group: 'headers',
    what: 'Small talk only (should store nothing)',
    rounds: [[m(MEI, [DT], 'Thanks, see you tomorrow!', '03-01')]],
    check: (s) => (s.claims.length ? `stored small talk :: ${T(s)}` : 'ok'),
  },
  {
    id: 'E14',
    group: 'headers',
    what: 'Mailing list: "you" is everybody',
    rounds: [[m(MEI, ['All staff <all-staff@acme.example>'], 'You must finish the safety training by 30 June.', '03-01')]],
    check: (s) => (!s.claims.some((c) => /training/i.test(c.text)) ? 'missing' : s.ents.some((e) => e.type === 'person' && /staff/i.test(e.name)) ? `list became a person :: ${T(s)}` : 'ok'),
  },
  {
    id: 'E15',
    group: 'headers',
    what: 'Same person written to at a private address',
    rounds: [[intro[0]!], [m(MEI, ['David Tan <dtan88@mail.example>'], 'You are the owner of the crane test on 5 May.', '03-10')]],
    check: (s) => {
      const d = ppl(s, /David Tan/);
      if (!s.claims.some((c) => /crane test/.test(c.text) && /David/.test(c.s + c.o))) return `not linked :: ${T(s)}`;
      return d.length === 1 ? 'ok' : s.asks.some((a) => a.startsWith('merge')) ? 'asked' : 'split';
    },
  },
  {
    id: 'E16',
    group: 'headers',
    what: 'Three unnamed emails, three different "you"',
    rounds: [[m(MEI, [DT], 'You own the crane audit.', '03-01'), m(MEI, [PRI], 'You own the forklift audit.', '03-02'), m(MEI, [DL], 'You own the truck audit.', '03-03')]],
    check: (s) => {
      const a = has([/David Tan/], /crane/i, [/Priya/, /Lim/])(s),
        b = has([/Priya/], /forklift/i, [/David/])(s),
        c = has([/David Lim/], /truck/i, [/Priya/, /Tan/])(s);
      return [a, b, c].every((x) => x === 'ok') ? 'ok' : `mixed up :: ${T(s)}`;
    },
  },
];
