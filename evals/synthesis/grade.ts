import { readFile, writeFile } from 'node:fs/promises';
import { z } from 'zod';
import { Book, digest, percent } from './case.js';
import { Review, score } from './grading.js';
import { portfolio } from './portfolio.js';

const [input, label, step] = process.argv.slice(2);
if (!input || !label || !/^[\w-]+$/.test(label) || (step !== 'guide' && step !== 'score'))
  throw new Error('grade.ts dev|test|BOOK.json LABEL guide|score');
const book = Book.parse(input === 'dev' || input === 'test' ? portfolio(input) : JSON.parse(await readFile(input, 'utf8')));
const dir = new URL('runs/' + label + '/', import.meta.url);
const read = (file: string) => readFile(new URL(file, dir), 'utf8');
const manifest = z.object({ fingerprint: z.string(),
  rows: z.array(z.object({ id: z.string(), selected: z.array(z.string()).nullable() })),
}).parse(JSON.parse(await read('manifest.json')));
if (manifest.fingerprint !== digest(book) || book.tasks.length !== manifest.rows.length) throw new Error('Different book or incomplete run');
const details = [];
const answers = await Promise.all(book.tasks.map(async task => ({ task, answer: await read(task.id + '.md') })));
for (const { task, answer } of answers) {
  const row = manifest.rows.find(r => r.id === task.id);
  if (!row) throw new Error('Missing task ' + task.id);
  const file = task.id + '.review.json';
  if (step === 'guide') {
    const guide = { answerHash: digest(answer), reviewer: '', fatalErrors: [],
      marks: task.points.map(p => ({ ...p, grade: null, quote: '', citations: [], reason: '' })) };
    await writeFile(new URL(file, dir), JSON.stringify(guide, null, 2), { flag: 'wx' });
  } else {
    const review = Review.extend({ answerHash: z.string() }).parse(JSON.parse(await read(file)));
    if (review.answerHash !== digest(answer)) throw new Error('Answer changed since review ' + task.id);
    details.push(score(task, answer, review, row.selected ?? book.sources.map(d => d.id)));
  }
}
if (step === 'guide') {
  await writeFile(new URL('review-sources.json', dir), JSON.stringify(book.sources, null, 2), { flag: 'wx' });
} else {
  const report = { fingerprint: manifest.fingerprint, details,
    mean: percent(details.reduce((n, d) => n + d.score, 0), 100 * details.length), blocked: details.filter(d => d.blocked).length };
  console.log(JSON.stringify(report, null, 2));
}
