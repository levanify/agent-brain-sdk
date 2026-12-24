/**
 * Everything else in the inbox: about four of five messages in real life. It is written by a model in
 * bulk, about companies and people the questions never touch, in the same words and on the same subjects.
 */
import { team } from './cast.js';
import { addDays, between, pick, TODAY, type Person, type World } from './world.js';

const everyone = Object.values(team);
interface Kind { slug: string; share: number; from: string[]; domain: string; title: string[]; form: string; words: [number, number]; to: 'one' | 'all' }
/** `share` is out of 100. {x} is filled in from the lists below. */
const kinds: Kind[] = [
  { slug: 'morning', share: 16, from: ['Brightmoor Morning Call', 'Calloway Reid Daily', 'Nordhavn First Light'], domain: 'research-mail.example', title: ['Morning note: {sector}', 'Before the open', 'Today in {sector}', 'What to watch: {sector}'], form: 'a broker\'s morning email with three or four short items on {sector} companies, ratings and target prices', words: [150, 320], to: 'all' },
  { slug: 'sales', share: 14, from: ['Toby Finch', 'Carmen Dietz', 'Aled Pryce', 'Mika Sato'], domain: 'brokerdesk.example', title: ['{company}: colour', 'quick one on {company}', 'flows today', '{sector} - thoughts?'], form: 'an informal email of a few lines from a broker\'s sales person about {company} and what clients are doing. Lower case is fine', words: [40, 110], to: 'one' },
  { slug: 'newsletter', share: 12, from: ['Private Markets Weekly', 'The Deal Sheet', 'Growth Letter', 'Cold Storage & Logistics News', 'Lab Industry Monitor'], domain: 'newsletters.example', title: ['This week: {sector}', 'Five things about {sector}', '{company} raises money', 'The week in deals'], form: 'a trade newsletter on {sector}: several short news items about deals, money raised and people changing jobs, one of them about {company}', words: [180, 380], to: 'all' },
  { slug: 'pitch', share: 11, from: ['Jasper Holloway', 'Noor Elsayed', 'Piotr Banas', 'Giulia Ferri', 'Amara Diop'], domain: 'startupmail.example', title: ['{company}: raising our next round', 'Intro: {company}', 'Following up on {company}', 'Would love 20 minutes'], form: 'a cold email from the founder of {company}, a {sector} company, asking an investor for a meeting, with a few numbers', words: [90, 200], to: 'one' },
  { slug: 'teaser', share: 8, from: ['Dealflow Desk', 'Hanna Voigt', 'Lucas Amsel'], domain: 'smallbanks.example', title: ['Project {code}: opportunity in {sector}', 'Project {code}', 'New mandate: {sector}'], form: 'a banker\'s email presenting Project {code}, an unnamed {sector} company for sale, with revenue and EBITDA', words: [110, 230], to: 'one' },
  { slug: 'fundraising', share: 7, from: ['Investor Relations', 'Sylvie Arnaud', 'Dominic Pratt'], domain: 'othermanagers.example', title: ['{company} Fund: first closing', 'Meeting while in town?', 'Our latest fund'], form: 'an email from a fund manager who raises a new fund for {sector} and wants a commitment, with past returns', words: [120, 260], to: 'one' },
  { slug: 'economy', share: 7, from: ['Strategy Desk', 'Macro Notebook'], domain: 'research-mail.example', title: ['Rates: what now?', 'Currencies this week', 'Our view on {sector}', 'Oil, copper, wheat'], form: 'an economist\'s note about interest rates, currencies or prices and what they mean for {sector}', words: [200, 380], to: 'all' },
  { slug: 'invite', share: 8, from: ['Corporate Access', 'Events Team', 'Conference Office'], domain: 'eventsmail.example', title: ['Invitation: {company} on the road', '{sector} conference: agenda', 'Dinner with the management of {company}', 'Webinar on {sector}'], form: 'an invitation to a meeting with the management of {company} or to a {sector} conference, with day, place and how to sign up', words: [80, 170], to: 'one' },
  { slug: 'office', share: 9, from: ['Dana Whitlock', 'IT Service', 'Travel Desk', 'People Team'], domain: 'merrowfield.example', title: ['Lift out of order', 'Your trip', 'New passwords', 'Expenses are due', 'Lunch on Thursday', 'Office closed', 'Parking', 'Welcome to our interns'], form: 'an ordinary internal email about office life', words: [30, 110], to: 'one' },
  { slug: 'compliance', share: 4, from: ['Rafael Stern'], domain: 'merrowfield.example', title: ['Reminder: personal trading', 'Yearly training', 'Gifts and dinners', 'Expert calls: a reminder of the rules'], form: 'a routine reminder from the compliance officer, without the name of any company', words: [70, 150], to: 'one' },
  { slug: 'banter', share: 4, from: ['Tomasz Wilk', 'Li Na Fong', 'Joon-ho Bae', 'Hana Kurosawa'], domain: 'merrowfield.example', title: ['Friday', 'five-a-side', 'coffee machine', 'who has the projector'], form: 'a chat between two or three colleagues about nothing important, each line starting with a first name', words: [40, 110], to: 'one' },
];
const sectors = ['medical laboratories', 'cold storage', 'construction software', 'sauces and condiments', 'bookkeeping apps', 'robotics', 'water treatment', 'physiotherapy and dental clinics', 'quarries and cement', 'power semiconductors', 'parcel delivery', 'rare disease medicines', 'water utilities', 'skin care', 'infrastructure', 'private credit', 'education', 'shipping'];
const companies = ['Averly Labs', 'Bluntfield', 'Cormorant Health', 'Dunlinworks', 'Ebbsworth', 'Farrowgate', 'Glimmerby', 'Hartsedge', 'Inverlune', 'Jorvane', 'Kittiwell', 'Larchmoor', 'Moorhenry', 'Nettlecombe', 'Osperey Data', 'Pinderfold', 'Quaymark', 'Rookhaven', 'Sandlingford', 'Thrushwell', 'Umberly', 'Verdigrane', 'Whinbury', 'Yarrowdale', 'Zennorix'];
const codes = ['Heron', 'Granite', 'Sundial', 'Walnut', 'Kestrel', 'Lagoon', 'Meridian', 'Osprey', 'Basalt', 'Clover', 'Quill', 'Anchor', 'Saffron', 'Tundra'];

export function addNoise(world: World, count = 2600): void {
  const s = world.story('noise');
  const deck = kinds.flatMap((k) => Array.from({ length: k.share }, () => k));
  const days = Math.round((Date.parse(TODAY) - Date.parse('2025-07-01')) / 86_400_000) - 3;
  for (let i = 0; i < count; i++) {
    const seed = `noise${i}`;
    const k = pick(seed, deck);
    const filled: Record<string, string> = { sector: pick(`${seed}s`, sectors), company: pick(`${seed}c`, companies), code: pick(`${seed}p`, codes) };
    const fill = (t: string) => t.replace(/\{(\w+)\}/g, (_, x: string) => filled[x]!);
    const name = pick(`${seed}f`, k.from);
    const from: Person = { name, role: k.slug, mail: `${name.toLowerCase().replace(/[^a-z]+/g, '.')}@${k.domain}` };
    const to = pick(`${seed}t`, everyone.filter((p) => p.name !== name));
    const title = fill(pick(`${seed}n`, k.title));
    const body = { form: fill(k.form), words: between(`${seed}w`, ...k.words), say: [] };
    const on = addDays('2025-07-01', between(`${seed}d`, 0, days));
    if (k.slug === 'banter') s.chat(`${k.slug}-${i}`, on, [from, to], title, body);
    else s.mail(`${k.slug}-${i}`, on, from, k.to === 'all' ? [to, pick(`${seed}u`, everyone.filter((p) => p !== to))] : [to], title, body, { noise: true });
  }
}

/** The mail every piece of work produces and nobody will ever ask about. It names what we follow, so it turns up in searches, but it says nothing. */
export function addChatter(world: World): void {
  const about = [...Map.groupBy(world.docs, (d) => d.story)].filter(([id]) => !id.startsWith('across'));
  const s = world.story('chatter');
  const forms: [string, string, [number, number]][] = [
    ['Finding a time', 'an email trying to find a time for a call about {name}; two or three time slots', [35, 80]], ['Room booked', 'an email confirming a meeting room and coffee for a meeting about {name}', [30, 60]],
    ['Where is the file', 'an email asking where a file about {name} was saved, a little annoyed', [30, 70]], ['Travel', 'an email about trains, flights and hotels for a visit to do with {name}', [50, 110]],
    ['Slides', 'an email asking a colleague to tidy the layout of slides about {name}: fonts, logos, page numbers', [40, 90]], ['Reminder', 'an email reminding colleagues to read the papers on {name} before the meeting', [30, 60]],
    ['Who is on this', 'a chat between three colleagues about who has time to help with {name} this week; each line starts with a first name', [50, 110]], ['Printing', 'an email about printing and binding the papers on {name}', [25, 60]],
  ];
  const inside = Object.values(team);
  for (const [story, docs] of about) {
    const name = /^Project \w+/.exec(docs[0]!.title)?.[0] ?? docs[0]!.title.split(':')[0]!.replace(/ \(.*/, '').replace(/^Our view on /, '');
    const times = docs.map((d) => d.at.slice(0, 10)).sort();
    for (const [i, [title, form, words]] of forms.entries()) {
      const seed = `${story}${i}`;
      const from = pick(`${seed}f`, inside), to = pick(`${seed}t`, inside.filter((p) => p !== from));
      const body = { form: form.replace('{name}', name), words: between(`${seed}w`, ...words), say: [`It is about ${name}.`] };
      const on = times[between(`${seed}d`, 0, times.length - 1)]!;
      if (title === 'Who is on this') s.chat(`${story}-${i}`, on, [from, to, pick(`${seed}u`, inside.filter((p) => p !== from && p !== to))], `${name}: ${title.toLowerCase()}`, body);
      else s.mail(`${story}-${i}`, on, from, [to], `${name}: ${title.toLowerCase()}`, body);
    }
  }
}
