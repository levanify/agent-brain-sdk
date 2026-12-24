/** Listed companies: results, what brokers make of them, what we think, and how each of these moves over five quarters. */
import { brokerFirm, brokers, team } from './cast.js';
import { addDays, between, day, n1, pick, table, type Person, type Story, type World } from './world.js';

const { martin, priyanka, joonho, rafael, eleanor } = team;
type Broker = keyof typeof brokers;
type Rating = 'Buy' | 'Hold' | 'Sell';

interface Listed {
  id: string; name: string; ticker: string; domain: string; what: string; analyst: Person; chief: string; finance: string; yearEnd: string;
  revenue: number; growth: [number, number, number, number, number]; eps: number; charge: { quarter: number; amount: number; what: string };
  /** What the company expects of revenue growth for its year, said with each result. */
  expects: [string, string, string, string, string]; news: [string, string, string, string, string];
  brokers: Record<Broker, { rating: [Rating, Rating, Rating, Rating, Rating]; target: [number, number, number, number, number]; why: string }>;
  ours: { on: string; view: 'positive' | 'neutral' | 'negative'; target: number; why: string }[];
  promise: { what: string; outcome: string; kept: boolean }; split?: { on: string; ratio: number };
}

const listed: Listed[] = [
  { id: 'orrin', name: 'Orrinfield Semiconductor', ticker: 'ORRN', domain: 'orrinfield.example', what: 'chips for electric car chargers', analyst: priyanka, chief: 'Delphine Marchetti', finance: 'Oscar Yuen', yearEnd: '31 December', revenue: 412, growth: [6, 9, 12, 8, 3], eps: 1.42, charge: { quarter: 3, amount: 0.38, what: 'closing the older factory in Dresden' },
    expects: ['14% to 16%', '18% to 20%', '20% to 22%', '15% to 17%', '9% to 11%'], news: ['orders from bus depots doubled', 'a second supplier of silicon carbide was signed', 'the new factory in Penang started trial production', 'two large customers pushed orders into next year', 'stock at distributors rose to 19 weeks'],
    brokers: { brightmoor: { rating: ['Buy', 'Buy', 'Buy', 'Buy', 'Hold'], target: [88, 97, 112, 104, 78], why: 'the charger market grows whatever happens to car sales' }, calloway: { rating: ['Hold', 'Hold', 'Buy', 'Hold', 'Hold'], target: [74, 80, 105, 90, 71], why: 'the shares already price in the good news' }, nordhavn: { rating: ['Sell', 'Sell', 'Sell', 'Sell', 'Sell'], target: [51, 55, 60, 58, 49], why: 'Chinese makers will halve the price of these chips by 2028' }, sable: { rating: ['Buy', 'Buy', 'Buy', 'Buy', 'Buy'], target: [92, 101, 120, 115, 95], why: 'the Penang factory lifts the margin by five points' } },
    ours: [{ on: '2025-11-12', view: 'neutral', target: 80, why: 'we wait for proof that the Penang factory works' }, { on: '2026-03-04', view: 'positive', target: 110, why: 'bus depots are a new market that brokers leave out' }, { on: '2026-08-19', view: 'negative', target: 70, why: 'customers push orders out and stock builds up at distributors' }], promise: { what: 'full production in Penang by the end of June 2026', outcome: 'was reached only in October 2026', kept: false } },
  { id: 'vantry', name: 'Vantry Logistics', ticker: 'VNTR', domain: 'vantry.example', what: 'parcel delivery for online shops', analyst: joonho, chief: 'Magnus Oyelowo', finance: 'Beata Kranz', yearEnd: '31 March', revenue: 980, growth: [3, 11, -6, 4, 5], eps: 2.1, charge: { quarter: 2, amount: 0.55, what: 'a fine from the competition authority' },
    expects: ['5% to 7%', '5% to 7%', '4% to 5%', '6% to 8%', '7% to 9%'], news: ['a contract with the marketplace Shopwell was renewed for three years', 'the Christmas season was the best ever', 'fuel costs took two points of margin', 'parcel lockers passed 10,000', 'drivers in Poland agreed to a two-year pay deal'],
    brokers: { brightmoor: { rating: ['Hold', 'Hold', 'Hold', 'Buy', 'Buy'], target: [118, 125, 110, 140, 70], why: 'lockers cut the cost of each delivery by a third' }, calloway: { rating: ['Buy', 'Buy', 'Hold', 'Buy', 'Buy'], target: [140, 150, 120, 146, 76], why: 'online shopping grows faster than parcel capacity' }, nordhavn: { rating: ['Hold', 'Hold', 'Sell', 'Hold', 'Hold'], target: [115, 120, 92, 116, 59], why: 'wages rise faster than prices' }, sable: { rating: ['Buy', 'Buy', 'Buy', 'Buy', 'Buy'], target: [150, 160, 142, 158, 82], why: 'the shares are the cheapest in the sector' } },
    ours: [{ on: '2025-12-03', view: 'positive', target: 145, why: 'lockers are ahead of plan' }, { on: '2026-06-17', view: 'positive', target: 150, why: 'the fine is behind it and prices went up' }], promise: { what: '10,000 parcel lockers by the end of September 2026', outcome: 'was passed in July 2026', kept: true }, split: { on: '2026-10-05', ratio: 2 } },
  { id: 'quell', name: 'Quellmark Pharma', ticker: 'QLMK', domain: 'quellmark.example', what: 'medicines for rare skin diseases', analyst: priyanka, chief: 'Dr Ivo Stanek', finance: 'Harriet Boll', yearEnd: '31 December', revenue: 265, growth: [2, 4, 5, 14, 9], eps: 0.88, charge: { quarter: 1, amount: 0.61, what: 'writing off a failed eczema trial' },
    expects: ['8% to 10%', '8% to 10%', '10% to 12%', '19% to 22%', '24% to 26%'], news: ['the eczema trial failed', 'the regulator accepted the application for Velorin', 'Velorin was approved on 24 April 2026', 'Velorin sold US$31m in its first quarter', 'Velorin was approved in Japan'],
    brokers: { brightmoor: { rating: ['Hold', 'Hold', 'Hold', 'Buy', 'Buy'], target: [40, 34, 38, 62, 70], why: 'Velorin can reach sales of US$600m a year' }, calloway: { rating: ['Sell', 'Sell', 'Hold', 'Hold', 'Hold'], target: [28, 24, 35, 50, 57], why: 'one medicine makes up most of the value' }, nordhavn: { rating: ['Buy', 'Hold', 'Buy', 'Buy', 'Buy'], target: [48, 36, 47, 66, 74], why: 'larger drug makers will want to buy it' }, sable: { rating: ['Hold', 'Sell', 'Sell', 'Hold', 'Hold'], target: [39, 25, 27, 46, 52], why: 'insurers will push the price of Velorin down' } },
    ours: [{ on: '2025-11-26', view: 'negative', target: 26, why: 'the only late-stage project failed' }, { on: '2026-05-06', view: 'neutral', target: 45, why: 'approval came with a warning label' }, { on: '2026-08-26', view: 'positive', target: 72, why: 'doctors prescribe Velorin faster than any broker expected' }], promise: { what: 'a partner for Asia by the end of 2026', outcome: 'is still being talked about', kept: false } },
  { id: 'hallam', name: 'Hallamshore Utilities', ticker: 'HLMS', domain: 'hallamshore.example', what: 'water and waste water in the north of England', analyst: joonho, chief: 'Prudence Alcott', finance: 'Neil Farquhar', yearEnd: '31 March', revenue: 540, growth: [1, 0, 1, 2, 1], eps: 0.63, charge: { quarter: 0, amount: 0.12, what: 'a penalty for spills into rivers' },
    expects: ['2% to 3%', '2% to 3%', '3% to 4%', '3% to 4%', '3% to 4%'], news: ['the regulator fined it for spills', 'a dry winter cut volumes', 'the regulator let prices rise by 21% over five years', 'a bond of US$400m was sold', 'leaks fell to the lowest level in ten years'],
    brokers: { brightmoor: { rating: ['Hold', 'Hold', 'Buy', 'Buy', 'Buy'], target: [31, 30, 38, 39, 40], why: 'the price ruling was better than feared' }, calloway: { rating: ['Hold', 'Hold', 'Hold', 'Hold', 'Hold'], target: [30, 30, 34, 34, 35], why: 'it is a bond in disguise' }, nordhavn: { rating: ['Buy', 'Buy', 'Buy', 'Hold', 'Hold'], target: [36, 35, 41, 40, 40], why: 'the dividend is safe' }, sable: { rating: ['Sell', 'Sell', 'Sell', 'Sell', 'Hold'], target: [24, 23, 27, 28, 33], why: 'the pipes need far more money than it admits' } },
    ours: [{ on: '2026-02-11', view: 'neutral', target: 33, why: 'the price ruling is unknown' }, { on: '2026-06-24', view: 'positive', target: 41, why: 'the price ruling pays for the new pipes' }], promise: { what: 'no serious spill in the year to March 2026', outcome: 'was broken by a spill near Whitby in January 2026', kept: false } },
  { id: 'mirela', name: 'Mirelune Beauty', ticker: 'MRLN', domain: 'mirelune.example', what: 'skin care sold in its own shops and online', analyst: priyanka, chief: 'Seraphine Okafor', finance: 'Luc Desrosiers', yearEnd: '30 June', revenue: 330, growth: [7, 15, -9, 6, 8], eps: 1.05, charge: { quarter: 4, amount: 0.22, what: 'leaving the Russian market for good' },
    expects: ['10% to 12%', '11% to 13%', '11% to 13%', '13% to 15%', '13% to 15%'], news: ['sales in China fell for the first time', 'the winter collection sold out', 'twelve shops opened in India', 'a sun cream was recalled in France', 'online sales passed half of the total'],
    brokers: { brightmoor: { rating: ['Buy', 'Buy', 'Hold', 'Hold', 'Buy'], target: [64, 72, 60, 61, 73], why: 'India can replace China' }, calloway: { rating: ['Buy', 'Buy', 'Buy', 'Hold', 'Hold'], target: [66, 74, 71, 62, 65], why: 'the brand has never been stronger' }, nordhavn: { rating: ['Hold', 'Hold', 'Hold', 'Sell', 'Hold'], target: [55, 60, 56, 44, 54], why: 'recalls hurt trust in a skin care brand more than in others' }, sable: { rating: ['Hold', 'Buy', 'Buy', 'Buy', 'Buy'], target: [58, 70, 69, 66, 77], why: 'online sales earn twice the margin' } },
    ours: [{ on: '2026-01-14', view: 'positive', target: 74, why: 'the winter collection shows that prices can go up' }, { on: '2026-09-23', view: 'neutral', target: 63, why: 'the recall in France may spread' }], promise: { what: '30 shops in India by the end of 2026', outcome: 'stands at 26 in November 2026', kept: false } },
];

const results = ['2025-11-05', '2026-02-18', '2026-05-07', '2026-08-06', '2026-11-04'];
const names = ['Q3 2025', 'Q4 2025', 'Q1 2026', 'Q2 2026', 'Q3 2026'];
const ends = ['2025-09-30', '2025-12-31', '2026-03-31', '2026-06-30', '2026-09-30'];

export function addListed(world: World): void {
  for (const c of listed) one(world.story(c.id, c.name), c);
  const s = world.story('across-listed');
  const last = (c: Listed) => c.ours.at(-1)!;
  s.ask('across', 'views', martin, 'What is our current view on each listed company we follow, with target?', listed.map((c) => `${c.name}: ${last(c).view}, target US$${c.split ? `${last(c).target / c.split.ratio} after the share split (US$${last(c).target} before it)` : last(c).target}.`), listed.flatMap((c) => [`${c.id}/note-${c.ours.length}`, ...(c.split ? [`${c.id}/split`] : [])]));
  const gaps = listed.map((c) => {
    const [ours, theirs] = [last(c).target / (c.split?.ratio ?? 1), Object.values(c.brokers).reduce((n, b) => n + b.target[4], 0) / 4];
    return { c, ours, theirs, gap: Math.abs(ours / theirs - 1) };
  }).sort((a, b) => b.gap - a.gap);
  const { c: far, ours, theirs } = gaps[0]!;
  s.ask('across', 'against-street', eleanor, 'On which listed company is our target the furthest, in percent, from the average of the brokers, and why do we see it differently?', [`${far.name}: our target is US$${ours}, and the brokers' average is about US$${n1(theirs)}.`, `Our reason: ${last(far).why}.`],
    listed.flatMap((c) => [`${c.id}/note-${c.ours.length}`, `${c.id}/consensus-5`, ...(c.split ? [`${c.id}/split`] : [])]));
  s.mail('restricted', '2026-09-28', rafael, [martin, priyanka, joonho], 'Restricted list: HLMS added', `All,\n\nHallamshore Utilities (HLMS) goes on the restricted list from now. No trading for the firm or for yourselves, and no notes to anyone outside.\n\nPlease do not reply to ask why.\n\nRafael`);
  s.mail('unrestricted', '2026-11-18', rafael, [martin, priyanka, joonho], 'Restricted list: HLMS removed, QLMK added', `All,\n\nFrom now:\n- Hallamshore Utilities (HLMS) is off the restricted list.\n- Quellmark Pharma (QLMK) is on it.\n\nThe usual rules apply. Please do not reply to ask why.\n\nRafael`);
  s.ask('latest', 'restricted', joonho, 'Can I trade Hallamshore, and is anything else restricted right now?', ['Hallamshore Utilities has been off the restricted list since 18 November 2026.', 'Quellmark Pharma is restricted.'], [`${s.id}/unrestricted`], ['Hallamshore is still restricted']);
  s.ask('absent', 'why-restricted', priyanka, 'Why did compliance put Quellmark on the restricted list?', ['The files do not give a reason, and compliance asks not to be asked.'], [`${s.id}/unrestricted`]);
}

function one(s: Story, c: Listed): void {
  const press: Person = { name: `${c.name} Investor Relations`, mail: `investors@${c.domain}`, role: 'investor relations' };
  const { analyst } = c;
  let revenue = c.revenue;
  const quarter = names.map((name, i) => {
    revenue = Math.round(revenue * (1 + c.growth[i]! / 100));
    const adjusted = Number((c.eps * (1 + c.growth.slice(0, i + 1).reduce((n, g) => n + g, 0) / 70)).toFixed(2));
    const halved = c.split && results[i]! > c.split.on ? c.split.ratio : 1;
    const eps = Number((adjusted / halved).toFixed(2));
    return { name, end: ends[i]!, on: results[i]!, revenue, adjusted: eps, reported: Number((eps - (c.charge.quarter === i ? c.charge.amount / halved : 0.03)).toFixed(2)) };
  });
  const cents = (n: number) => `US$${n.toFixed(2)}`;

  for (const [i, r] of quarter.entries()) {
    const n = i + 1, charged = c.charge.quarter === i;
    s.mail(`release-${n}`, r.on, press, [analyst], `${c.name} (${c.ticker}): results for the quarter to ${day(r.end)}`, `${c.name} today reports its results for the quarter to ${day(r.end)}.\n\n${table([['', 'This quarter'], ['Revenue', `US$${r.revenue}m`], ['Growth on the quarter before', `${c.growth[i]}%`], ['Adjusted earnings per share', cents(r.adjusted)], ['Earnings per share as reported under accounting rules', cents(r.reported)]])}\n\n${charged ? `The adjusted figure leaves out ${c.charge.what}.\n\n` : ''}"In this quarter ${c.news[i]}," said ${c.chief}, chief executive. "We thank our people."\n\nOutlook: for the financial year ending ${c.yearEnd} the company expects revenue growth of ${c.expects[i]}${i && c.expects[i] !== c.expects[i - 1] ? `, instead of ${c.expects[i - 1]} before` : ''}.\n\nThis text contains statements about the future. They may turn out differently.`);
    s.file(`call-${n}`, r.on, press, `${c.name}: transcript of the results call, ${r.name}`, { form: `a transcript of a results call of a listed company: an operator opens, then ${c.chief} (chief executive) and ${c.finance} (finance director), then questions by analysts from brokers. Spoken language, polite, evasive where it hurts`, words: 1000, say: [`In the quarter ${c.news[i]}.`, `Revenue was US$${r.revenue}m.`, `Revenue growth for the financial year is expected at ${c.expects[i]}.`, ...(charged ? [`The quarter carries the cost of ${c.charge.what}.`] : []), ...(i === 1 ? [`${c.chief} promises ${c.promise.what}.`] : []), ...(i === 4 ? [`Asked about the promise of ${c.promise.what}, ${c.chief} says that it ${c.promise.outcome}.`] : [])] });
    s.file(`filing-${n}`, addDays(r.on, 9), press, `${c.name}: quarterly filing, ${day(r.end)}, extract`, `# ${c.name}: quarterly filing (extract)\n\nPeriod: three months to ${day(r.end)}. Financial year ends on ${c.yearEnd}.\n\n${table([['', 'Quarter'], ['Revenue', `US$${r.revenue}m`], ['Net earnings per share, basic and diluted', cents(r.reported)], ['Shares, million', String(Math.round(c.revenue / 3) * (c.split && r.on > c.split.on ? c.split.ratio : 1))]])}\n\n${charged ? `Included: ${c.charge.what}, ${cents(c.charge.amount)} per share.\n\n` : ''}Risks: demand, currency, suppliers, regulation.`);
    for (const key of Object.keys(brokers) as Broker[]) {
      const b = c.brokers[key], [rating, target, was, before] = [b.rating[i]!, b.target[i]!, b.target[i - 1], b.rating[i - 1]];
      const split = c.split && i === 4 ? ` This is after the split of each share into ${c.split.ratio}.` : '';
      s.mail(`${key}-${n}`, addDays(r.on, between(`${c.id}${key}${i}`, 1, 3)), brokers[key], [analyst, martin], `${c.ticker}: ${pick(`${c.id}${key}${i}t`, ['our take on the quarter', 'what we make of it', 'after the results', 'numbers and view'])} (${rating}, target US$${target})`, { form: `a research note by a broker's analyst sent by email: ${pick(key, ['punchy, short sentences', 'long, careful sentences', 'dry humour', 'many bullet points'])}. It ends with a line of small print`, words: between(`${c.id}${key}${i}w`, 180, 420),
        say: [`${brokerFirm[key]} rates ${c.name} ${rating}${before && before !== rating ? `, it was ${before}` : ''}.`, `The target price is US$${target}${was && was !== target ? `, it was US$${was}` : ''}.${split}`, `The core of the argument: ${b.why}.`, `In the quarter ${c.news[i]}.`] });
    }
    const all = Object.values(c.brokers).map((b) => b.target[i]!);
    s.file(`consensus-${n}`, addDays(r.on, 5), team.dana, `${c.ticker}: what brokers expect, ${day(addDays(r.on, 5))}`, `# ${c.name} (${c.ticker}): brokers' view on ${day(addDays(r.on, 5))}\n\n${table([['Broker', 'Rating', 'Target US$'], ...(Object.keys(brokers) as Broker[]).map((k) => [brokerFirm[k], c.brokers[k].rating[i]!, c.brokers[k].target[i]!]), ['Average', '', n1(all.reduce((a, b) => a + b, 0) / 4)]])}\n\nFrom the terminal, downloaded by hand.`);
  }
  for (const [i, o] of c.ours.entries()) {
    const old = c.ours[i - 1];
    s.file(`note-${i + 1}`, o.on, analyst, `Our view on ${c.name}`, { form: 'an internal note by an analyst at an investment firm, one page, clear, a little opinionated', words: 330, say: [`Our view on ${c.name} is ${o.view}${old && old.view !== o.view ? `; it was ${old.view}` : ''}.`, `Our target is US$${o.target}${old ? `, it was US$${old.target}` : ''}.`, `The reason: ${o.why}.`] });
  }
  if (c.split) {
    s.mail('split', c.split.on, press, [analyst], `${c.name}: share split takes effect`, `Each share of ${c.name} is split into ${c.split.ratio} from ${day(c.split.on)}. Prices, earnings per share and dividends per share from before that day have to be divided by ${c.split.ratio} to compare them.`);
    s.ask('conflict', 'split', analyst, `Brokers' targets for ${c.name} seem to have been cut in half between August and November 2026. Are they more negative?`, [`No: each share was split into ${c.split.ratio} on ${day(c.split.on)}.`, `Brightmoor's US$${c.brokers.brightmoor.target[3]} from August equals US$${c.brokers.brightmoor.target[3] / c.split.ratio} after the split, and it is now at US$${c.brokers.brightmoor.target[4]}.`], [`${s.id}/split`, `${s.id}/brightmoor-4`, `${s.id}/brightmoor-5`], ['yes, brokers cut their targets by half']);
  }
  const now = c.ours.at(-1)!, first = c.ours[0]!, target = pick<Broker>(c.id, ['brightmoor', 'calloway', 'sable']);
  const b = c.brokers[target];
  s.ask('latest', 'target', analyst, `What is the latest ${brokerFirm[target]} rating and target on ${c.name}?`, [`${b.rating[4]}, with a target of US$${b.target[4]}.`], [`${s.id}/${target}-5`], [`US$${b.target[3]} as the latest target`]);
  s.ask('past', 'our-view', martin, `What did we think of ${c.name} on ${day(addDays(first.on, 20))}, and why?`, [`Our view was ${first.view}, with a target of US$${first.target}.`, `The reason: ${first.why}.`], [`${s.id}/note-1`], [`${now.view} with US$${now.target}, which came later`]);
  s.ask('across', 'expects', analyst, `What revenue growth for its financial year has ${c.name} told investors to expect, from November 2025 until now, and when did that change?`, c.expects.flatMap((e, i) => (i && e === c.expects[i - 1] ? [] : [`${e} in ${day(results[i]!).split(' ').slice(1).join(' ')}.`])), quarter.map((_, i) => `${s.id}/release-${i + 1}`));
  const hit = quarter[c.charge.quarter]!;
  s.ask('conflict', 'eps', analyst, `What were the earnings per share of ${c.name} in the quarter to ${day(hit.end)}?`, [`${cents(hit.adjusted)} adjusted.`, `${cents(hit.reported)} as reported.`, `The difference is ${c.charge.what}.`], [`${s.id}/release-${c.charge.quarter + 1}`]);
  s.ask('across', 'promise', martin, `${c.chief} of ${c.name} promised ${c.promise.what}. What came of it?`, [`It ${c.promise.outcome}.`], [`${s.id}/call-5`]);
  const [bear, low] = (Object.entries(c.brokers) as [Broker, Listed['brokers'][Broker]][]).sort((x, y) => x[1].target[4] - y[1].target[4])[0]!;
  s.ask('source', 'bear', eleanor, `Who among the brokers is the most negative on ${c.name} now, and what is the argument?`, [`${brokerFirm[bear]}, with a target of US$${low.target[4]}.`, `The argument: ${low.why}.`], [`${s.id}/consensus-5`, `${s.id}/${bear}-5`]);
}
