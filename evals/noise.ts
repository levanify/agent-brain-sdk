/**
 * Write many believable but irrelevant emails, in the same words the real ones use, to see how finding
 * things holds up as a brain grows. `tsx evals/noise.ts <folder> [how many]`. Same output every time.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const [folder = 'noise', many = '2000'] = process.argv.slice(2);
let seed = 7;
const next = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = <T>(a: T[]): T => a[Math.floor(next() * a.length)]!;
const n = (from: number, to: number) => from + Math.floor(next() * (to - from));
const PEOPLE = 'Asha Pillai,Ben Carter,Chloe Ng,Dmitri Volkov,Elena Rossi,Faizal Rahman,Grace Okafor,Henrik Dahl,Irene Lau,Jonas Weber,Kavita Rao,Liam Doyle,Marta Silva,Nadia Haddad,Omar Aziz,Petra Novak,Quentin Roy,Rina Sato,Samuel Boateng,Tessa Vries'.split(',');
const VENDORS = 'Aeromark,Bluefin Robotics,Cobalt Vision,Deltaport Systems,Evergate,Fathom Drones,Gridline,Halcyon Labs,Ironwake,Juniper Sensors,Keystone Lidar,Lodestar AI,Mistral Cranes,Nordlys,Outrigger,Pelican Robotics,Quayside Data,Redshank,Saltmarsh AI,Turnstone'.split(',');
const PROJECTS = 'Project Beacon,Project Compass,Project Driftwood,Project Ember,Project Fairway,Project Gantry,Project Halyard,Project Isobar'.split(',');
const PLACES = ['Terminal 1', 'Terminal 2', 'Terminal 4', 'Warehouse 9', 'the north yard', 'the dry dock'];
const LINES = [
  () => `${pick(PROJECTS)} has a budget of S$${n(2, 40) / 10} million for ${n(2024, 2027)}.`,
  () => `${pick(VENDORS)} raised a Series ${pick(['A', 'B', 'C'])} of US$${n(4, 90)} million.`,
  () => `The ${pick(VENDORS)} drone can fly for ${n(18, 70)} minutes in calm wind.`,
  () => `Flights for ${pick(PROJECTS)} stop when wind passes ${n(7, 20)} metres per second.`,
  () => `${pick(PEOPLE)} takes over safety and permits for ${pick(PROJECTS)} from ${pick(PEOPLE)}.`,
  () => `${pick(PEOPLE)} leads ${pick(PROJECTS)} until ${pick(PEOPLE)} is back from leave.`,
  () => `Raw images for ${pick(PROJECTS)} are kept for ${n(3, 48)} months.`,
  () => `${pick(VENDORS)} now has ${n(12, 400)} people and an office in ${pick(['Busan', 'Hamburg', 'Perth', 'Oslo', 'Penang'])}.`,
  () => `The ${pick(VENDORS)} pilot at ${pick(PLACES)} moved from ${n(1, 28)} ${pick(['March', 'June', 'October'])} because the permit was late.`,
  () => `Vendor due diligence on ${pick(VENDORS)}: score ${n(1, 6)} out of 5.`,
  () => `${pick(PEOPLE)} is the CTO of ${pick(VENDORS)}.`,
  () => `${pick(VENDORS)} has bought the company that makes the vision model in the ${pick(VENDORS)} drones.`,
  () => `We have not approved any supplier of batteries for ${pick(PROJECTS)}.`,
  () => `${pick(PEOPLE)} spoke to a reference customer of ${pick(VENDORS)} without the vendor on the line.`,
];
const mail = (p: string) => `${p} <${p.toLowerCase().replace(' ', '.')}@harbourline.example>`;

await mkdir(folder, { recursive: true });
for (let i = 0; i < Number(many); i++) {
  const [from, to] = [pick(PEOPLE), pick(PEOPLE)];
  const at = new Date(Date.UTC(2025, 6, 1) + next() * 500 * 86_400_000);
  const subject = `${pick(['Weekly note', 'Update', 'Notes from today', 'Vendor call', 'Quick summary'])}: ${pick([...VENDORS, ...PROJECTS])}`;
  const lines = Array.from({ length: n(4, 9) }, () => pick(LINES)());
  await writeFile(join(folder, `n${String(i).padStart(5, '0')}.eml`), [
    `From: ${mail(from)}`, `To: ${mail(to)}`, `Subject: ${subject}`, `Date: ${at.toUTCString()}`, `Message-ID: <n${i}@harbourline.example>`,
    'Content-Type: text/plain; charset=utf-8', '', `Hi ${to.split(' ')[0]},`, '', ...lines, '', from].join('\r\n'));
}
console.log(`${many} files in ${folder}`);
