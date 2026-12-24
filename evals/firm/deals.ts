/** Direct deals: what a bank says, what the data room says, what our advisers find, what we decide and why. */
import { ashgrove, company, corvane, FIRM, linden, oldmoor, quill, room, team, tessellate, thorne } from './cast.js';
import { addDays, between, day, month, n1, pick, table, type Person, type Story, type World, usd } from './world.js';

const { eleanor, ingrid, devraj, clara, tomasz, yasmin, kofi, lina, fiona, greta, rafael } = team;

interface AddBack { what: string; amount: number; /** Why our accountants would not have it. */ no?: string }
interface Voice { name: string; was: string; says: string[] }
interface Reference { customer: string; picked: 'management' | 'us'; score: number; says: string[] }
/** Something management said it would do, and how it went. */
interface Promise_ { what: string; by: string; made: 'presentation' | 'founder mail'; outcome: string; kept: boolean; on: string }
interface Deal {
  id: string; code: string; real: string; domain: string; what: string; where: string; start: string;
  lead: Person; second: Person; analyst: Person; bank: string; banker: Person; founder: string; cfo: string; why: string;
  /** What the bank's papers say. */
  revenue: [number, number]; ltm: number; bankEbitda: number; reported: number; addBacks: AddBack[]; bankDebt: number; debtLike: { what: string; amount: number }[];
  top: { customer: string; share: number; group: string; groupShare: number }; churn: { logo: number; revenue: number }; staff: number; contractors: number;
  firstBid: [number, number]; bidDay: string; movedTo?: { day: string; why: string };
  stop: 'screen' | 'first bid' | 'committee' | 'outbid' | 'live' | 'closed';
  /** Why we passed, and what we told the bank. */
  passed?: { real: string[]; told: string; on: string };
  outbid?: { by: string; at: number; ours: number; walk: number };
  committee?: { conditions: { text: string; met: string | null }[]; against: Person; because: string; walk: number; /** When it met, if not just before the bid. */ on?: string };
  terms?: { letter: number; drafted: { cap: number; peg: number }; signed: { price: number; cap: number; peg: number; escrow: number }; closing: { price: number; because: string }; signedOn: string; closedOn: string; stake: string; dilutedStake: string };
  changeOfControl?: string[]; experts?: Voice[]; references?: Reference[]; promises?: Promise_[];
}

export const deals: Deal[] = [
  {
    id: 'falcon', code: 'Project Falcon', real: 'Veridane Diagnostics', domain: 'veridane.example', what: 'a chain of 41 medical testing laboratories', where: 'Malaysia and Thailand', start: '2025-08-11',
    lead: ingrid, second: devraj, analyst: clara, bank: 'Corvane Partners', banker: corvane('Daniel Koh', 'director, Corvane Partners'), founder: 'Dr Aminah Zulkarnain', cfo: 'Pravin Nair', why: 'the founder wants to retire within three years',
    revenue: [61.8, 70.4], ltm: 74.9, reported: 13.1, bankEbitda: 17.6, bankDebt: 22.4,
    addBacks: [{ what: 'one-off relocation of the Penang laboratory', amount: 1.2 }, { what: 'founder family salaries', amount: 0.9 }, { what: 'run-rate savings from a planned reagent contract', amount: 1.6, no: 'the contract is not signed and the saving has never been seen in the accounts' }, { what: 'pandemic testing staff costs', amount: 0.8, no: 'the staff are still employed and now do routine work' }],
    debtLike: [{ what: 'unpaid corporate tax for 2024', amount: 1.7 }, { what: 'deferred payment for the Ipoh laboratories', amount: 2.3 }],
    top: { customer: 'Sentosa Medical Centre', share: 11, group: 'the Lotus Bay hospital group', groupShare: 27 }, churn: { logo: 4, revenue: 9 }, staff: 1120, contractors: 260,
    firstBid: [165, 185], bidDay: '2025-09-19', movedTo: { day: '2025-11-28', why: 'the vendor accountants need another two weeks' }, stop: 'closed',
    committee: { conditions: [{ text: 'a signed extension of the Lotus Bay supply contract to at least the end of 2028', met: '2025-12-15' }, { text: 'a tax indemnity from the founder for 2022 to 2024', met: '2025-12-19' }, { text: 'a finance director with listed company experience hired within six months of closing', met: null }], against: greta, because: 'more than a quarter of revenue sits with one hospital group that is building its own laboratory', walk: 182 },
    terms: { letter: 176, drafted: { cap: 10, peg: 8.4 }, signed: { price: 171.5, cap: 18, peg: 9.1, escrow: 8.5 }, closing: { price: 169.2, because: 'working capital came in US$2.3m below the agreed level' }, signedOn: '2025-12-19', closedOn: '2026-02-02', stake: '80%', dilutedStake: '76.4%' },
    changeOfControl: ['the Lotus Bay group supply contract', 'the Bangkok headquarters lease'],
    experts: [{ name: 'Suresh Pillai', was: 'procurement head at a Malaysian hospital group until 2024', says: ['hospitals switch laboratories mainly over turnaround time, not price', 'Lotus Bay has bought land in Shah Alam for its own central laboratory, to open in 2028'] }, { name: 'Daniel Koh', was: 'regional sales manager at a reagent supplier until 2023', says: ['reagent prices will rise 3% to 5% a year', 'Veridane pays its suppliers later than its peers do'] }],
    references: [{ customer: 'Sentosa Medical Centre', picked: 'management', score: 9, says: ['would sign again without a tender'] }, { customer: 'Klinik Harmoni', picked: 'us', score: 5, says: ['results arrive late about twice a month', 'has asked for an online portal for two years'] }],
    promises: [{ what: 'the online results portal', by: '2026-06-30', made: 'presentation', outcome: 'has slipped to the first quarter of 2027, because the vendor was changed', kept: false, on: '2026-07-14' }, { what: 'accreditation of the Chiang Mai laboratory', by: '2026-09-30', made: 'founder mail', outcome: 'was granted on 8 September 2026', kept: true, on: '2026-09-10' }],
  },
  {
    id: 'juniper', code: 'Project Juniper', real: 'Oaklume Software', domain: 'oaklume.example', what: 'a maker of scheduling software for building sites', where: 'the Nordics and Germany', start: '2025-09-08',
    lead: yasmin, second: kofi, analyst: lina, bank: 'Tessellate Advisory', banker: tessellate('Margit Sorensen', 'managing director, Tessellate Advisory'), founder: 'Emil Brandvold', cfo: 'Saskia Dorn', why: 'it wants money to enter France and Poland',
    revenue: [14.2, 21.6], ltm: 25.3, reported: -3.4, bankEbitda: -1.1, bankDebt: 3.0,
    addBacks: [{ what: 'costs of the abandoned US launch', amount: 1.5 }, { what: 'development costs moved to the balance sheet', amount: 0.8, no: 'it is normal yearly work on the product' }],
    debtLike: [{ what: 'customer prepayments refundable on request', amount: 1.9 }],
    top: { customer: 'Bergset Entreprenor', share: 8, group: 'the Bergset group', groupShare: 13 }, churn: { logo: 11, revenue: 6 }, staff: 148, contractors: 37,
    firstBid: [150, 170], bidDay: '2025-10-17', stop: 'closed',
    committee: { conditions: [{ text: 'a right to block any sale below twice our entry price in the first three years', met: '2026-01-16' }, { text: 'the founder to work full time for at least four years', met: '2026-01-16' }], against: ingrid, because: 'growth in Germany comes from one reseller', walk: 180 },
    terms: { letter: 172, drafted: { cap: 5, peg: 0.6 }, signed: { price: 168, cap: 8, peg: 0.4, escrow: 2 }, closing: { price: 168, because: 'the price was fixed and nothing was adjusted' }, signedOn: '2026-01-16', closedOn: '2026-02-13', stake: '24%', dilutedStake: '21.5%' },
    changeOfControl: ['the hosting agreement with its cloud provider'],
    experts: [{ name: 'Hedda Lunde', was: 'operations director at a Norwegian builder until 2025', says: ['site managers like Oaklume but head offices find its reports weak', 'the reseller Baukern brings in more than half of the new German customers'] }],
    references: [{ customer: 'Bergset Entreprenor', picked: 'management', score: 8, says: ['saves a day a week per site'] }, { customer: 'Hoch und Sohn', picked: 'us', score: 6, says: ['bought it because of the reseller, not the product', 'would look at rivals at renewal in 2027'] }],
    promises: [{ what: 'the opening of the Warsaw office', by: '2026-05-31', made: 'presentation', outcome: 'happened on 18 May 2026', kept: true, on: '2026-05-20' }, { what: 'the French version of the product', by: '2026-08-31', made: 'presentation', outcome: 'is now planned for February 2027, after two engineers left', kept: false, on: '2026-09-02' }],
  },
  {
    id: 'slate', code: 'Project Slate', real: 'Fennimore Cold Chain', domain: 'fennimore.example', what: 'an operator of refrigerated warehouses and trucks', where: 'Vietnam', start: '2025-07-14',
    lead: ingrid, second: devraj, analyst: tomasz, bank: 'Ashgrove & Lyle', banker: ashgrove('Philippa Renn', 'executive director, Ashgrove & Lyle'), founder: 'Tran Quoc Viet', cfo: 'Le Thi Hanh', why: 'its present owner, a family group, is selling what is not core',
    revenue: [48.1, 52.7], ltm: 54.0, reported: 9.8, bankEbitda: 12.2, bankDebt: 31.5,
    addBacks: [{ what: 'fire at the Long An warehouse', amount: 1.4 }, { what: 'head office charges from the family group', amount: 1.0, no: 'most of the services will have to be bought elsewhere after the sale' }],
    debtLike: [{ what: 'overdue land lease payments', amount: 0.9 }, { what: 'staff leave not provided for', amount: 0.4 }],
    top: { customer: 'Saigon Fresh Mart', share: 19, group: 'the Hoang Long retail group', groupShare: 34 }, churn: { logo: 2, revenue: 3 }, staff: 860, contractors: 410,
    firstBid: [95, 110], bidDay: '2025-08-22', movedTo: { day: '2025-10-10', why: 'the land titles were not in the data room yet' }, stop: 'closed',
    committee: { conditions: [{ text: 'clean land use rights for the Binh Duong site', met: '2025-11-07' }, { text: 'insurance for all five warehouses at replacement value', met: null }], against: yasmin, because: 'the margin depends on electricity prices nobody can hedge there', walk: 108 },
    terms: { letter: 104, drafted: { cap: 9, peg: 3.2 }, signed: { price: 101, cap: 15, peg: 3.9, escrow: 6 }, closing: { price: 102.6, because: 'cash at closing was US$1.6m above the estimate' }, signedOn: '2025-11-07', closedOn: '2025-12-18', stake: '100%', dilutedStake: '92.5%' },
    changeOfControl: ['the Hoang Long framework agreement', 'the land lease in Binh Duong', 'the truck financing with its local bank'],
    experts: [{ name: 'Nguyen Bao Chau', was: 'logistics manager at a Vietnamese retailer until 2024', says: ['two new cold stores near Ho Chi Minh City will add a fifth to supply in 2026', 'Fennimore is known for the fewest temperature failures'] }],
    references: [{ customer: 'Saigon Fresh Mart', picked: 'management', score: 9, says: ['has never lost a load'] }, { customer: 'Delta Seafood Export', picked: 'us', score: 7, says: ['pays 8% more than for the alternative and thinks it is worth it'] }],
    promises: [{ what: 'solar panels on the Long An roof', by: '2026-04-30', made: 'presentation', outcome: 'started working on 22 April 2026', kept: true, on: '2026-04-24' }, { what: 'a second customer above 10% of revenue', by: '2026-10-31', made: 'founder mail', outcome: 'was not reached; the second largest is at 7%', kept: false, on: '2026-11-04' }],
  },
  {
    id: 'ember', code: 'Project Ember', real: 'Brasswick Foods', domain: 'brasswick.example', what: 'a maker of sauces and condiments', where: 'the United Kingdom', start: '2025-11-03',
    lead: ingrid, second: devraj, analyst: clara, bank: 'Corvane Partners', banker: corvane('Rosalind Achebe', 'managing director, Corvane Partners'), founder: 'Hugh Brasswick', cfo: 'Imogen Tate', why: 'the third generation does not want to run it',
    revenue: [88.0, 91.3], ltm: 92.8, reported: 12.4, bankEbitda: 15.9, bankDebt: 18.7,
    addBacks: [{ what: 'recall of the mustard range in 2024', amount: 1.9 }, { what: 'price rises agreed with supermarkets but not yet charged', amount: 1.6, no: 'two of the four supermarkets have since asked to renegotiate' }],
    debtLike: [{ what: 'a shortfall in the old pension scheme', amount: 6.2 }],
    top: { customer: 'Marlowe Stores', share: 22, group: 'the Marlowe group with its discount chain', groupShare: 31 }, churn: { logo: 1, revenue: 2 }, staff: 540, contractors: 85,
    firstBid: [120, 135], bidDay: '2025-12-12', movedTo: { day: '2026-02-20', why: 'the family asked for more time after a bereavement' }, stop: 'outbid', outbid: { by: 'Harrand Holdings', at: 151, ours: 138, walk: 140 },
    committee: { conditions: [{ text: 'the pension shortfall to be taken off the price in full', met: null }], against: kofi, because: 'supermarkets are pushing their own brands and the volumes are already falling', walk: 140 },
    changeOfControl: ['the Marlowe supply agreement'],
    experts: [{ name: 'Gareth Pym', was: 'category buyer at a British supermarket until 2025', says: ['own-label sauces will take another five points of share by 2028', 'Brasswick is the last brand supermarkets would drop'] }],
    references: [{ customer: 'Marlowe Stores', picked: 'management', score: 8, says: ['delivers on time 98% of the time'] }, { customer: 'Pikestaff Catering', picked: 'us', score: 8, says: ['cannot find the same mustard anywhere else'] }],
  },
  {
    id: 'cobalt', code: 'Project Cobalt', real: 'Tallowmere Ledger', domain: 'tallowmere.example', what: 'a provider of bookkeeping software for small shops', where: 'Indonesia and the Philippines', start: '2025-07-28',
    lead: yasmin, second: kofi, analyst: lina, bank: 'Tessellate Advisory', banker: tessellate('Ravi Bhandari', 'director, Tessellate Advisory'), founder: 'Adisti Wulandari', cfo: 'Marco Villareal', why: 'it wants to add lending to its product',
    revenue: [5.1, 8.8], ltm: 10.6, reported: -6.9, bankEbitda: -4.2, bankDebt: 0.5,
    addBacks: [{ what: 'free months given to new shops', amount: 2.7, no: 'they are how the company wins customers and will go on' }],
    debtLike: [{ what: 'a founder loan repayable on a sale', amount: 1.1 }],
    top: { customer: 'Warung Kita', share: 6, group: 'the Kita franchise', groupShare: 18 }, churn: { logo: 4, revenue: 3 }, staff: 210, contractors: 95,
    firstBid: [70, 85], bidDay: '2025-09-05', stop: 'committee',
    passed: { real: ['the 4% loss of shops is a monthly figure, not a yearly one as the bank had it, which is nearly 39% a year', 'the committee did not want to own a lender without a licence'], told: 'the round was too early for our fund', on: '2025-10-29' },
    committee: { conditions: [], against: yasmin, because: 'she thought the churn would halve once lending ties shops in', walk: 78 },
    experts: [{ name: 'Bayu Santoso', was: 'head of partnerships at an Indonesian wallet company until 2025', says: ['small shops change apps for a free month', 'a lending licence takes about 18 months to get'] }],
    references: [{ customer: 'Warung Kita', picked: 'management', score: 7, says: ['uses it only for tax time'] }],
  },
  {
    id: 'marlin', code: 'Project Marlin', real: 'Ledgerfen', domain: 'ledgerfen.example', what: 'a bookkeeping and lending app for small shops', where: 'Indonesia and the Philippines', start: '2026-09-14',
    lead: yasmin, second: kofi, analyst: lina, bank: 'Oldmoor & Co', banker: oldmoor('Celeste Aubin', 'partner, Oldmoor & Co'), founder: 'Adisti Wulandari', cfo: 'Jonah Reyes', why: 'it now has a lending licence and wants to grow its loan book',
    revenue: [12.9, 19.7], ltm: 23.8, reported: -2.1, bankEbitda: 0.9, bankDebt: 7.5,
    addBacks: [{ what: 'one-off cost of the licence', amount: 1.1 }, { what: 'free months given to new shops', amount: 1.9, no: 'we refused the same add-back last time' }],
    debtLike: [{ what: 'loans funded by a local bank with recourse', amount: 5.4 }],
    top: { customer: 'Warung Kita', share: 5, group: 'the Kita franchise', groupShare: 12 }, churn: { logo: 21, revenue: 14 }, staff: 265, contractors: 60,
    firstBid: [130, 155], bidDay: '2026-10-23', stop: 'live',
  },
  {
    id: 'linnet', code: 'Project Linnet', real: 'Pellowick Robotics', domain: 'pellowick.example', what: 'a builder of robots that inspect tunnels and pipes', where: 'Japan and South Korea', start: '2026-07-06',
    lead: ingrid, second: devraj, analyst: tomasz, bank: 'Ashgrove & Lyle', banker: ashgrove('Philippa Renn', 'executive director, Ashgrove & Lyle'), founder: 'Haruto Senda', cfo: 'Mina Kwon', why: 'its first investors have to give money back by the end of 2027',
    revenue: [33.5, 41.9], ltm: 45.6, reported: 7.2, bankEbitda: 9.5, bankDebt: 6.1,
    addBacks: [{ what: 'moving to the new Osaka factory', amount: 0.9 }, { what: 'profit from an order expected in December', amount: 1.4, no: 'the order is not signed' }],
    debtLike: [{ what: 'warranty repairs already promised', amount: 1.2 }],
    top: { customer: 'Kansai Line Railways', share: 16, group: 'the Kansai Line group', groupShare: 29 }, churn: { logo: 3, revenue: 5 }, staff: 310, contractors: 42,
    firstBid: [105, 120], bidDay: '2026-08-14', movedTo: { day: '2026-12-11', why: 'the audited half-year accounts are late' }, stop: 'live',
    committee: { conditions: [{ text: 'proof that the camera patents belong to the company and not to the founder', met: null }, { text: 'a second supplier for the main sensor', met: null }], against: greta, because: 'half of the profit comes from repairs that end with the current contracts', walk: 118, on: '2026-11-12' },
    changeOfControl: ['the Kansai Line maintenance contract', 'the sensor licence'],
    experts: [{ name: 'Oh Se-jin', was: 'tunnel safety engineer at a Korean road agency until 2025', says: ['new inspection rules from April 2027 will double the number of checks', 'the main rival robot is cheaper but breaks down in wet tunnels'] }],
    references: [{ customer: 'Kansai Line Railways', picked: 'management', score: 9, says: ['has ordered six more machines'] }, { customer: 'Busan Water Works', picked: 'us', score: 4, says: ['two of its three robots were out of service for a month', 'was told a spare sensor takes eleven weeks'] }],
  },
  {
    id: 'tidemarrow', code: 'Project Falcon', real: 'Tidemarrow Water', domain: 'tidemarrow.example', what: 'an engineer of small water treatment plants', where: 'Australia', start: '2026-03-09',
    lead: devraj, second: clara, analyst: tomasz, bank: 'Oldmoor & Co', banker: oldmoor('Felix Harcourt', 'director, Oldmoor & Co'), founder: 'Bronwyn Sayer', cfo: 'Angus Pell', why: 'its two owners have fallen out',
    revenue: [27.4, 26.1], ltm: 25.8, reported: 3.3, bankEbitda: 4.6, bankDebt: 5.2, addBacks: [{ what: 'legal costs of the dispute between the owners', amount: 1.3 }], debtLike: [],
    top: { customer: 'Coorong Shire Council', share: 24, group: 'councils in South Australia', groupShare: 61 }, churn: { logo: 0, revenue: 0 }, staff: 96, contractors: 30,
    firstBid: [28, 34], bidDay: '2026-04-10', stop: 'screen', passed: { real: ['the owners are suing each other over who may sell', 'revenue has fallen two years in a row'], told: 'the company is too small for us', on: '2026-03-24' },
  },
  {
    id: 'sable', code: 'Project Sable', real: 'Stannerby Aggregates', domain: 'stannerby.example', what: 'a quarry and ready-mix concrete business', where: 'Ireland', start: '2026-01-19',
    lead: ingrid, second: clara, analyst: tomasz, bank: 'Ashgrove & Lyle', banker: ashgrove('Conor Whelan', 'director, Ashgrove & Lyle'), founder: 'Maeve Stannerby', cfo: 'Declan Roe', why: 'the owner is moving to farming',
    revenue: [57.2, 63.0], ltm: 64.4, reported: 11.6, bankEbitda: 13.0, bankDebt: 14.9, addBacks: [{ what: 'a new crusher charged as a cost', amount: 1.4 }], debtLike: [],
    top: { customer: 'Shannon Roadworks', share: 14, group: 'the Shannon group', groupShare: 20 }, churn: { logo: 5, revenue: 4 }, staff: 280, contractors: 55,
    firstBid: [80, 95], bidDay: '2026-02-20', stop: 'screen', passed: { real: ['the largest quarry has permission only until 2029 and the council has said it will not renew it'], told: 'building materials are outside our focus this year', on: '2026-02-03' },
  },
  {
    id: 'thistle', code: 'Project Thistle', real: 'Caldermoor Clinics', domain: 'caldermoor.example', what: 'a group of 19 physiotherapy clinics', where: 'Scotland and northern England', start: '2026-04-20',
    lead: ingrid, second: devraj, analyst: clara, bank: 'Corvane Partners', banker: corvane('Rosalind Achebe', 'managing director, Corvane Partners'), founder: 'Dr Fraser Lomond', cfo: 'Una Baird', why: 'it wants a partner to buy other clinics',
    revenue: [18.9, 23.2], ltm: 24.7, reported: 4.1, bankEbitda: 5.6, bankDebt: 3.8, addBacks: [{ what: 'losses of clinics opened in the last year', amount: 1.5 }], debtLike: [],
    top: { customer: 'a national insurer', share: 21, group: 'three insurers together', groupShare: 48 }, churn: { logo: 8, revenue: 7 }, staff: 330, contractors: 120,
    firstBid: [48, 55], bidDay: '2026-05-22', stop: 'first bid', passed: { real: ['our bid was not in the top three; the bank said others were above US$62.0m', 'we did not want to raise it because insurers are cutting what they pay per visit'], told: 'we could not get to the price the others offer', on: '2026-06-02' },
  },
];

const both = (d: Deal) => `${d.code} (${d.real})`;
const adjusted = (d: Deal) => Number((d.reported + d.addBacks.filter((a) => !a.no).reduce((n, a) => n + a.amount, 0)).toFixed(1));
/** The last full year with audited accounts. */
const lastYear = (d: Deal) => Number(d.start.slice(0, 4)) - 1;
const netDebt = (d: Deal) => Number((d.bankDebt + d.debtLike.reduce((n, x) => n + x.amount, 0)).toFixed(1));

export function addDeals(world: World): void {
  for (const d of deals) deal(world.story(d.id, d.real), d);
  acrossDeals(world.story('across-deals'));
}

function deal(s: Story, d: Deal): void {
  const { lead, second, analyst, banker } = d;
  const here = company(d.domain);
  const [founder, cfo] = [here(d.founder, `founder and chief executive, ${d.real}`), here(d.cfo, `finance director, ${d.real}`)];
  const t = (n: number) => addDays(d.start, n);
  const crew = [lead, second, analyst];
  const terse = 'an email from a colleague in a hurry: short, no headings, first names, half sentences are fine';

  // The bank opens
  s.mail('teaser', t(0), banker, [lead], `${d.code}: investment opportunity`, { form: `a banker's first email to an investor, smooth and upbeat, with a short profile laid out in lines below the greeting. It must say that the name of the company is given once a confidentiality agreement is signed`, words: 260,
    say: [`The code name is ${d.code}.`, `The business is ${d.what} in ${d.where}.`, `Revenue in the last twelve months was ${usd(d.ltm)}.`, `Adjusted EBITDA in the last twelve months was ${usd(d.bankEbitda)}.`, `Reason for the sale or round: ${d.why}.`, `${d.bank} runs the process.`] });
  s.chat('first-look', t(1), crew, `${d.code} first look`, { form: `a chat between ${crew.map((p) => p.name).join(', ')}, each line starting with a first name and a time. Loose, fast, some typing mistakes, some lines about lunch or travel`, words: 150, say: [`${lead.name} asks ${analyst.name} to look at ${d.code} from ${d.bank}.`, `${second.name} will sign the confidentiality agreement with the bank.`] });
  s.mail('nda', t(4), fiona, [lead, second, analyst], `NDA register: ${d.code}`, `All,\n\nThe confidentiality agreement for ${d.code} is signed and in the register.\n\nCompany: ${d.real}\nBank: ${d.bank}, ${banker.name}\nTerm: 24 months from ${day(t(4))}\nNo approach to staff or customers: 12 months\nMay be shared with: our advisers and lenders. Not with co-investors without the bank's written consent.\n\nUse the code name in subject lines and calendar entries.\n\nFiona`);
  s.file('memorandum', t(7), banker, `${d.code}: information memorandum`, { form: 'an information memorandum for investors, by an investment bank: headings, confident, long paragraphs, sales language, a disclaimer at the end', words: 1100,
    say: [`The company is ${d.real}, ${d.what} in ${d.where}.`, `It was founded by ${d.founder}, who runs it. The finance director is ${d.cfo}.`, `Revenue was ${usd(d.revenue[0])} in ${lastYear(d) - 1} and ${usd(d.revenue[1])} in ${lastYear(d)}, and ${usd(d.ltm)} in the last twelve months.`, `Adjusted EBITDA was ${usd(d.bankEbitda)} in the last twelve months. The adjustments are: ${d.addBacks.map((a) => `${a.what}, ${usd(a.amount)}`).join('; ')}.`, `Net debt is ${usd(d.bankDebt)}.`, `The largest customer, ${d.top.customer}, is ${d.top.share}% of revenue.`, `Customer churn is ${d.churn.logo}% a year.`, `It employs ${d.staff.toLocaleString('en-GB')} people.`] });
  s.mail('process-letter', t(8), banker, [lead, second], `${d.code}: process letter`, `Dear Investor,\n\nOn behalf of the shareholders we invite you to submit a non-binding offer for ${d.code}.\n\n1. Offers are due by ${day(d.bidDay)}, 17:00 London time, by email to ${banker.name}.\n2. Give an enterprise value in US dollars, on a cash-free and debt-free basis, as a figure or a range.\n3. State where the money comes from, which approvals you need and what you still have to check.\n4. Do not contact the company, its staff, customers or suppliers.\n5. The shareholders may change or end the process at any time without giving reasons.\n\nA small number of parties will be asked into the second round, with access to a data room and a meeting with management.\n\nYours faithfully,\n${banker.name}\n${d.bank}`);
  s.file('screening', t(12), analyst, `Screening note: ${d.code}`, { form: 'an internal two-page screening note by a junior at an investment firm, with headings Business, Numbers, What we like, What worries us, Ask', words: 420,
    say: [`${both(d)} is ${d.what} in ${d.where}.`, `The bank shows revenue of ${usd(d.ltm)} and adjusted EBITDA of ${usd(d.bankEbitda)} for the last twelve months. We have not checked either.`, `EBITDA before adjustments is ${usd(d.reported)}.`, ...(d.passed && d.stop === 'screen' ? d.passed.real.map((r) => `Worry: ${r}.`) : [`Worry: how much of the business hangs on ${d.top.customer}.`]), d.stop === 'screen' ? 'The ask: agree to stop here.' : 'The ask: agree to a first, non-binding bid.'] });
  s.ask('lookup', 'real-name', d.second, d.id === 'falcon' || d.id === 'tidemarrow' ? `What is the real name of the company behind the Project Falcon that ${d.bank} is running?` : `Which company is ${d.code}?`, [`The company is ${d.real}.`], [s.id + '/nda'], d.code === 'Project Falcon' ? [d.id === 'falcon' ? 'Tidemarrow Water' : 'Veridane Diagnostics'] : []);
  s.ask('source', 'ebitda-basis', d.lead, `What was the last-twelve-months EBITDA of ${d.real} before any adjustments, and how much did the bank add to get to its own figure?`, [`EBITDA before adjustments was ${usd(d.reported)}.`, `The bank's adjusted figure is ${usd(d.bankEbitda)}, which is ${usd(d.bankEbitda - d.reported)} more.`], [`${s.id}/screening`, `${s.id}/memorandum`]);

  if (d.stop === 'screen') return decline(s, d, founder);

  // First bid
  s.mail('first-bid', addDays(d.bidDay, -1), second, [banker, lead], `${d.code}: our non-binding offer`, `Dear ${banker.name.split(' ')[0]},\n\nThank you for the materials on ${d.code}. ${FIRM} is pleased to submit a non-binding offer.\n\nEnterprise value: US$${d.firstBid[0]}m to US$${d.firstBid[1]}m, cash-free and debt-free.\nFunding: from our own fund, no outside money needed.\nStill to check: quality of earnings, customers, contracts, tax and title.\nApprovals: our investment committee, before a binding offer.\nTiming: we can finish our work within eight weeks of getting into the data room.\n\nThis letter is not binding on either side.\n\nBest regards,\n${second.name}`);
  s.ask('lookup', 'first-bid', analyst, `What did we offer for ${d.real} in the first round?`, [`The first, non-binding offer was US$${d.firstBid[0]}m to US$${d.firstBid[1]}m enterprise value.`], [`${s.id}/first-bid`]);
  if (d.stop === 'first bid') return decline(s, d, founder);

  // Second round: the data room
  const r0 = addDays(d.bidDay, 7);
  const q = (n: number) => addDays(r0, n);
  const finalDay = d.movedTo ? addDays(d.movedTo.day, -between(`${d.id}move`, 10, 16)) : addDays(d.bidDay, 56);
  s.mail('second-round', r0, banker, [lead, second], `${d.code}: you are through to the second round`, `Dear ${lead.name.split(' ')[0]},\n\nThe shareholders would like ${FIRM} to join the second round.\n\nData room: opens ${day(q(1))}\nMeeting with management: ${day(q(12))}\nLast day for written questions: ${day(addDays(finalDay, -10))}\nBinding offers, with your mark-up of the sale agreement: ${day(finalDay)}, 17:00 London time\n\nUp to 150 questions per bidder, please put the important ones first.\n\nKind regards,\n${banker.name}`);
  dataRoom(s, d, q, cfo);
  if (d.movedTo) {
    const told = addDays(finalDay, -6);
    s.mail('date-moved', told, banker, [lead, second], `${d.code}: change of timetable`, { form: 'a short, slightly apologetic email from a banker to a bidder', words: 90, say: [`The day for binding offers moves from ${day(finalDay)} to ${day(d.movedTo.day)}.`, `The reason: ${d.movedTo.why}.`, 'Everything else in the letter stays as it is.'] });
    s.mail('date-moved-fwd', addDays(told, 1), second, [analyst, linden], `FW: ${d.code}: change of timetable`, { form: terse, words: 45, say: ['The date has moved, see below.', 'Please use the extra time for the customer calls.'] }, { quotes: `${s.id}/date-moved` });
    s.ask('latest', 'bid-day', analyst, `When are binding offers for ${d.real} due?`.replace('are', Date.parse(d.movedTo.day) < Date.parse('2026-11-30') ? 'were' : 'are'), [`Binding offers are due on ${day(d.movedTo.day)}.`], [`${s.id}/date-moved`], [day(finalDay)]);
  }

  // Our own checks
  management(s, d, q, founder, cfo);
  voices(s, d, q);
  if (d.id === 'marlin') return again(s, d, q);
  earnings(s, d, q(30));

  if (!d.committee) return;
  const c = d.committee;
  const ic = c.on ?? addDays(d.movedTo?.day ?? finalDay, -4);
  const early = q(20);
  s.file('memo-first', early, second, `Investment committee paper, first reading: ${d.code}`, { form: 'an internal investment committee paper: headings, sober, balanced, numbers with their basis', words: 800,
    say: [`This paper asks for a budget for outside advisers for ${both(d)}.`, `At this point we rely on the bank's adjusted EBITDA of ${usd(d.bankEbitda)}; our accountants have only started.`, `Our first bid was US$${d.firstBid[0]}m to US$${d.firstBid[1]}m.`, `${d.top.customer} is ${d.top.share}% of revenue according to the bank.`, `The team thinks the business can grow because of these points: ${d.why}; and the market in ${d.where} is still split among many small firms.`] });
  s.meeting('minutes-first', addDays(early, 2), team.dana, [eleanor, ingrid, yasmin, greta, second], `Investment committee, first reading: ${d.code}`, { form: 'minutes of an investment committee: attendance, points raised by name, decision', words: 280, say: [`The committee approved a budget for advisers for ${d.code}.`, `${c.against.name} asked what happens if ${d.top.customer} leaves.`, `${eleanor.name} wants the bank's EBITDA tested before the next reading.`] });
  s.file('memo-final', addDays(ic, -3), second, `Investment committee paper, final reading: ${d.code}`, { form: 'an internal investment committee paper for a final decision: summary first, then company, numbers, findings, terms, risks, recommendation. Sober', words: 1000,
    say: [`This paper asks for a decision on ${both(d)}.`, `Our accountants put adjusted EBITDA at ${usd(adjusted(d))}, not the ${usd(d.bankEbitda)} the bank shows.`, `Net debt with debt-like items is ${usd(netDebt(d))}; the bank showed ${usd(d.bankDebt)}.`, `Counted by group, ${d.top.group} is ${d.top.groupShare}% of revenue; the bank showed ${d.top.customer} alone at ${d.top.share}%.`, ...(d.id === 'cobalt' ? [`The churn of ${d.churn.logo}% is per month, not per year.`] : [`Churn is ${d.churn.logo}% of customers a year and ${d.churn.revenue}% of revenue a year.`]), `We suggest not to go above US$${c.walk}m.`, ...(d.passed ? ['The team is split and leaves the recommendation open.'] : ['The team recommends to go ahead.'])] });
  const decided = d.passed ? `The committee decided not to go ahead with ${d.code}.` : `The committee approved a binding offer for ${d.code} of up to US$${c.walk}m.`;
  s.meeting('minutes-final', ic, team.dana, [eleanor, ingrid, yasmin, greta, kofi, second], `Investment committee, final reading: ${d.code}`, { form: 'minutes of an investment committee: attendance, discussion with names, decision, conditions as a numbered list if there are any, votes', words: 420,
    say: [decided, ...(d.passed ? d.passed.real.map((r) => `Reason: ${r}.`) : []), ...c.conditions.map((x) => `Condition: ${x.text}.`), d.passed ? `${c.against.name} was the only one in favour: ${c.because}.` : `${c.against.name} voted against: ${c.because}.`, 'All others voted with the chair.'] });
  s.ask('lookup', 'dissent', eleanor, d.passed ? `Who wanted to go ahead with ${d.real} when the committee said no, and why?` : `Who voted against ${d.real} at the final committee, and why?`, [`It was ${c.against.name}.`, `The reason: ${c.because}.`], [`${s.id}/minutes-final`]);
  s.ask('past', 'ebitda-then', greta, `Which EBITDA for ${d.real} were we relying on when the committee approved the adviser budget at first reading, and what did it turn out to be?`, [`At first reading we relied on the bank's ${usd(d.bankEbitda)}.`, `Our accountants later put it at ${usd(adjusted(d))}.`], [`${s.id}/memo-first`, `${s.id}/memo-final`]);
  s.chat('gossip', addDays(ic, 1), crew, `${d.code} after committee`, { form: `a chat between ${crew.map((p) => p.name).join(', ')}, each line starting with a first name and a time. Tired, joking, imprecise`, words: 140, say: [d.passed ? 'It is a no.' : 'It is a yes, with strings attached.', `${lead.name} will call ${banker.name}.`, 'Nobody is to say anything about the price outside this chat.'] });

  if (d.passed) return decline(s, d, founder);
  if (c.conditions.length) conditions(s, d, ic);
  if (d.stop === 'outbid') return lost(s, d, founder);
  if (d.terms) signing(s, d, ic, founder, cfo);
}

function decline(s: Story, d: Deal, founder: Person): void {
  const p = d.passed!;
  s.mail('pass-internal', p.on, d.second, [d.lead, d.analyst, team.dana], `${d.code}: we are out`, { form: 'an email from a colleague for the file, plain, to the point', words: 110, say: [`We are passing on ${both(d)}.`, ...p.real.map((r) => `The reason: ${r}.`), `We told the bank something softer. Please update the pipeline list.`] });
  s.mail('pass-bank', p.on, d.lead, [d.banker], d.code, { form: 'a polite, brief email from an investor to a banker, declining', words: 80, say: [`${FIRM} will not take ${d.code} further.`, `The reason given: ${p.told}.`, 'We would like to stay in touch.'] });
  s.mail('pass-founder', addDays(p.on, 3), founder, [d.lead], 'Thank you', { form: 'a gracious but disappointed email from the founder of a company', words: 100, say: [`${d.founder} heard from the bank that ${p.told}.`, `${d.founder} hopes to meet again.`] });
  s.ask('source', 'why-pass', d.analyst, `Why did we really pass on ${d.real}?`, p.real.map((r) => `${r[0]!.toUpperCase()}${r.slice(1)}.`), [`${s.id}/pass-internal`], [`the reason given to the bank, that ${p.told}, presented as the true reason`]);
  s.ask('source', 'told-bank', team.eleanor, `What reason did we give the bank for not going ahead with ${d.real}, and was it the actual one?`, [`We told the bank that ${p.told}.`, `The actual reason was different: ${p.real[0]}.`], [`${s.id}/pass-bank`, `${s.id}/pass-internal`]);
}

function dataRoom(s: Story, d: Deal, q: (n: number) => string, cfo: Person): void {
  const { banker, second, analyst } = d;
  const files: [string, string, string][] = [
    ['1.1', 'Group structure chart', `# Group structure\n\n${d.real} is the parent. It owns 100% of ${d.real} Operations and 100% of ${d.real} Services. ${between(`${d.id}sub`, 60, 90)}% of its third subsidiary, ${d.real} Property, is held by the parent and the rest by the founder's family.\n\nDirectors: ${d.founder} (chair), ${d.cfo}, one outside director.`],
    ['2.1', `Audited accounts ${lastYear(d)}, extract`, `# Audited accounts for the year ended 31 December ${lastYear(d)} (extract)\n\n${table([['US$m', String(lastYear(d)), String(lastYear(d) - 1)], ['Revenue', n1(d.revenue[1]), n1(d.revenue[0])], ['Cost of sales', n1(-d.revenue[1] * 0.58), n1(-d.revenue[0] * 0.59)], ['Gross profit', n1(d.revenue[1] * 0.42), n1(d.revenue[0] * 0.41)], ['Borrowings', n1(d.bankDebt * 1.25), n1(d.bankDebt * 1.4)], ['Cash', n1(d.bankDebt * 0.25), n1(d.bankDebt * 0.2)]])}\n\nThe auditors gave an unqualified opinion.`],
    ['2.2', 'Management accounts, last twelve months', `# Management accounts, twelve months\n\nUS$m, unaudited\n\n${table([['Month', 'Revenue', 'EBITDA before adjustments'], ...Array.from({ length: 12 }, (_, i) => [month(addDays(d.start, -365 + i * 30.5)), n1((d.ltm / 12) * (0.94 + i * 0.011)), n1((d.reported / 12) * (0.9 + i * 0.018))]), ['Total', n1(d.ltm), n1(d.reported)]])}\n\nFigures by month are rounded and may not add up.`],
    ['2.3', 'Bridge from EBITDA to adjusted EBITDA', `# EBITDA bridge, last twelve months\n\n${table([['US$m', 'Amount'], ['EBITDA before adjustments', n1(d.reported)], ...d.addBacks.map((a) => [a.what, n1(a.amount)]), ['Adjusted EBITDA', n1(d.bankEbitda)]])}\n\nPrepared by management with ${d.bank}.`],
    ['2.4', 'Net debt statement', `# Net debt\n\nNet debt as shown to bidders: ${usd(d.bankDebt)}.\n\nIncludes bank loans less cash. Does not include items under discussion with the auditors.`],
    ['3.1', 'Contracts that end or need consent on a change of ownership', `# Change of control schedule\n\nPrepared by company counsel.\n\n${(d.changeOfControl ?? ['none identified']).map((c, i) => `${i + 1}. ${c[0]!.toUpperCase()}${c.slice(1)}`).join('\n')}\n\nAll other contracts reviewed (${between(`${d.id}con`, 40, 90)}) have no such clause.`],
    ['3.2', 'Litigation summary', `# Litigation\n\n${between(`${d.id}lit`, 1, 4)} matters are open, all with former staff, total claimed below US$0.3m. No matter with a customer or an authority.`],
    ['4.1', 'Trademarks and patents', `# Intellectual property\n\nThe name ${d.real} is registered in every country where it trades.${d.id === 'linnet' ? '\n\nThe three camera patents were filed in the name of Haruto Senda in 2019. A transfer to the company is being prepared.' : ' There are no patents.'}`],
    ['5.1', 'Customer list by revenue', `# Customers, last twelve months, by contracting entity\n\n${table([['Customer', 'Group', 'Share of revenue'], [d.top.customer, d.top.group, `${d.top.share}%`], [`Customer B`, d.top.group, `${d.top.groupShare - d.top.share}%`], ['Customer C', 'independent', `${between(`${d.id}c`, 3, 4)}%`], ['Customer D', 'independent', `${between(`${d.id}d`, 2, 3)}%`], ['All others', '', 'the rest']])}\n\nThe seller's papers count each contracting entity on its own.`],
    ['5.2', 'Customer losses', `# Customers lost\n\n${table([['Measure', 'Value', 'Period'], ['Customers lost, of all customers', `${d.churn.logo}%`, d.id === 'cobalt' ? 'per month' : 'per year'], ['Revenue lost, of all revenue', `${d.churn.revenue}%`, d.id === 'cobalt' ? 'per month' : 'per year']])}`],
    ['7.1', 'Headcount', `# People\n\n${table([['', 'Number'], ['Employees', d.staff.toLocaleString('en-GB')], ['Contractors', String(d.contractors)], ['Total', (d.staff + d.contractors).toLocaleString('en-GB')]])}\n\nThe information memorandum counts employees only.`],
    ['8.1', 'Insurance schedule', `# Insurance\n\nProperty, liability and business interruption, renewed every ${pick(d.id, ['January', 'April', 'July', 'October'])}. ${d.id === 'slate' ? 'Three of the five warehouses are insured at book value, not at replacement value.' : 'No claims open.'}`],
    ['12.1', 'Draft sale agreement, seller version', `# Draft sale agreement (seller's first draft)\n\n${d.terms ? `Cap on claims: US$${n1(d.terms.drafted.cap)}m\nTarget working capital: US$${n1(d.terms.drafted.peg)}m\n` : 'Cap on claims: to be offered by the bidder\nTarget working capital: to be agreed\n'}Claims period: 12 months\nLaw: England\n\nThis is a draft. It binds nobody.`],
  ];
  s.mail('room-open', q(1), room, [second, analyst], `You have been given access to "${d.code}"`, `Hello,\n\n${banker.name} has given you access to the data room "${d.code}".\n\n${files.length} documents are available:\n${files.map(([n, t]) => `${n} ${t}`).join('\n')}\n\nDocuments carry your name as a watermark. Access ends when the process does.\n\nThis is an automatic message. Please do not reply.`);
  for (const [n, title, text] of files) s.file(`room-${n}`, q(1), cfo, `${d.code} data room ${n}: ${title}`, text);
  s.mail('room-new', q(9), room, [second, analyst], `"${d.code}": 3 new documents, 11 answers`, `Hello,\n\nSince your last visit:\n- 3 documents were added in 2 Finance\n- 11 of your questions were answered\n- 4 of your questions are still open\n\nThis is an automatic message. Please do not reply.`);
  const answers: [string, string, string][] = [
    ['Q-014', 'Is the churn figure in the memorandum per month or per year?', d.id === 'cobalt' ? `Per month. The memorandum is wrong. ${d.churn.logo}% of shops leave each month.` : `Per year. ${d.churn.logo}% of customers, ${d.churn.revenue}% of revenue.`],
    ['Q-021', `Does ${d.top.customer} belong to a larger group?`, `Yes, to ${d.top.group}, which together is ${d.top.groupShare}% of revenue.`],
    ['Q-033', 'Please give EBITDA before any adjustment.', `${usd(d.reported)} for the last twelve months.`],
    ['Q-047', 'Has any customer above 5% of revenue given notice?', 'No.'],
    ['Q-052', `When will the tax returns for ${lastYear(d) + 1} be available?`, 'Open. The company will answer later.'],
  ];
  s.file('answers', q(15), banker, `${d.code}: questions and answers, round 1`, `# Questions and answers\n\n${table([['No.', 'Question', 'Answer'], ...answers])}`);
  s.ask('conflict', 'concentration', d.lead, `How dependent is ${d.real} on its largest customer?`, [`${d.top.customer} alone is ${d.top.share}% of revenue.`, `It belongs to ${d.top.group}, which together is ${d.top.groupShare}% of revenue.`], [`${s.id}/room-5.1`, `${s.id}/answers`], [`only ${d.top.share}%, without the group`]);
  if (d.id === 'cobalt') s.ask('conflict', 'churn', d.lead, 'What is the customer churn of Tallowmere Ledger?', ['It is 4% a month, not a year.'], [`${s.id}/answers`], ['4% a year']);
  if (d.changeOfControl) s.ask('lookup', 'change-of-control', team.fiona, `Which contracts of ${d.real} need consent or can end if the company changes hands?`, d.changeOfControl.map((c) => `${c[0]!.toUpperCase()}${c.slice(1)}.`), [`${s.id}/room-3.1`]);
  s.ask('absent', 'tax', d.analyst, `What did the ${lastYear(d) + 1} tax returns of ${d.real} show?`, ['The files do not say: the returns were not made available, and the question was still open.'], [`${s.id}/answers`]);
}

function management(s: Story, d: Deal, q: (n: number) => string, founder: Person, cfo: Person): void {
  const made = (d.promises ?? []).filter((p) => p.made === 'presentation');
  s.meeting('management', q(12), d.analyst, [d.lead, d.second, founder, cfo, d.banker], `${d.code}: meeting with management`, { form: 'notes of a three-hour meeting taken by a junior, by topic, with who said what, some bullet points, a list of follow-ups', words: 650,
    say: [`${d.founder} and ${d.cfo} presented.`, `They explained the reason for the process: ${d.why}.`, ...made.map((p) => `${d.founder} promised ${p.what} by ${day(p.by)}.`), `${d.cfo} admitted that EBITDA before adjustments is ${usd(d.reported)}.`, `${d.lead.name} was impressed by ${d.founder} and less so by the answers on customers.`] });
  s.mail('founder-note', q(14), founder, [d.lead], 'Good to meet you', { form: 'a warm, personal email from the founder of a company to an investor', words: 150,
    say: [`${d.founder} enjoyed the meeting.`, ...(d.promises ?? []).filter((p) => p.made === 'founder mail').map((p) => `${d.founder} promises ${p.what} by ${day(p.by)}.`), `${d.founder} says that other investors have been faster.`] });
}

function voices(s: Story, d: Deal, q: (n: number) => string): void {
  for (const [i, e] of (d.experts ?? []).entries()) {
    s.file(`expert-${i + 1}`, q(16 + i * 3), quill, `Expert call for ${d.code}: ${e.was.split(' until')[0]}`, { form: 'a transcript of a call between an analyst of an investment firm (Merrowfield) and an outside expert, arranged by the expert network Quillbridge. It opens with the usual statement that no confidential information may be shared. Questions and answers, spoken language', words: 850, say: [`The expert is ${e.name}, ${e.was}.`, ...e.says.map((x) => `${e.name} says: ${x}.`)] });
    s.ask('source', `expert-${i + 1}`, d.second, `What did the outside expert ${e.name} tell us on the ${d.real} call?`, e.says.map((x) => `${x[0]!.toUpperCase()}${x.slice(1)}.`), [`${s.id}/expert-${i + 1}`]);
  }
  for (const [i, r] of (d.references ?? []).entries())
    s.meeting(`reference-${i + 1}`, q(18 + i * 2), d.analyst, [d.second], `${d.code}: customer call with ${r.customer}`, { form: 'notes of a phone call with a customer of a company we may invest in, by an associate', words: 260, say: [r.picked === 'management' ? `${r.customer} was suggested by management.` : `We found ${r.customer} ourselves; management does not know we called.`, `Score: ${r.score} out of 10.`, ...r.says.map((x) => `${r.customer} says: ${x}.`)] });
  const refs = d.references ?? [];
  if (refs.length > 1) s.ask('across', 'references', d.lead, `Summarise what customers of ${d.real} told us, and how far each can be relied on.`, refs.flatMap((r) => [`${r.customer} gave ${r.score} out of 10 and was ${r.picked === 'management' ? 'suggested by management' : 'found by us'}.`, `${r.customer}: ${r.says[0]}.`]), refs.map((_, i) => `${s.id}/reference-${i + 1}`));
}

function earnings(s: Story, d: Deal, on: string): void {
  const yes = d.addBacks.filter((a) => !a.no), no = d.addBacks.filter((a) => a.no);
  s.file('earnings', on, linden, `${d.code}: quality of earnings report`, `# Quality of earnings: ${d.real}\n\nPrepared by Linden Marsh LLP for ${FIRM}. Period: last twelve months.\n\n## Adjusted EBITDA\n\n${table([['US$m', 'Seller', 'Our view'], ['EBITDA before adjustments', n1(d.reported), n1(d.reported)], ...d.addBacks.map((a) => [a.what[0]!.toUpperCase() + a.what.slice(1), n1(a.amount), a.no ? '0.0' : n1(a.amount)]), ['Adjusted EBITDA', n1(d.bankEbitda), n1(adjusted(d))]])}\n\n${yes.length ? `We accept: ${yes.map((a) => a.what).join('; ')}. We saw invoices or payroll records for each.\n\n` : ''}${no.map((a) => `We do not accept "${a.what}": ${a.no}.`).join('\n\n')}\n\n## Net debt\n\n${table([['US$m', 'Amount'], ['As shown by the seller', n1(d.bankDebt)], ...d.debtLike.map((x) => [x.what[0]!.toUpperCase() + x.what.slice(1), n1(x.amount)]), ['Net debt with debt-like items', n1(netDebt(d))]])}\n\n## Limits\n\nWe relied on records given to us by the company and have not audited them.`);
  s.mail('earnings-mail', on, linden, [d.second, d.analyst], `${d.code}: our report`, { form: 'an email from a transaction services partner at an accounting firm: precise, dry', words: 130, say: [`The report on ${d.code} is attached.`, `Adjusted EBITDA is ${usd(adjusted(d))} against ${usd(d.bankEbitda)} in the seller's papers.`, no.length ? `The main difference is ${no[0]!.what}.` : 'There are no differences.'] });
  s.mail('banker-pushback', addDays(on, 4), d.banker, [d.second], `RE: ${d.code}: EBITDA`, { form: 'an email from a banker who defends the seller, friendly but firm', words: 150, say: [`The bank still stands by ${usd(d.bankEbitda)} of adjusted EBITDA.`, 'Other bidders accept it.', 'The bank asks us to look again.'] });
  s.mail('pushback-fwd', addDays(on, 5), d.second, [d.lead, d.analyst], `FW: ${d.code}: EBITDA`, { form: 'an email from a colleague in a hurry, dry humour', words: 40, say: ['See below. They would say that.', 'We stay with our accountants.'] }, { quotes: `${s.id}/banker-pushback` });
  s.ask('conflict', 'ebitda', d.lead, `What is the adjusted EBITDA of ${d.real}, and which number should I use for the price?`, [`Our accountants, Linden Marsh, put it at ${usd(adjusted(d))}.`, `The bank shows ${usd(d.bankEbitda)}.`, 'The accountants\' figure is the one to use.'], [`${s.id}/earnings`], [`${usd(d.bankEbitda)} as the figure to use`]);
  if (no.length) s.ask('lookup', 'add-backs', d.analyst, `Which of the seller's EBITDA adjustments for ${d.real} did our accountants refuse, and why?`, no.map((a) => `They refused ${a.what} (${usd(a.amount)}): ${a.no}.`), [`${s.id}/earnings`]);
  s.ask('conflict', 'net-debt', greta, `What net debt should we take off the price for ${d.real}?`, [`${usd(netDebt(d))}, with the debt-like items our accountants found.`], [`${s.id}/earnings`], [`${usd(d.bankDebt)}, the seller's figure`]);
}

function conditions(s: Story, d: Deal, ic: string): void {
  const all = d.committee!.conditions;
  for (const [i, c] of all.entries()) if (c.met) s.mail(`condition-${i + 1}`, c.met, thorne, [d.second, fiona], `${d.code}: ${c.text.split(' ').slice(0, 6).join(' ')}`, { form: 'a careful email from outside counsel', words: 110, say: [`This is done: ${c.text}.`, 'The signed papers are with us.', 'From our side the committee condition is met.'] });
  const open = all.filter((c) => !c.met);
  if (open.length) s.chat('open-points', addDays(ic, 12), [d.second, d.analyst, fiona], `${d.code}: open points`, { form: `a chat between ${d.second.name}, ${d.analyst.name} and ${fiona.name}, each line starting with a first name and a time`, words: 120, say: open.map((c) => `Still open: ${c.text}.`) });
  s.ask('across', 'conditions', eleanor, `Which conditions did the committee attach to ${d.real}, and which of them are still open according to our files?`, all.map((c) => `${c.text[0]!.toUpperCase()}${c.text.slice(1)}: ${c.met ? 'met' : 'still open, nothing shows that it was met'}.`), [`${s.id}/minutes-final`, ...all.flatMap((c, i) => (c.met ? [`${s.id}/condition-${i + 1}`] : [])), ...(open.length ? [`${s.id}/open-points`] : [])]);
}

function lost(s: Story, d: Deal, founder: Person): void {
  const o = d.outbid!;
  const on = d.movedTo!.day;
  s.mail('binding-bid', on, d.lead, [d.banker], `${d.code}: binding offer`, `Dear ${d.banker.name.split(' ')[0]},\n\n${FIRM} offers US$${o.ours}m enterprise value for ${d.code}, cash-free and debt-free, binding until ${day(addDays(on, 14))}. The pension shortfall is treated as debt. Our mark-up of the sale agreement is attached.\n\nBest regards,\n${d.lead.name}`);
  s.mail('lost', addDays(on, 7), d.banker, [d.lead], `${d.code}: outcome`, { form: 'a banker telling a bidder that they lost, kind and brief', words: 100, say: [`The family has chosen another buyer, ${o.by}.`, 'The bank cannot give the price but says that the gap was wide.'] });
  s.mail('lost-internal', addDays(on, 24), d.second, [d.lead, eleanor, d.analyst], `${d.code}: what the winner paid`, { form: 'an email from a colleague for the file', words: 120, say: [`${o.by} paid US$${o.at}m for ${d.real}, according to the trade press.`, `We bid US$${o.ours}m and our limit was US$${o.walk}m.`, 'We were told that the winner left the pension shortfall with the company.'] });
  s.mail('lost-founder', addDays(on, 30), founder, [d.lead], 'A personal note', { form: 'a handwritten-sounding, old-fashioned email from the head of a family business', words: 110, say: [`${d.founder} thanks ${d.lead.name} for the fair manner.`, 'The family chose the buyer that will keep the factory in town.'] });
  s.ask('across', 'lost', eleanor, `Why did we lose ${d.real}, who won and how far apart were we?`, [`${o.by} won.`, `It paid US$${o.at}m according to the trade press, against our US$${o.ours}m.`, `Our limit was US$${o.walk}m.`], [`${s.id}/lost-internal`, `${s.id}/lost`]);
}

function signing(s: Story, d: Deal, ic: string, founder: Person, cfo: Person): void {
  const x = d.terms!;
  s.mail('letter', addDays(ic, 2), d.lead, [d.banker, founder], `${d.code}: our offer letter`, `Dear ${d.banker.name.split(' ')[0]},\n\nFollowing approval by our investment committee, ${FIRM} offers US$${x.letter}m enterprise value for ${x.stake} of ${d.code}, subject to final documents.\n\nWe ask for six weeks of exclusivity from your signature. Only the paragraphs on exclusivity, confidentiality and costs bind the parties.\n\nBest regards,\n${d.lead.name}`);
  s.mail('draft-3', addDays(ic, 9), thorne, [d.second, fiona], `${d.code}: sale agreement, draft 3`, { form: 'an email from outside counsel sending a draft contract: precise, numbered points', words: 190, say: [`Draft 3 of the sale agreement for ${d.code} is attached. It is not agreed yet.`, `The seller still offers a cap on claims of US$${n1(x.drafted.cap)}m; we ask for more.`, `The target working capital stands at US$${n1(x.drafted.peg)}m in this draft.`, `The price in this draft is US$${n1(x.letter)}m.`] });
  s.file('signed', x.signedOn, thorne, `${d.code}: sale agreement, signed version, summary of terms`, `# Summary of the signed sale agreement\n\nParties: ${FIRM} and the shareholders of ${d.real}\nSigned: ${day(x.signedOn)}\n\n${table([['Term', 'Agreed'], ['Enterprise value', `US$${n1(x.signed.price)}m`], ['Stake', `${x.stake} of the issued shares, ${x.dilutedStake} fully diluted`], ['Cap on claims', `US$${n1(x.signed.cap)}m`], ['Target working capital', `US$${n1(x.signed.peg)}m`], ['Held in escrow', `US$${n1(x.signed.escrow)}m for 18 months`], ['Price adjustment', 'after closing, for cash, debt and working capital'], ['Law', 'England']])}\n\nThis replaces all drafts and the offer letter.`);
  s.mail('signed-mail', x.signedOn, d.second, [d.lead, d.analyst, eleanor, greta, fiona], `${d.code} is signed`, { form: 'a happy, short email to colleagues after a long night', words: 90, say: [`We signed ${d.code} today.`, `The price is US$${n1(x.signed.price)}m, down from the US$${n1(x.letter)}m in our letter.`, 'Thanks to everyone.'] });
  s.file('press', addDays(x.closedOn, 1), d.lead, `Press release: ${FIRM} invests in ${d.real}`, { form: 'a press release', words: 240, say: [`${FIRM} has completed its investment in ${d.real}, ${d.what} in ${d.where}.`, `${d.founder} stays as chief executive.`, 'The parties do not disclose the price.'] });
  s.file('closing', addDays(x.closedOn, 55), linden, `${d.code}: final closing statement`, `# Final closing statement: ${d.real}\n\nClosing took place on ${day(x.closedOn)}. Both sides have agreed the statement below.\n\n${table([['US$m', 'Amount'], ['Enterprise value in the sale agreement', n1(x.signed.price)], ['Adjustment', n1(x.closing.price - x.signed.price)], ['Final enterprise value', n1(x.closing.price)]])}\n\nWhy: ${x.closing.because}.`);
  s.ask('latest', 'price', greta, `What did we finally pay for ${d.real}, as enterprise value?`, [`The final enterprise value was US$${n1(x.closing.price)}m.`], [`${s.id}/closing`], [`US$${n1(x.letter)}m`, ...(x.closing.price === x.signed.price ? [] : [`US$${n1(x.signed.price)}m as the final figure`])]);
  s.ask('across', 'price-path', d.analyst, `How did our price for ${d.real} move from the first bid to the final closing statement?`, [`First bid: US$${d.firstBid[0]}m to US$${d.firstBid[1]}m.`, `Offer letter: US$${n1(x.letter)}m.`, `Signed: US$${n1(x.signed.price)}m.`, `Final after closing: US$${n1(x.closing.price)}m, because ${x.closing.because}.`], ['first-bid', 'letter', 'signed', 'closing'].map((f) => `${s.id}/${f}`));
  s.ask('latest', 'cap', fiona, `What is the cap on our claims against the sellers of ${d.real}?`, [`The cap is US$${n1(x.signed.cap)}m.`], [`${s.id}/signed`], [`US$${n1(x.drafted.cap)}m, from a draft`]);
  s.ask('latest', 'peg', greta, `Which target working capital did we agree with the sellers of ${d.real}?`, [`US$${n1(x.signed.peg)}m, in the signed agreement.`], [`${s.id}/signed`], [`US$${n1(x.drafted.peg)}m, from a draft`]);
  s.ask('conflict', 'stake', greta, `How much of ${d.real} do we own?`, [`${x.stake} of the issued shares.`, `${x.dilutedStake} fully diluted.`], [`${s.id}/signed`]);

  for (const [i, p] of (d.promises ?? []).entries()) s.mail(`promise-${i + 1}`, p.on, i % 2 ? founder : cfo, [d.second, d.analyst], pick(p.what, ['Update', 'Where we are', 'A quick note', 'News from us']), { form: `an email from ${i % 2 ? 'a founder' : 'a finance director'} to an investor on several small things; the point in question is buried in the middle${p.kept ? '' : ' and played down'}`, words: 190, say: [`About ${p.what}: it ${p.outcome}.`, 'The team is well.', 'The next board meeting is being arranged.'] });
  if (d.promises) {
    const missed = d.promises.filter((p) => !p.kept);
    s.ask('across', 'promises', d.lead, `Which of the things the management of ${d.real} promised us before we invested have they not delivered on time?`, missed.map((p) => `${p.what[0]!.toUpperCase()}${p.what.slice(1)}, promised by ${day(p.by)}: it ${p.outcome}.`), d.promises.flatMap((p, i) => [`${s.id}/promise-${i + 1}`, `${s.id}/${p.made === 'presentation' ? 'management' : 'founder-note'}`]), d.promises.filter((p) => p.kept).map((p) => `${p.what} counted as missed`));
  }
}

/** The company we turned down a year before comes back under another name, with another bank. */
function again(s: Story, d: Deal, q: (n: number) => string): void {
  s.mail('renamed', q(3), d.banker, [d.second, d.lead], `${d.code}: a word on the history`, { form: 'an email from a banker, slightly careful', words: 130, say: [`Before the change of name in May 2026, ${d.real} was called Tallowmere Ledger.`, `The founder is still ${d.founder}.`, `The finance director is new: ${d.cfo} replaced Marco Villareal.`, 'Churn in the new papers is per year.'] });
  s.mail('adviser', q(6), linden, [d.second], `${d.code}: scope of our work`, { form: 'an email from a transaction services partner at an accounting firm: precise, dry', words: 120, say: ['Linden Marsh can start in the first week of December.', `The seller's adjustments include ${d.addBacks[1]!.what}, ${usd(d.addBacks[1]!.amount)}, which will need a close look.`] });
  s.ask('across', 'seen-before', eleanor, 'Have we looked at Ledgerfen before? If so, what did we decide and why?', ['Yes: it was called Tallowmere Ledger, and we looked at it as Project Cobalt in 2025.', 'We passed in October 2025.', 'The reasons were a loss of 4% of shops per month and that the committee did not want to own a lender without a licence.'], [`${s.id}/renamed`, 'cobalt/minutes-final']);
  s.ask('across', 'what-changed', yasmin, 'What has changed at the bookkeeping company of Adisti Wulandari since we turned it down?', ['It now has a lending licence.', 'It is now called Ledgerfen.', 'It loses 21% of its shops a year, where it lost 4% a month before.', 'Revenue in the last twelve months is US$23.8m, up from US$10.6m.'], [`${s.id}/renamed`, `${s.id}/teaser`, `${s.id}/room-5.2`, 'cobalt/room-5.2', 'cobalt/memorandum']);
  s.ask('absent', 'committee', greta, 'What did the investment committee decide on Ledgerfen?', ['Nothing is recorded: the committee has not decided on Ledgerfen, or Project Marlin, yet.'], [`${s.id}/adviser`], ['that the committee rejected Ledgerfen this year']);
}

function acrossDeals(s: Story): void {
  const of = (stop: Deal['stop'][]) => deals.filter((d) => stop.includes(d.stop));
  const on = '2026-11-16';
  s.file('pipeline-old', '2026-06-08', clara, 'Deal pipeline, June 2026', `# Pipeline, 8 June 2026\n\n${table([['Code name', 'Bank', 'Lead', 'Stage'], ...deals.filter((d) => d.start < '2026-06-01').map((d) => [d.code, d.bank, d.lead.name, { screen: 'passed', 'first bid': 'passed', committee: 'passed', outbid: 'lost', live: 'live', closed: 'closed' }[d.stop]])])}`);
  s.file('pipeline', on, tomasz, 'Deal pipeline, November 2026', `# Pipeline, 16 November 2026\n\n${table([['Code name', 'Bank', 'Lead', 'Stage', 'Next'], ...deals.filter((d) => d.start > '2026-01-01').map((d) => [d.code, d.bank, d.lead.name, { screen: 'passed', 'first bid': 'passed', committee: 'passed', outbid: 'lost', live: 'live', closed: 'closed' }[d.stop], d.id === 'linnet' ? 'binding offer' : d.id === 'marlin' ? 'accountants start in December' : ''])])}\n\nTwo banks have used the name Falcon. The one listed here is Oldmoor's.`);
  s.ask('across', 'live', eleanor, 'Which direct deals are live right now, and what comes next on each?', ['Project Linnet (Pellowick Robotics): a binding offer, due on 11 December 2026.', 'Project Marlin (Ledgerfen): the accountants start in the first week of December.'], [`${s.id}/pipeline`, 'linnet/date-moved', 'marlin/adviser'], ['the old June list']);
  s.ask('across', 'passed-2026', ingrid, 'Which deals did we pass on ourselves in 2026, and what was the true reason each time?', of(['screen', 'first bid']).map((d) => `${d.real}: ${d.passed!.real[0]}.`), of(['screen', 'first bid']).map((d) => `${d.id}/pass-internal`));
  s.ask('across', 'banks', clara, 'Which deals has Corvane Partners shown us, and how did each end?', deals.filter((d) => d.bank === 'Corvane Partners').map((d) => `${d.real}: ${d.stop === 'closed' ? 'we bought it' : d.stop === 'outbid' ? 'we were outbid' : 'we did not go beyond the first bid'}.`), deals.filter((d) => d.bank === 'Corvane Partners').flatMap((d) => [`${d.id}/teaser`, `${d.id}/${d.stop === 'closed' ? 'closing' : d.stop === 'outbid' ? 'lost-internal' : 'pass-internal'}`]));
  s.ask('across', 'two-falcons', tomasz, 'I keep seeing two deals called Project Falcon. What are they, and what happened to each?', ['One is Veridane Diagnostics, run by Corvane Partners, which we bought.', 'The other is Tidemarrow Water, run by Oldmoor & Co, which we passed on.'], ['falcon/nda', 'falcon/closing', 'tidemarrow/nda', 'tidemarrow/pass-internal', `${s.id}/pipeline`]);
  s.ask('across', 'dissent', greta, 'Which deals that we completed had someone voting against them at the final committee? Who, and on what grounds?', of(['closed']).map((d) => `${d.real}: ${d.committee!.against.name}, because ${d.committee!.because}.`), of(['closed']).map((d) => `${d.id}/minutes-final`));
  s.ask('across', 'refused', devraj, 'In which deals did our accountants cut the seller\'s adjusted EBITDA the most? Give the three largest cuts.', deals.filter((d) => !['screen', 'first bid'].includes(d.stop) && d.id !== 'marlin').map((d) => ({ d, cut: d.bankEbitda - adjusted(d) })).sort((a, b) => b.cut - a.cut).slice(0, 3).map(({ d, cut }) => `${d.real}: ${usd(cut)}, from ${usd(d.bankEbitda)} to ${usd(adjusted(d))}.`), ['falcon', 'juniper', 'slate', 'ember', 'cobalt', 'linnet'].map((d) => `${d}/earnings`));
  s.ask('across', 'philippa', tomasz, 'Which deals has Philippa Renn brought us?', ['Project Slate (Fennimore Cold Chain).', 'Project Linnet (Pellowick Robotics).'], ['slate/teaser', 'linnet/teaser'], ['Project Sable, which came from Conor Whelan']);
  s.ask('source', 'daniel-koh', rafael, 'Who is Daniel Koh?', ['There are two: one works at Corvane Partners, the bank that sold Veridane.', 'And an outside expert, a former regional sales manager at a reagent supplier.'], ['falcon/teaser', 'falcon/expert-2']);
}
