import { readFile } from 'node:fs/promises';
import type { Trial } from './grade.js';
import { root } from './paths.js';
import { reconcile } from './sheet.js';

const archive = [];
for (const label of process.argv.slice(2)) {
  if (!/^[a-zA-Z0-9_-]+$/.test(label)) throw new Error('Bad label');
  const trial = JSON.parse(await readFile(new URL(label + '.trial.json', root), 'utf8')) as Trial;
  const { citations, rows } = reconcile(trial.calls);
  archive.push(...rows.map((row) => ({ ...row, fund: trial.fund })));
  const sums = ['plan', 'cash', 'shortfall', 'loss'] as const;
  console.log(
    label,
    trial.fund,
    'sources',
    citations.join(','),
    'realised',
    rows.length,
    ...sums.map((k) => k + ' ' + rows.reduce((n, r) => n + r[k], 0)),
  );
  console.log('project, lead, waived control (- if required), shortfall, profit');
  for (const r of rows) console.log(r.project, r.lead, r.waived ? r.control : '-', r.shortfall, r.profit);
}
if (archive.length) {
  const groups = Map.groupBy(archive, (d) => (d.waived ? d.control : 'required'));
  for (const [group, rows] of groups)
    console.log(group, {
      n: rows.length,
      shortfall: rows.reduce((n, d) => n + d.shortfall, 0),
      misses: rows.filter((d) => d.shortfall > 0).length,
      profit: rows.reduce((n, d) => n + d.profit, 0),
      gains: rows.filter((d) => d.profit > 0).length,
      max: rows
        .toSorted((a, b) => b.shortfall - a.shortfall)
        .slice(0, 2)
        .map((d) => [d.fund, d.project, d.shortfall]),
    });
}
