/**
 * Fenwick Rail Works, a made-up firm, in 150 short mails. Each mail tells one link: who works where, who supplies what, which firm
 * owns which. No mail holds an answer, so a question is only answered by joining two to four of them. That is what a graph is for.
 * The answers are worked out from the lists below. Everybody and everything here is invented.
 */
import { strToU8 } from 'fflate';

export const TODAY = '15 November 2026';
export interface Question { id: string; kind: 'chain' | 'all' | 'path'; ask: string; expect: string; not?: string }

const PROJECTS = ['Heron', 'Linnet', 'Osprey', 'Plover', 'Siskin', 'Wren', 'Dunlin', 'Curlew'];
const LEADS = ['Agnes Doyle', 'Bram Visser', 'Carla Nunes', 'Dev Malhotra', 'Edith Kowal', 'Farid Rahimi', 'Greta Holm', 'Hugo Leclerc'];
const SITES = ['Ashby yard', 'Brindle depot', 'Corley works', 'Denton bridge'];
const KEEPERS = ['Isla Munro', 'Jorge Pinto', 'Katya Orlova', 'Liam Byrne'];
const SUPPLIERS = ['Arden Steel', 'Bexley Cables', 'Cobalt Signals', 'Dorset Timber', 'Elmhurst Glass', 'Fairway Paints', 'Gannet Motors', 'Holt Bearings', 'Inver Pumps', 'Juno Lighting'];
const GROUPS = ['Vantage Holdings', 'Meridian Group', 'Orchard Capital'];
const CONTACTS = ['Milo Janssen', 'Nora Stein', 'Oscar Lund', 'Pia Conti', 'Quentin Ashe', 'Rosa Vidal', 'Stefan Kraus', 'Tessa Boyd', 'Umar Siddiq', 'Vera Novak'];
const STAFF = ['Will Tanner', 'Xenia Papas', 'Yusuf Demir', 'Zoe Hartley', 'Alan Frost', 'Beth Okafor', 'Cyril Dane', 'Donna Reyes', 'Emil Berg', 'Fiona Walsh', 'Gavin Pike', 'Hana Sato'];

const supplies = (s: number) => [s % 8, (s * 3 + 2) % 8].filter((p, i, all) => all.indexOf(p) === i); // projects of a supplier
const site = (p: number) => (p * 3 + 1) % 4;
const owner = (s: number) => (s < 9 ? (s * 2 + 1) % 3 : null);
const worksOn = (n: number) => (n * 5 + 3) % 8;
const cameFrom = (n: number) => (n * 7 + 1) % 10; // the supplier someone worked for before
const deputy = (p: number) => STAFF[(p + 4) % 12]!;

const facts: string[] = [
  ...PROJECTS.map((p, i) => `${LEADS[i]} leads project ${p}.`),
  ...PROJECTS.map((p, i) => `The work for project ${p} is done at ${SITES[site(i)]}.`),
  ...PROJECTS.map((p, i) => `When the lead of project ${p} is away, ${deputy(i)} stands in.`),
  ...SITES.map((s, i) => `${KEEPERS[i]} runs ${s} and holds its keys.`),
  ...SUPPLIERS.flatMap((s, i) => supplies(i).map((p) => `${s} delivers parts for project ${PROJECTS[p]}.`)),
  ...SUPPLIERS.flatMap((s, i) => (owner(i) === null ? [] : [`${s} belongs to ${GROUPS[owner(i)!]}.`])),
  ...SUPPLIERS.map((s, i) => `Our contact at ${s} is ${CONTACTS[i]}.`),
  ...STAFF.map((n, i) => `${n} works on project ${PROJECTS[worksOn(i)]}.`),
  ...STAFF.map((n, i) => `Before ${n} came to us, they worked for ${SUPPLIERS[cameFrom(i)]}.`),
];
const FILLER = ['The coffee machine on the second floor is broken again.', 'Please hand in your holiday plans.', 'The car park is closed on Friday.', 'Lunch is at half past twelve this week.', 'Thank you all for the fine summer party.', 'The printer needs a new drum.', 'Mind the wet floor in the hall.', 'The lift is being checked on Tuesday.'];
const SENDERS = ['Ruby Lane <ruby.lane@fenwick.example>', 'Tom Carver <tom.carver@fenwick.example>', 'Ines Falk <ines.falk@fenwick.example>'];
const texts = [...facts.map((f, i) => `Hello all,\n\n${FILLER[i % 8]} ${f}\n\nBest regards`), ...Array.from({ length: Math.max(0, 150 - facts.length) }, (_, i) => `Hello all,\n\n${FILLER[i % 8]} ${FILLER[(i + 3) % 8]}\n\nBest regards`)];
export const FILES = texts.map((text, i) => ({
  name: `link-${i}.eml`,
  bytes: strToU8(`From: ${SENDERS[i % 3]}\r\nTo: All <all@fenwick.example>\r\nSubject: Notes of the day\r\nDate: ${new Date(Date.UTC(2026, 0, 5 + ((i * 37) % 300), 9)).toUTCString()}\r\nMessage-ID: <l${i}@fenwick.example>\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${text}`),
}));

const list = (names: string[]) => (names.length ? names.join(', ') : 'None');
const of = <T,>(all: T[], fits: (i: number) => boolean) => all.filter((_, i) => fits(i));
const q = (kind: Question['kind'], id: string, ask: string, expect: string): Question => ({ id: `${kind}/${id}`, kind, ask, expect });
export const QUESTIONS: Question[] = [
  ...[0, 3, 5, 6].map((p) => q('chain', `keys-${PROJECTS[p]}`, `${LEADS[p]} forgot the keys of the place where their project is done. Who has them?`, KEEPERS[site(p)]!)),
  ...[1, 2, 4, 7].map((n) => q('chain', `boss-${STAFF[n]!.split(' ')[0]}`, `Who leads the project that ${STAFF[n]} works on, and at which site is it done?`, `${LEADS[worksOn(n)]}, at ${SITES[site(worksOn(n))]}`)),
  ...[0, 5, 8].map((n) => q('chain', `before-${STAFF[n]!.split(' ')[0]}`, `Which group owns the firm that ${STAFF[n]} worked for before?`, owner(cameFrom(n)) === null ? 'Not known' : GROUPS[owner(cameFrom(n))!]!)),
  ...GROUPS.map((g, o) => q('all', `group-${g.split(' ')[0]}`, `${g} is in trouble. Which of our projects get parts from firms that belong to it?`, list(of(PROJECTS, (p) => SUPPLIERS.some((_, s) => owner(s) === o && supplies(s).includes(p)))))),
  ...SITES.map((s, i) => q('all', `site-${s.split(' ')[0]}`, `${s} is closed next week. Which project leads must we tell?`, list(of(LEADS, (p) => site(p) === i)))),
  ...[0, 4, 7].map((p) => q('all', `contacts-${PROJECTS[p]}`, `Project ${PROJECTS[p]} is put off. Which contacts at suppliers must we call?`, list(of(CONTACTS, (s) => supplies(s).includes(p))))),
  ...[1, 6].map((p) => q('all', `team-${PROJECTS[p]}`, `Which of our people on project ${PROJECTS[p]} once worked for a supplier, and for which one?`, list(STAFF.flatMap((n, i) => (worksOn(i) === p ? [`${n} (${SUPPLIERS[cameFrom(i)]})`] : []))))),
  ...[2, 6, 9].map((n) => q('path', `${STAFF[n]!.split(' ')[0]}-${GROUPS[owner(cameFrom(n))!]!.split(' ')[0]}`, `Is there any link between ${STAFF[n]} and ${GROUPS[owner(cameFrom(n))!]}? If so, step by step.`,
    `${STAFF[n]} worked for ${SUPPLIERS[cameFrom(n)]} before, and that belongs to ${GROUPS[owner(cameFrom(n))!]}. (Another true link, through project ${PROJECTS[worksOn(n)]} and its suppliers, may be given as well or instead.)`)),
  ...[[0, 2], [3, 5]].map(([a, b]) => q('path', `${LEADS[a!]!.split(' ')[0]}-${LEADS[b!]!.split(' ')[0]}`, `What do the projects of ${LEADS[a!]} and ${LEADS[b!]} have in common: the site or any supplier?`,
    list([...(site(a!) === site(b!) ? [`the site ${SITES[site(a!)]}`] : []), ...of(SUPPLIERS, (s) => supplies(s).includes(a!) && supplies(s).includes(b!))]))),
];
