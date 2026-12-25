import type { Scn, State } from './types.js';
const T = (a: State['claims']) => a.map((c) => `[${c.status}] ${c.s}->${c.o} ev${c.ev}: ${c.text}`).join(' / ');
const fill = (k: number) =>
  Array.from(
    { length: 75 },
    (_, i) =>
      `Clause ${k}.${i + 1}. The parties agree to act in good faith and to keep written notes of each meeting, in the usual form and at the usual place, as set out in the general terms that apply to every agreement of this kind.`,
  ).join('\n\n');
const doc = (parts: string[]) => [
  { from: 'Mei Lin <mei@acme.example>', at: '2026-03-01', kind: 'document' as const, key: 'doc:1', title: 'Crane agreement', text: parts.map((p, i) => `${p}\n\n${fill(i + 1)}`).join('\n\n') },
];
const once = (s: State, re: RegExp) => {
  const a = s.claims.filter((c) => re.test(c.text) && c.status === 'current');
  return a.length === 1 ? 'ok' : a.length ? `dup x${a.length}: ${T(a)}` : `missing: ${T(s.claims)}`;
};
export const S: Scn[] = [
  {
    id: 'L01',
    group: 'long',
    what: 'Same fact in 6 places of one long document',
    rounds: [
      doc([
        'Kestrel Robotics rents twelve cranes to Acme for S$40,000 a month.',
        'As said above, the rent for the twelve cranes is S$40,000 a month.',
        'The monthly rent of S$40,000 is paid by Acme to Kestrel Robotics.',
        'Acme pays Kestrel Robotics S$40,000 each month.',
        'Rent: SGD 40,000 per month, from Acme to Kestrel Robotics.',
        'To sum up, Acme rents twelve cranes from Kestrel Robotics at S$40,000 a month.',
      ]),
    ],
    check: (s) => once(s, /40,000/),
  },
  {
    id: 'L02',
    group: 'long',
    what: 'Name defined on page 1, only "the Supplier" on later pages',
    rounds: [doc(['This agreement is between Acme (the "Customer") and Kestrel Robotics (the "Supplier").', 'General.', 'General.', 'The Supplier must insure all cranes for S$5 million.'])],
    check: (s) => {
      const a = s.claims.filter((c) => /insur/i.test(c.text));
      return !a.length ? 'missing' : a.some((c) => /Kestrel/.test(c.s + (c.o ?? '') + c.text)) ? 'ok' : `name lost: ${T(a)}`;
    },
  },
  {
    id: 'L03',
    group: 'long',
    what: 'Page 1 says one price, the last page corrects it',
    rounds: [doc(['The crane rent is S$40,000 a month.', 'General.', 'General.', 'General.', 'Correction: the crane rent on page 1 is wrong. The crane rent is S$45,000 a month.'])],
    check: (s) => {
      const o = s.claims.filter((c) => /40,000/.test(c.text) && !/45,000/.test(c.text) && c.status === 'current');
      return !s.claims.some((c) => /45,000/.test(c.text)) ? 'missing' : o.length ? `stale still current: ${T(o)}` : 'ok';
    },
  },
];
