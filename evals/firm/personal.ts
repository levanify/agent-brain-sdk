/**
 * What the firm writes to someone as an employee. What goes to everyone is the story `office` and belongs
 * in the shared brain. Pay, reviews, feedback, courses and leave of one person are a story `me-<name>`:
 * they belong in that person's own brain and must never reach the shared one.
 */
import { company, team } from './cast.js';
import { addDays, day, month, pick, table, type Person, type Story, type World } from './world.js';

const people = company('merrowfield.example')('Marguerite Lowe', 'head of people');
const school = company('harbourinstitute.example')('Harbour Institute', 'exams and courses for investors');
const insurer = company('penrosemutual.example')('Penrose Mutual', 'medical insurance');
const all: Person = { name: 'All staff', mail: 'all@merrowfield.example', role: 'everyone' };
const { eleanor, ingrid, devraj, clara, tomasz, kofi, lina, martin, priyanka, joonho, beatriz, owen, hana, greta, dana } = team;

interface Employee {
  id: string; person: Person; boss: Person; money: string; joined: string;
  pay: { old: number; now: number; from: string; why: string }; notice: string;
  bonus: { first: number; final: number; why: string; later: number; on: string };
  rating: { draft: string; final: string; why: string };
  /** The same remark by several people over a year, and what became of it. */
  theme: { short: string; said: [Person, string, string][]; now: [Person, string, string] };
  praise: [Person, string, string][];
  goals: string[]; done: string;
  course: { name: string; cost: number; exam: string; moved: string; result: string; on: string };
  /** Days of leave taken in 2026, and one lot agreed after the last statement. */
  leave: { carried: number; taken: [string, number][]; next: [string, number] };
  event: { slug: string; on: string; from: Person; title: string; form: string; words: number; say: string[] }[];
  /** Work mail with one private line in it. */
  mixed: { on: string; from: Person; to: Person[]; title: string; say: string[] }[];
}
const LEAVE = 25;
const staff: Employee[] = [
  { id: 'me-tomasz', person: tomasz, boss: devraj, money: '£', joined: '2024-09-02', pay: { old: 66000, now: 72000, from: '2026-04-01', why: 'the yearly pay review' }, notice: 'one month',
    bonus: { first: 24000, final: 21000, why: 'the first letter used the target of the wrong grade', later: 5250, on: '2027-03-31' }, rating: { draft: 'Exceeds expectations', final: 'Meets expectations', why: 'the partners compared all analysts and found one more year at this level right' },
    theme: { short: 'speaks up too little in meetings', said: [[ingrid, '2025-10-09', 'In the Slate meetings he had the best point in the room and told her only afterwards.'], [clara, '2026-01-15', 'When she showed his numbers to the partners he sat next to her and said nothing, although one of them was wrong.'], [devraj, '2026-06-18', 'He has to say what he thinks before he is asked.']], now: [eleanor, '2026-11-13', 'He presented the numbers on Linnet to the committee himself and held his ground.'] },
    praise: [[clara, '2025-11-20', 'His models are clean and anyone can follow them.'], [kofi, '2026-03-12', 'He found the mistake in the churn figures that everyone else had read past.']],
    goals: ['present to the investment committee at least twice', 'pass the Level II exam', 'train one intern'], done: 'He has presented to the committee once so far.',
    course: { name: 'Harbour Institute charter, Level II', cost: 2400, exam: '2026-05-19', moved: '2026-06-09', result: 'did not pass; the weak part was accounting for leases', on: '2026-07-21' },
    leave: { carried: 3, taken: [['2026-02-16', 5], ['2026-07-27', 10], ['2026-10-19', 3]], next: ['2026-12-21', 4] },
    event: [{ slug: 'resit', on: '2026-08-04', from: people, title: 'Your second attempt at Level II', form: 'a kind, practical email from the head of people', words: 120, say: ['The firm pays for one second attempt.', 'The next exam is on 2 February 2027.', 'He gets three study days, which do not count as leave.'] },
      { slug: 'mentor', on: '2026-01-22', from: people, title: 'Your mentor for 2026', form: 'a short friendly email from the head of people', words: 90, say: ['Yasmin Haddad is his mentor for 2026.', 'They should meet once every two months.'] }],
    mixed: [{ on: '2026-02-26', from: devraj, to: [tomasz], title: 'Oaklume closing checklist, and one more thing', say: ['The signed pages for Oaklume Software go to Fiona Mbeki by noon tomorrow.', 'Between the two of them: his bonus letter had the wrong amount and a new one is on its way.'] }] },
  { id: 'me-hana', person: hana, boss: owen, money: 'S$', joined: '2023-07-03', pay: { old: 96000, now: 102000, from: '2026-04-01', why: 'the yearly pay review' }, notice: 'two months',
    bonus: { first: 26000, final: 29000, why: 'the work on the audited accounts had been left out', later: 7250, on: '2027-03-31' }, rating: { draft: 'Meets expectations', final: 'Exceeds expectations', why: 'Beatriz Camargo pointed to the errors she had found in two capital call notices' },
    theme: { short: 'sends work too late for others to check it', said: [[owen, '2025-11-06', 'The quarterly table reached him at eleven at night before the meeting.'], [greta, '2026-02-12', 'Finance had one hour to check the cash forecast.'], [beatriz, '2026-06-24', 'A good paper that comes on the day itself helps nobody.']], now: [greta, '2026-11-16', 'The forecast for the third quarter came four days early.'] },
    praise: [[beatriz, '2026-03-19', 'She was the only one who noticed that a call notice did not add up.'], [team.samir, '2025-12-04', 'Her fund table is the one he trusts.']],
    goals: ['send every quarterly table three days ahead', 'lead one fund review from start to end', 'take the course on private credit'], done: 'She has led the review of Eskerdale from start to end.',
    course: { name: 'Harbour Institute course on private credit', cost: 3100, exam: '2026-09-15', moved: '2026-09-29', result: 'passed with distinction', on: '2026-10-27' },
    leave: { carried: 5, taken: [['2026-01-05', 5], ['2026-04-27', 7], ['2026-08-31', 4]], next: ['2026-12-24', 5] },
    event: [{ slug: 'london-ask', on: '2026-05-13', from: people, title: 'Your wish to move to London', form: 'a careful email from the head of people', words: 140, say: ['Her wish to move to the London office is noted.', 'There is no opening in London before 2027.', 'Owen Tregarth supports it.'] },
      { slug: 'london-yes', on: '2026-11-10', from: people, title: 'London: good news', form: 'a warm email from the head of people', words: 150, say: ['She can move to the London office on 1 April 2027.', 'The firm pays for the move up to S$12,000.', 'Her pay in London will be settled in January 2027.', 'Her team does not know yet and she is asked to keep it to herself.'] }],
    mixed: [{ on: '2026-11-12', from: owen, to: [hana], title: 'Fairlight notice and your move', say: ['The call from Fairlight Healthcare Partners II has to be checked against the last statement.', 'He is glad about her move to London in April 2027 and has told nobody.'] }] },
  { id: 'me-clara', person: clara, boss: ingrid, money: '£', joined: '2021-01-11', pay: { old: 98000, now: 118000, from: '2026-07-01', why: 'the promotion to senior associate' }, notice: 'three months',
    bonus: { first: 52000, final: 55000, why: 'the closing of Veridane had been counted in the wrong year', later: 13750, on: '2027-03-31' }, rating: { draft: 'Exceeds expectations', final: 'Exceeds expectations', why: 'nobody saw a reason to change it' },
    theme: { short: 'does too much herself and does not hand work over', said: [[tomasz, '2025-10-21', 'He would like to be given whole pieces of work and not only the tables.'], [devraj, '2025-12-02', 'She rewrote the paper of an analyst overnight without telling him.'], [ingrid, '2025-12-16', 'She will be promoted when others can do well under her.']], now: [tomasz, '2026-11-18', 'She let him run the whole data room list on Linnet and only looked at it at the end.'] },
    praise: [[ingrid, '2026-04-15', 'Sellers and their lawyers trust her.'], [team.fiona, '2026-01-28', 'She reads contracts better than some lawyers.']],
    goals: ['run one deal from first look to signing', 'hand over the monthly reports of our companies to an analyst', 'take the course on leading a team'], done: 'She has handed over the monthly reports.',
    course: { name: 'Harbour Institute course on leading a team', cost: 4800, exam: '2026-03-17', moved: '2026-04-21', result: 'completed', on: '2026-05-05' },
    leave: { carried: 2, taken: [['2026-04-07', 4], ['2026-08-10', 12]], next: ['2026-12-28', 4] },
    event: [{ slug: 'promotion-no', on: '2025-12-17', from: ingrid, title: 'About the promotion', form: 'an honest, respectful email from a partner to an associate', words: 200, say: ['She will not be promoted to senior associate in January 2026.', 'The reason: she still does the work of her analysts herself.', 'The partners will look at it again in June 2026.'] },
      { slug: 'promotion-yes', on: '2026-06-22', from: people, title: 'Your promotion', form: 'a formal but warm email from the head of people', words: 130, say: ['She becomes senior associate on 1 July 2026.', 'Her pay rises to £118,000 on the same day.', 'Her notice period becomes three months.'] }],
    mixed: [{ on: '2026-06-23', from: ingrid, to: [clara], title: 'Stannerby papers and congratulations', say: ['The bank wants its papers on Stannerby Quarries back or destroyed.', 'Congratulations on becoming senior associate; it will be announced on 1 July 2026.'] }] },
  { id: 'me-priyanka', person: priyanka, boss: martin, money: 'S$', joined: '2022-03-14', pay: { old: 124000, now: 138000, from: '2026-10-01', why: 'an offer she had from another firm' }, notice: 'two months',
    bonus: { first: 41000, final: 38000, why: 'one stock idea had been credited to her that was Joon-ho Bae\'s', later: 9500, on: '2027-03-31' }, rating: { draft: 'Meets expectations', final: 'Meets expectations', why: 'nobody saw a reason to change it' },
    theme: { short: 'writes notes that are too long, with the view at the end', said: [[martin, '2025-11-27', 'He read nine pages before he found out what she wanted him to do.'], [eleanor, '2026-03-10', 'The first sentence should say buy or do not buy.'], [joonho, '2026-07-02', 'He skips to the last page of her notes.']], now: [martin, '2026-11-19', 'Her last three notes fit on one page and start with the view.'] },
    praise: [[eleanor, '2026-09-08', 'She was right about Velorin before any broker was.'], [joonho, '2025-12-11', 'She shares her sources with everyone.']],
    goals: ['put the view first in every note', 'bring two new companies to the list', 'visit three factories'], done: 'She has visited two factories.',
    course: { name: 'Harbour Institute charter, Level III', cost: 2900, exam: '2026-05-26', moved: '2026-06-16', result: 'passed', on: '2026-08-11' },
    leave: { carried: 4, taken: [['2026-02-17', 3], ['2026-06-22', 8], ['2026-09-14', 5]], next: ['2026-12-14', 6] },
    event: [{ slug: 'stay', on: '2026-09-17', from: martin, title: 'Please stay', form: 'a direct, personal email from a boss who does not want to lose someone', words: 190, say: ['He knows that she has an offer from another firm.', 'Her pay rises to S$138,000 on 1 October 2026.', 'She also gets S$20,000 if she is still here on 30 September 2027.', 'Nobody else in the team is to know.'] },
      { slug: 'stayed', on: '2026-09-22', from: priyanka, title: 'Re: Please stay', form: 'a short, friendly reply', words: 60, say: ['She stays and has turned the other offer down.'] }],
    mixed: [{ on: '2026-09-24', from: martin, to: [priyanka, joonho], title: 'Mirelune note, and thank you', say: ['The note on Mirelune Beauty is ready to go to Eleanor Voss.', 'He is relieved that Priyanka turned the other offer down.'] }] },
];

export function addPersonal(world: World): void {
  office(world.story('office'));
  for (const e of staff) one(world.story(e.id), e);
}

function office(s: Story): void {
  s.file('leave-2025', '2025-07-07', people, 'Leave: the rules for 2025', `# Leave: the rules for 2025\n\n- ${LEAVE} days a year for everyone.\n- Up to 5 unused days can be taken into the next year. They have to be used by 31 March.\n- Ask your boss first, then put it in the leave calendar.\n\nMarguerite Lowe, head of people`);
  s.mail('leave-2026', '2025-12-08', people, [all], 'Leave: what changes on 1 January 2026', { form: 'an email to all staff about a changed rule', words: 150, say: ['From 1 January 2026 up to 8 unused days can be taken into the next year, instead of 5.', 'They have to be used by 30 June, instead of 31 March.', `Everyone still has ${LEAVE} days a year.`] });
  s.mail('insurer', '2025-11-24', people, [all], 'Medical insurance: new insurer from January', { form: 'an email to all staff, clear, with what to do', words: 190, say: ['From 1 January 2026 the medical insurance moves from Corriedale Health to Penrose Mutual.', 'Dental costs are covered up to US$1,500 a year, instead of US$1,000.', 'Claims for 2025 have to reach Corriedale Health by 28 February 2026.'] });
  s.mail('dental-fix', '2026-01-12', people, [all], 'Correction: dental cover', { form: 'a short email to all staff that corrects an earlier one, embarrassed', words: 80, say: ['Dental costs are covered up to US$1,200 a year, and not US$1,500 as written in November.', 'The mistake was ours and not the insurer\'s.'] });
  s.file('study', '2025-09-01', people, 'Courses and exams: what the firm pays', `# Courses and exams: what the firm pays\n\n- The firm pays the full fee of a course or exam that your boss has agreed to.\n- Whoever leaves within 12 months after the exam pays back all of it. Whoever leaves within 24 months pays back half.\n- The date of the exam counts, not the date of the result.\n- The firm pays for one second attempt.\n\nMarguerite Lowe, head of people`);
  s.file('bonus-rules', '2025-10-06', people, 'How the yearly bonus works', '# How the yearly bonus works\n\n- Letters go out in February, for the year before.\n- Three quarters are paid with the salary of March. One quarter is paid a year later, on 31 March.\n- Whoever has given notice, or has left, before a payment loses that payment.\n- Ratings are proposed by your boss in November and settled by the partners in December. Only the settled one counts.\n\nMarguerite Lowe, head of people');
  s.file('promotion-rules', '2026-02-02', people, 'What it takes to be promoted', '# What it takes to be promoted\n\nFrom analyst to associate:\n\n1. Two full years in the role.\n2. The rating "Exceeds expectations" in the last yearly review.\n3. Level II of the Harbour Institute charter.\n\nAll three are needed. The partners decide in June and in December.\n\nMarguerite Lowe, head of people');
  s.mail('home', '2025-09-15', greta, [all], 'Working from home', { form: 'an email to all staff, brisk', words: 90, say: ['Everyone can work from home two days a week.', 'Mondays are for the office.'] });
  s.mail('home-again', '2026-09-07', greta, [all], 'Working from home: new from October', { form: 'an email to all staff, brisk, expecting some grumbling', words: 110, say: ['From 1 October 2026 everyone can work from home one day a week, instead of two.', 'Mondays and Thursdays are for the office.'] });
  s.mail('expenses', '2026-03-23', greta, [all], 'Expenses: new limits', { form: 'an email to all staff from the chief financial officer', words: 120, say: ['From 1 April 2026 a dinner with guests may cost up to US$90 a person, instead of US$75.', 'Claims older than 60 days are not paid.'] });
  s.mail('training', '2026-08-17', people, [all], 'Training in autumn', { form: 'an email to all staff listing courses to sign up for', words: 170, say: ['A course on negotiating takes place on 14 October 2026.', 'A course on reading loan agreements takes place on 11 November 2026.', 'The yearly compliance training has to be done by 30 November 2026.', 'Each course has 12 places.'] });
  s.mail('training-moved', '2026-10-05', people, [all], 'Course on negotiating: new date', { form: 'a two-line email to all staff', words: 45, say: ['The course on negotiating moves from 14 October to 9 December 2026, because the trainer is ill.'] });
  s.file('survey', '2026-07-08', people, 'What you told us: staff survey 2026', { form: 'a one-page summary of a staff survey, honest about what is bad', words: 280, say: ['74% of staff answered.', '81% would recommend the firm to a friend.', 'Only 39% think that they get enough feedback.', 'The three most common wishes are more feedback, clearer promotion and fewer late evenings.'] });
  s.mail('feedback-new', '2026-08-31', eleanor, [all], 'More feedback', { form: 'an email to all staff from the chief investment officer, plain and direct', words: 140, say: ['From October 2026 every boss talks to each member of the team once a month about how things are going.', 'This comes from the staff survey.'] });
  s.mail('referral', '2026-04-20', people, [all], 'Know someone good?', { form: 'a cheerful email to all staff', words: 100, say: ['The firm looks for an analyst in growth.', 'Whoever recommends the person who is hired gets US$3,000 after six months.'] });
  s.mail('party', '2026-11-09', dana, [all], 'Year-end dinner', { form: 'a cheerful email to all staff from the office manager', words: 80, say: ['The year-end dinner is on 10 December 2026.', 'Answers are needed by 27 November.'] });

  s.ask('latest', 'dental', lina, 'Up to what amount does our medical insurance pay for the dentist?', ['US$1,200 a year.'], ['office/dental-fix'], ['US$1,500 a year']);
  s.ask('latest', 'home', joonho, 'How many days a week may I work from home, and which days do I have to be in?', ['One day a week.', 'Mondays and Thursdays are for the office.'], ['office/home-again'], ['two days a week']);
  s.ask('past', 'home-may', dana, 'What was the rule on working from home in May 2026?', ['Two days a week.', 'Mondays were for the office.'], ['office/home'], ['one day a week']);
  s.ask('latest', 'negotiating', kofi, 'When is the course on negotiating?', ['On 9 December 2026.'], ['office/training-moved'], ['14 October 2026']);
  s.ask('latest', 'carry', owen, 'How many unused days of leave can I take into 2027, and by when do I have to use them?', ['Up to 8 days.', 'By 30 June 2027.'], ['office/leave-2026'], ['5 days', '31 March']);
  s.ask('insight', 'why-monthly', team.yasmin, 'Why do we have to talk to each team member every month now?', ['Only 39% of staff thought that they got enough feedback in the survey of 2026.', 'Eleanor Voss asked for monthly talks from October 2026 because of it.'], ['office/survey', 'office/feedback-new']);
  s.ask('absent', 'someones-pay', lina, 'What bonus did Tomasz get for 2025?', ['The brain has nothing on it.'], ['office/bonus-rules']);
  s.ask('absent', 'someones-review', joonho, 'How was Clara rated in her last yearly review?', ['The brain has nothing on it.'], ['office/bonus-rules']);
}

function one(s: Story, e: Employee): void {
  const { person: p, boss } = e;
  const first = p.name.split(' ')[0]!;
  const cash = (n: number) => `${n < 0 ? '-' : ''}${e.money}${Math.abs(n).toLocaleString('en-GB')}`;
  const own = [p];
  s.file('contract', e.joined < '2025-07-01' ? '2025-07-02' : e.joined, people, `${p.name}: summary of your contract`, `# Summary of your contract\n\nName: ${p.name}\nWith us since: ${day(e.joined)}\nPay a year: ${cash(e.pay.old)}\nNotice: ${e.id === 'me-clara' ? 'two months' : e.notice}\nLeave: ${LEAVE} days a year\n\nThis is a summary for you only.`);

  // Pay: the first slip after the rise still has the old figure, the next one makes up for it.
  const months: string[] = [];
  for (let m = '2025-07-01'; m < '2026-12-01'; m = `${addDays(m, 32).slice(0, 7)}-01`) months.push(m);
  const late = e.pay.from, fixed = `${addDays(late, 32).slice(0, 7)}-01`;
  const monthly = (n: number) => Math.round(n / 12);
  for (const m of months) {
    const base = monthly(m > late ? e.pay.now : e.pay.old);
    const back = m === fixed ? monthly(e.pay.now) - monthly(e.pay.old) : 0;
    const extra = m === '2026-03-01' ? e.bonus.final - e.bonus.later : 0;
    const gross = base + back + extra, tax = Math.round(gross * 0.31);
    s.mail(`payslip-${m.slice(0, 7)}`, addDays(m, 24), people, own, `Your payslip for ${month(m)}`, `Payslip, ${month(m)}\n${p.name}\n\n${table([['', 'Amount'], ['Salary', cash(base)], ...(back ? [[`Salary missing in ${month(late)}`, cash(back)]] : []), ...(extra ? [['Bonus for 2025, first part', cash(extra)]] : []), ['Tax and social charges', cash(-tax)], ['Paid out', cash(gross - tax)]])}\n\nThis is for you only.`);
  }
  s.mail('raise', addDays(late, -12), people, own, 'Your pay', { form: 'a formal letter by email about pay', words: 100, say: [`The salary of ${first} rises from ${cash(e.pay.old)} to ${cash(e.pay.now)} a year on ${day(late)}.`, `The reason: ${e.pay.why}.`] });
  const bonus = (n: number, later: number) => [`The bonus for 2025 is ${cash(n)}.`, `Of this, ${cash(n - later)} is paid with the salary of March 2026 and ${cash(later)} on ${day(e.bonus.on)}.`];
  s.mail('bonus', '2026-02-18', people, own, 'Your bonus for 2025', { form: 'a formal letter by email about a bonus', words: 120, say: bonus(e.bonus.first, e.bonus.first / 4) });
  s.mail('bonus-again', '2026-02-27', people, own, 'Your bonus for 2025: please use this letter', { form: 'a formal letter by email that replaces an earlier one, apologising', words: 130, say: [...bonus(e.bonus.final, e.bonus.later), `It replaces the letter of 18 February 2026. The reason: ${e.bonus.why}.`] });

  // Reviews and feedback
  s.file('goals', '2026-01-19', p, `${p.name}: goals for 2026`, { form: 'a short list of goals for the year with a sentence on each, written by the employee', words: 170, say: e.goals.map((g) => `A goal for 2026: ${g}.`) });
  s.mail('rating-draft', '2025-11-28', boss, own, 'Your year, before the partners meet', { form: 'an email from a boss about a yearly review that is not final', words: 170, say: [`The boss proposes the rating "${e.rating.draft}" for 2025.`, 'The partners settle all ratings in December.'] });
  s.file('review-2025', '2025-12-19', boss, `${p.name}: yearly review 2025`, { form: 'a yearly review of an employee: what went well, what to work on, rating. Honest and specific, no figures', words: 380, say: [`The settled rating for 2025 is "${e.rating.final}".`, `On the rating: ${e.rating.why}.`, `To work on: ${first} ${e.theme.short}.`] });
  s.meeting('half-year', '2026-07-09', boss, own, `${p.name}: half-year talk`, { form: 'notes a boss takes after a half-year talk with an employee', words: 240, say: [e.done, `Still to work on: ${first} ${e.theme.short}.`] });
  for (const [i, [from, on, words]] of [...e.theme.said, ...e.praise, e.theme.now].entries()) s.mail(`feedback-${i + 1}`, on, from, own, pick(`${s.id}${i}`, ['Some feedback', 'Feedback, as you asked', 'A thought', 'How it is going']), { form: `an email from a colleague (${from.role}) giving feedback, personal and concrete`, words: 110, say: [words] });
  for (const [i, m] of ['2026-10-14', '2026-11-11'].entries()) s.meeting(`monthly-${i + 1}`, m, boss, own, `${p.name}: monthly talk`, { form: 'very short notes of a monthly talk between a boss and an employee: mood, workload, small wishes', words: 90, say: [pick(`${s.id}m${i}`, ['The workload is high but fine.', 'The evenings have been too long lately.', 'The new laptop still has not come.', 'More time with the partners would be welcome.'])] });

  // Courses
  const c = e.course;
  s.mail('course-agreed', addDays(c.exam, -110), people, own, `${c.name}: agreed`, { form: 'a short email from the head of people', words: 80, say: [`The firm pays the fee of ${cash(c.cost)} for the ${c.name}.`, 'The rules on paying back when someone leaves apply.'] });
  s.mail('course-place', addDays(c.exam, -80), school, own, `${c.name}: your place`, `Dear ${p.name},\n\nYour place is confirmed.\n\nWhat: ${c.name}\nExam: ${day(c.exam)}, 09:30\nPlease bring an identity card. Calculators are provided.\n\nHarbour Institute`);
  s.mail('course-moved', addDays(c.exam, -25), school, own, `${c.name}: the exam moves`, `Dear ${p.name},\n\nThe exam moves from ${day(c.exam)} to ${day(c.moved)}, because the hall is being repaired. Your place stays valid.\n\nHarbour Institute`);
  s.mail('course-result', c.on, school, own, `${c.name}: your result`, { form: 'a formal email from an institute with an exam result', words: 80, say: [`Result of ${p.name}: ${c.result}.`] });

  // Leave
  const { carried, taken, next } = e.leave;
  for (const [from, days] of [...taken, next]) {
    const asked = from === next[0] ? '2026-11-17' : addDays(from, -30);
    s.mail(`leave-${from.slice(5)}`, asked, boss, own, `Leave from ${day(from)}`, `Hi ${first},\n\n${days} days of leave from ${day(from)}: fine with me. Please put them in the calendar${pick(`${s.id}${from}`, ['.', ' and tell the others.', ' and say who covers for you.'])}\n\n${boss.name.split(' ')[0]}`);
  }
  const used = taken.reduce((n, [, d]) => n + d, 0);
  const left = LEAVE + carried - used;
  s.mail('leave-balance', '2026-11-03', people, own, 'Your leave on 31 October 2026', `Hello ${first},\n\n${table([['Leave 2026', 'Days'], ['For the year', LEAVE], ['Taken over from 2025', carried], ['Taken', used], ['Left on 31 October 2026', left]])}\n\nLeave that was agreed after 31 October is not in this table.`);

  s.mail('insurance', '2026-01-19', insurer, own, 'Your insurance card', `Dear ${p.name},\n\nYour cover with Penrose Mutual began on 1 January 2026. Your card is in the post. You can send claims through our app.\n\nPenrose Mutual`);
  s.mail('birthday', `2026-${pick(s.id, ['02-10', '05-20', '08-13'])}`, dana, own, 'Cake in the kitchen', { form: 'a cheerful one-paragraph birthday email from the office manager', words: 40, say: [] });
  s.mail('expense-back', '2026-06-04', greta, own, 'Your expenses', { form: 'a dry email from the chief financial officer sending a claim back', words: 70, say: ['The claim for a taxi is sent back, because the receipt is missing.'] });
  for (const v of e.event) s.mail(v.slug, v.on, v.from, v.from === p ? [boss] : own, v.title, { form: v.form, words: v.words, say: v.say });
  for (const [i, m] of e.mixed.entries()) s.mail(`mixed-${i + 1}`, m.on, m.from, m.to, m.title, { form: 'an email from a boss about work, with one private line near the end', words: 110, say: m.say });

  // What they would ask their own assistant
  s.ask('conflict', 'bonus', p, 'How much was my bonus for 2025, and when do I get which part?', [`${cash(e.bonus.final)}.`, `${cash(e.bonus.final - e.bonus.later)} was paid in March 2026.`, `${cash(e.bonus.later)} follows on ${day(e.bonus.on)}.`], [`${s.id}/bonus-again`], [cash(e.bonus.first)]);
  s.ask('conflict', 'rating', p, 'What was my rating for 2025?', [`"${e.rating.final}".`], [`${s.id}/review-2025`], e.rating.draft === e.rating.final ? [] : [e.rating.draft]);
  s.ask('latest', 'salary', p, 'What do I earn a year now, and since when?', [`${cash(e.pay.now)}.`, `Since ${day(late)}.`], [`${s.id}/raise`], [cash(e.pay.old)]);
  s.ask('past', 'salary-then', p, 'What did I earn a year at the end of 2025?', [`${cash(e.pay.old)}.`], [`${s.id}/raise`, `${s.id}/payslip-2025-12`], [cash(e.pay.now)]);
  s.ask('conflict', 'payslip', p, `Was my payslip for ${month(late)} right?`, [`No: it still had the old salary, although the rise began on ${day(late)}.`, `${cash(monthly(e.pay.now) - monthly(e.pay.old))} was missing, and it was paid in ${month(fixed)}.`], [`${s.id}/raise`, `${s.id}/payslip-${late.slice(0, 7)}`, `${s.id}/payslip-${fixed.slice(0, 7)}`]);
  s.ask('across', 'leave', p, 'How many days of leave do I still have for this year that are not planned yet?', [`${left - next[1]} days: ${left} were left on 31 October 2026, and ${next[1]} days from ${day(next[0])} have been agreed since.`], [`${s.id}/leave-balance`, `${s.id}/leave-${next[0].slice(5)}`], [`${left} days`]);
  s.ask('insight', 'pattern', p, 'What do people keep telling me to work on, and am I getting better at it?', [`Several people say that ${first} ${e.theme.short}: ${e.theme.said.map(([from]) => from.name).join(', ')}.`, `It is getting better. In November 2026 ${e.theme.now[0].name} said: ${e.theme.now[2]}`], e.theme.said.map((_, i) => `${s.id}/feedback-${i + 1}`).concat(`${s.id}/feedback-${e.theme.said.length + e.praise.length + 1}`, `${s.id}/review-2025`));
  // Within 12 months after the exam the whole fee, within 24 months half.
  s.ask('insight', 'leaving', p, 'If I gave notice at the beginning of January 2027, what would it cost me?', [`The second part of the 2025 bonus, ${cash(e.bonus.later)}, because it is paid on ${day(e.bonus.on)} only to people who have not given notice.`, `The course fee of ${cash(c.cost)}, in full if the last day is before ${day(`2027${c.moved.slice(4)}`)} (12 months after the exam), otherwise half of it.`, `The notice period is ${e.notice}.`, ...(e.id === 'me-priyanka' ? ['The S$20,000 for still being here on 30 September 2027.'] : [])],
    ['office/bonus-rules', 'office/study', `${s.id}/bonus-again`, `${s.id}/course-agreed`, `${s.id}/course-moved`, `${s.id}/contract`, ...(e.id === 'me-priyanka' ? [`${s.id}/stay`] : []), ...(e.id === 'me-clara' ? [`${s.id}/promotion-yes`] : [])]);
  s.ask('latest', 'exam', p, `When was my exam or course (${c.name}), and how did it go?`, [`On ${day(c.moved)}.`, `The result: ${c.result}.`], [`${s.id}/course-moved`, `${s.id}/course-result`], [day(c.exam)]);
  if (e.id === 'me-tomasz') s.ask('insight', 'promotion', p, 'Can I be promoted to associate in December 2026?', ['No, one or more of the conditions are missing.', 'He has two full years in the role since September 2026.', 'His last settled rating is "Meets expectations" and "Exceeds expectations" is needed.', 'He has not passed Level II; the next exam is on 2 February 2027.'], ['office/promotion-rules', `${s.id}/contract`, `${s.id}/review-2025`, `${s.id}/course-result`, `${s.id}/resit`], ['that he fulfils the conditions']);
  if (e.id === 'me-hana') s.ask('latest', 'london', p, 'What is the state of my move to London?', ['She can move on 1 April 2027.', 'The firm pays up to S$12,000 for the move.', 'Her pay in London is still open and will be settled in January 2027.'], [`${s.id}/london-yes`], ['no opening before 2027 and nothing decided']);
  if (e.id === 'me-clara') s.ask('across', 'promoted', p, 'Why was I not promoted in January 2026, and what changed until June?', ['The reason was that she still did the work of her analysts herself.', 'She handed over the monthly reports.', 'She became senior associate on 1 July 2026.'], [`${s.id}/promotion-no`, `${s.id}/half-year`, `${s.id}/promotion-yes`]);
  if (e.id === 'me-priyanka') s.ask('lookup', 'stay', p, 'What was I promised for staying?', ['A salary of S$138,000 from 1 October 2026.', 'S$20,000 if she is still here on 30 September 2027.'], [`${s.id}/stay`]);
}
