import { budgets } from './contract.js';
import { grade, type Trial } from './grade.js';
import { session } from './session.js';
import { check, directory, get, write, type Study } from './store.js';

const [label, command, id, name] = process.argv.slice(2).map(check);
if (!label || !id || !name) throw new Error('desk.ts LABEL session|grade QUESTION_ID SESSION');
if (command === 'session') await session(label, id, name);
else if (command === 'grade') {
  const dir = directory(label);
  const key = (await get<Study>(dir, 'operator')).keys.find((k) => k.question.id === id);
  if (!key) throw new Error('Unknown question');
  const folder = new URL(name + '/', dir);
  const grades = [];
  for (const budget of budgets) {
    const { trial } = await get<{ trial: Trial }>(folder, 'checkpoint-' + budget);
    if (trial.budget !== budget) throw new Error('Bad checkpoint');
    grades.push({ budget, ...grade(key, trial) });
  }
  await write(folder, 'grades', grades);
  console.log(JSON.stringify(grades));
} else throw new Error('Choose session or grade');
