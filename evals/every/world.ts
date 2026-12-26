/**
 * Corriden Estates, a made-up firm that looks after buildings: 321 mails, reports and leases. For what a search for the best few
 * does badly: lists that must be complete, clauses deep in long contracts that others change, and what was said anew several times.
 * The texts and the answers come from the same lists below. Everybody and everything here is invented.
 */
import type { FeedInput } from '../../src/types.js';

export const TODAY = '20 November 2026';
export interface Question { id: string; ask: string; expect: string; not?: string }

/** The same numbers every time. */
let seed = 7;
const roll = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n; };
const pick = <T,>(all: readonly T[]): T => all[roll(all.length)]!;
const list = (all: Iterable<string>) => [...new Set(all)].sort().join(', ') || 'None';
const day = (month: number, d: number) => new Date(Date.UTC(2026, month - 1, d, 9));
const said = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

const STAFF = ['Ada Lindqvist', 'Bruno Castel', 'Chiara Moretti', 'Dmitri Volkov', 'Esther Boateng'];
const mailOf = (name: string, host = 'corriden.example') => `${name} <${name.toLowerCase().replace(' ', '.')}@${host}>`;
const BUILDINGS = ['Alder House', 'Beacon Court', 'Cedar Wharf', 'Dovecote Mill', 'Elm Exchange', 'Foundry Row', 'Garnet Place', 'Harrier Tower'];
/** `short`: another name that only one mail explains. */
const SUPPLIERS = [
  { name: 'Bramwell Lifts', short: 'BWL', job: 'lift service' }, { name: 'Pemberton Roofing', short: 'the Slate Brothers', job: 'roof repair' }, { name: 'Orrin Electrical', short: 'OEL', job: 'wiring' },
  { name: 'Tidewell Plumbing', short: '', job: 'pipe repair' }, { name: 'Marchetti Glazing', short: '', job: 'new windows' }, { name: 'Sable Security', short: '', job: 'door locks' }, { name: 'Quill Cleaning', short: '', job: 'window cleaning' }, { name: 'Nettle Gardens', short: '', job: 'hedge cutting' },
];
const TENANTS = ['Fennimore Books', 'Lark Dental', 'Juniper Tax', 'Osei Tailors', 'Pavlova Bakery', 'Quintero Law', 'Riverbend Yoga', 'Stellan Audio', 'Thistle Florist', 'Umbra Studio', 'Vesper Travel', 'Wickham Optics'];

const docs: FeedInput[] = [];
const mail = (title: string, at: Date, author: string, text: string) => docs.push({ key: `mail:${docs.length}`, kind: 'email', title, at, author, to: ['Office <office@corriden.example>'], text });

// Invoices: who, where, when, how much.
const invoices = Array.from({ length: 120 }, (_, i) => {
  const s = SUPPLIERS[i % 8]!;
  // Each works at some of the buildings only, so that a list says something.
  return { no: 4100 + i, s, building: BUILDINGS[(i % 8 + [0, 1, 3, 4][roll(4)]!) % 8]!, month: 1 + roll(10), date: 1 + roll(27), sum: 200 + roll(90) * 50, short: Boolean(s.short) && roll(5) < 2 };
});
for (const v of invoices) {
  const name = v.short ? v.s.short : v.s.name;
  mail(pick(['Invoice', 'Bill', 'Please pay', 'For payment']) + ` ${v.no}`, day(v.month, v.date), mailOf(pick(STAFF)), pick([
    `Invoice ${v.no} came in from ${name}: £${v.sum} for ${v.s.job} at ${v.building}. Please pay within 30 days.`,
    `Hello, ${name} did the ${v.s.job} at ${v.building} and sent us invoice ${v.no}. It is £${v.sum}. The work is fine, so it can be paid.`,
    `Please pay £${v.sum} to ${name}. This is invoice ${v.no}, for ${v.s.job} at ${v.building}.`,
  ]));
}
for (const s of SUPPLIERS) if (s.short) mail('Who is who', day(1, 4), mailOf('Ada Lindqvist'), `For those who are new: ${s.name} and ${s.short} are the same firm. Both names are on their papers.`);
// Talk that names suppliers and buildings and is no invoice.
for (let i = 0; i < 90; i++) {
  const [s, b] = [pick(SUPPLIERS), pick(BUILDINGS)];
  mail(pick(['Quick note', 'Question', 'Tomorrow', 'By the way']), day(1 + roll(10), 1 + roll(27)), mailOf(pick(STAFF)), pick([
    `I met someone from ${s.name} at the trade fair. They would like to bid for more work, maybe at ${b}. Nothing is agreed.`,
    `Does anyone have the phone number of ${s.name}? I want to ask about their prices.`, `The car park of ${b} is closed on Friday. Please use the street.`, `Lunch is at ${b} this week. Tell me if you come.`,
    `${s.name} sent a calendar and some pens. They are in the kitchen.`]));
}
// Fire inspections, each said in another way.
const PASSED = ['All was in order and the certificate is attached.', 'It passed with no remarks.', 'The inspector found nothing wrong.', 'It did not fail on any point.'];
const FAILED = ['It failed: two exits were blocked.', 'It did not pass, because the alarm on the second floor was silent.', 'The inspector refused the certificate. The sprinklers must be mended first.', 'No certificate this time: the fire doors do not close.'];
const inspections = Array.from({ length: 48 }, (_, i) => ({ building: BUILDINGS[i % 8]!, at: day(1 + Math.floor(i / 5), 1 + roll(27)), failed: [0, 2, 3, 6].includes(i % 8) && roll(10) < 3 }));
for (const x of inspections) docs.push({ key: `report:${docs.length}`, kind: 'document', title: `Fire inspection, ${x.building}`, at: x.at, text: `Fire inspection of ${x.building} on ${said(x.at)}.\n\n${x.failed ? pick(FAILED) : pick(PASSED)}` });
// What tenants complain of, seldom by the word itself.
const TROUBLE = {
  noise: ['The drilling next door goes on until midnight and nobody here can hear a word.', 'The band upstairs is far too loud. Customers walk out.', 'The banging of the pipes wakes the whole floor.'],
  cold: ['Our staff sit here in their coats. The radiators have been dead since Monday.', 'It is 12 degrees in the shop. When will the heating work?', 'We are freezing.'],
  leaks: ['Water drips from the ceiling onto our desks again.', 'There is a puddle in the hall each time it rains.', 'The roof lets the rain in, right over the till.'],
};
const complaints: { tenant: string; of: keyof typeof TROUBLE }[] = [];
for (let i = 0; i < 30; i++) {
  const of = (['noise', 'cold', 'leaks'] as const)[i % 3]!;
  const tenant = TENANTS[(i * 5 + roll(4)) % 12]!;
  complaints.push({ tenant, of });
  mail(pick(['Please help', 'Again', 'This cannot go on', 'Our rooms']), day(1 + roll(10), 1 + roll(27)), mailOf('Front Desk', `${tenant.toLowerCase().replace(' ', '')}.example`), `Dear Corriden, this is ${tenant}. ${pick(TROUBLE[of])} Please do something.`);
}

// Leases: 70 clauses each, of which a few matter and change each other.
const FILL = ['Access', 'Signs', 'Waste', 'Deliveries', 'Post', 'Bicycles', 'Windows', 'Paint', 'Floors', 'Stairs', 'Lighting', 'Water', 'Power', 'Heating', 'Alarms', 'Keys', 'Parking', 'Gardens', 'Storage', 'Animals'];
const leases = [
  { tenant: 'Lark Dental', building: 'Beacon Court', rent: 4200, notice: 'six months', roof: 'the Landlord', sublet: true, deposit: 'three months of rent', late: 4, ground: 'two months', newNotice: 'nine months', newRent: 0 },
  { tenant: 'Quintero Law', building: 'Harrier Tower', rent: 9800, notice: 'twelve months', roof: 'the Tenant', sublet: false, deposit: 'six months of rent', late: 8, ground: '', newNotice: '', newRent: 10400 },
  { tenant: 'Pavlova Bakery', building: 'Foundry Row', rent: 2600, notice: 'three months', roof: 'the Landlord', sublet: false, deposit: 'one month of rent', late: 3, ground: 'one month', newNotice: '', newRent: 2350 },
  { tenant: 'Stellan Audio', building: 'Cedar Wharf', rent: 3900, notice: 'four months', roof: 'the Tenant', sublet: true, deposit: 'two months of rent', late: 5, ground: '', newNotice: 'five months', newRent: 0 },
  { tenant: 'Juniper Tax', building: 'Elm Exchange', rent: 5100, notice: 'eight months', roof: 'the Landlord', sublet: true, deposit: 'four months of rent', late: 6, ground: 'three months', newNotice: '', newRent: 0 },
];
for (const l of leases) {
  const real: Record<number, [string, string]> = {
    7: ['Rent', `The Tenant pays a rent of £${l.rent} each month, on the first working day.`],
    19: ['Deposit', `Before moving in, the Tenant leaves a deposit of ${l.deposit} with the Landlord.`],
    33: ['Ending this lease', `Either party may end this lease by giving the other ${l.notice} of notice in writing.`],
    41: ['Roof and walls', `Repairs to the roof and the outer walls are made and paid by ${l.roof}.`],
    52: ['Late payment', `On money paid late, interest of ${l.late} per cent a year is due from the day it should have been paid.`],
    58: ['Letting to others', l.sublet ? 'The Tenant may let a part of the rooms to others, if the Landlord is told a month before.' : 'The Tenant may not let any part of the rooms to others, not even for a short time.'],
    68: ['Special terms', `${l.ground ? `Clause 33 does not hold for the rooms on the ground floor. For those alone, notice is ${l.ground}. ` : ''}Clause 41 does not hold for damage by storm, which the insurer of the building pays for.`],
  };
  const clauses = Array.from({ length: 70 }, (_, i) => {
    const n = i + 1;
    const [title, text] = real[n] ?? [`${FILL[n % 20]!}${n > 20 ? `, part ${Math.floor(n / 20) + 1}` : ''}`, `The parties agree on ${FILL[n % 20]!.toLowerCase()} as follows. The Tenant uses it with care, gives notice in writing of any fault, and pays for repairs of what the Tenant breaks. The Landlord may set rules for ${FILL[n % 20]!.toLowerCase()} and shows them in the hall. Rules that are new hold ${2 + (n % 5)} weeks after they are shown.`];
    return `## ${n}. ${title}\n\n${n}.1 ${text}\n\n${n}.2 This clause is read together with the others. If a part of it cannot stand, the rest stays as it is, and the parties put in its place what comes nearest to what they meant when they signed.`;
  });
  docs.push({ key: `lease:${l.tenant}`, kind: 'document', title: `Lease, ${l.tenant}, ${l.building}`, at: day(1, 10), text: `# Lease of rooms at ${l.building}\n\nBetween Corriden Estates ("the Landlord") and ${l.tenant} ("the Tenant"), signed on 10 January 2026.\n\n${clauses.join('\n\n')}` });
  const changed = [...(l.newNotice ? [`In clause 33 the words "${l.notice}" are replaced by "${l.newNotice}".`] : []), ...(l.newRent ? [`In clause 7 the sum of £${l.rent} is replaced by £${l.newRent}.`] : [])];
  if (changed.length) docs.push({ key: `change:${l.tenant}`, kind: 'document', title: `First amendment, ${l.tenant}`, at: day(6, 15), text: `First amendment to the lease between Corriden Estates and ${l.tenant}, signed on 15 June 2026.\n\nFrom 1 July 2026: ${changed.join(' ')} All else stays as it was signed.` });
}

// What changes: decided anew by mail, with ideas in between that nobody took up.
const CHANGES = [
  { what: 'the opening of the new hall at Garnet Place', values: ['3 May', '21 June', '9 August', '4 October'], idea: '1 December' },
  { what: 'the day of the summer party', values: ['12 June', '19 June'], idea: '3 July' },
  { what: 'the budget for the lifts at Harrier Tower', values: ['£80,000', '£95,000', '£72,000'], idea: '£150,000' },
  { what: 'the manager of Dovecote Mill', values: ['Bruno Castel', 'Chiara Moretti', 'Bruno Castel', 'Esther Boateng'], idea: 'Dmitri Volkov' },
  { what: 'the code word for the night guard', values: ['bluebell', 'lantern', 'walnut'], idea: 'pumpkin' },
];
const changes = CHANGES.map((c, i) => ({ ...c, days: c.values.map((_, k) => day(2 + k * 2, 3 + i * 4)) }));
for (const c of changes) c.values.forEach((v, k) => {
  mail(k ? 'A change' : 'For your diary', c.days[k]!, mailOf(STAFF[k % 5]!), k ? `Hello all, ${c.what} has changed. It is now ${v}. Please tell your teams.` : `Hello all, we have settled ${c.what}: ${v}.`);
  if (k === 1) mail('An idea', new Date(c.days.at(-1)!.getTime() + 9 * 864e5), mailOf('Dmitri Volkov'), `What do you all think of ${c.idea} for ${c.what}? It is only an idea of mine, nothing is decided and the old one stands until we meet.`);
});
export const DOCS = docs;

const q = (id: string, ask: string, expect: string, not?: string): Question => ({ id, ask, expect, ...(not && { not }) });
const by = (name: string) => invoices.filter((v) => v.s.name === name);
const now = (l: (typeof leases)[number]) => l.newNotice || l.notice;
export const QUESTIONS: Question[] = [
  ...['Bramwell Lifts', 'Tidewell Plumbing', 'Orrin Electrical'].map((s) => q(`list/count-${s.split(' ')[0]}`, `How many invoices did we get from ${s} this year?`, String(by(s).length))),
  ...['Pemberton Roofing', 'Sable Security', 'Nettle Gardens'].map((s) => q(`list/where-${s.split(' ')[0]}`, `At which of our buildings did ${s} do work that we were billed for? Name all.`, list(by(s).map((v) => v.building)))),
  ...['Alder House', 'Foundry Row', 'Harrier Tower'].map((b) => q(`list/who-${b.split(' ')[0]}`, `Which firms billed us for work at ${b}? Name all.`, list(invoices.filter((v) => v.building === b).map((v) => v.s.name)))),
  ...([['Quill Cleaning', 1, 4], ['Orrin Electrical', 6, 10], ['Marchetti Glazing', 3, 8]] as const).map(([s, from, to]) => q(`list/sent-${s.split(' ')[0]}`, `Give me the numbers of all invoices from ${s} from the start of ${said(day(from, 1)).split(' ')[1]} to the end of ${said(day(to, 1)).split(' ')[1]} 2026.`, list(by(s).filter((v) => v.month >= from && v.month <= to).map((v) => String(v.no))))),
  q('list/failed', 'Which buildings failed a fire inspection this year, and how often each?', list([...Map.groupBy(inspections.filter((x) => x.failed), (x) => x.building)].map(([b, all]) => `${b} (${all.length})`))),
  ...(['noise', 'cold', 'leaks'] as const).map((of) => q(`list/${of}`, `Which tenants complained about ${{ noise: 'noise', cold: 'the cold', leaks: 'water coming in' }[of]}? Name all.`, list(complaints.filter((c) => c.of === of).map((c) => c.tenant)))),
  ...leases.map((l) => q(`lease/notice-${l.tenant.split(' ')[0]}`, `${l.tenant} wants to leave its rooms on the second floor. How much notice must it give today?`, now(l), l.newNotice ? `${l.notice} as what holds today` : l.ground ? `${l.ground} (that is only for the ground floor)` : undefined)),
  ...leases.filter((l) => l.ground).map((l) => q(`lease/ground-${l.tenant.split(' ')[0]}`, `How much notice is needed to end the lease of ${l.tenant} for its ground floor rooms?`, l.ground, `${now(l)} for the ground floor`)),
  ...[1, 2].map((i) => q(`lease/rent-${leases[i]!.tenant.split(' ')[0]}`, `What rent does ${leases[i]!.tenant} pay a month now, and what was it in March 2026?`, `£${leases[i]!.newRent} now, £${leases[i]!.rent} in March`)),
  q('lease/roof', 'In which leases must the tenant pay for repairs of the roof? And who pays if a storm broke it?', `${list(leases.filter((l) => l.roof === 'the Tenant').map((l) => l.tenant))}. After a storm the insurer of the building pays.`),
  q('lease/sublet', 'Which tenants with a lease may let a part of their rooms to others?', list(leases.filter((l) => l.sublet).map((l) => l.tenant))),
  q('lease/late', 'Which lease asks the highest interest on late payment, and how much?', 'Quintero Law, 8 per cent a year'),
  ...changes.map((c, i) => q(`change/now-${i}`, `What is ${c.what}, as it stands today?`, c.values.at(-1)!, `${c.idea} as decided`)),
  ...changes.map((c, i) => q(`change/then-${i}`, `What was ${c.what} on ${said(new Date(c.days[1]!.getTime() - 5 * 864e5))}, by what we knew then?`, c.values[0]!)),
  ...[0, 3].map((i) => q(`change/all-${i}`, `List every value that was ever settled for ${changes[i]!.what}, in order.`, changes[i]!.values.join(', then '), `${changes[i]!.idea} as one of them`)),
];
