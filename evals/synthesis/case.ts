import { createHash } from 'node:crypto';
import { z } from 'zod';

const line = z.string().trim().min(1);
const key = z.string().regex(/^[A-Za-z0-9_-]+$/);
export const Book = z.object({
  name: line,
  sources: z.array(z.object({
    id: key, title: line, text: line, at: z.iso.date(), kind: z.enum(['email', 'meeting', 'document', 'chat']),
  })).min(1),
  tasks: z.array(z.object({
    id: key, question: line, searches: z.array(line).min(1),
    points: z.array(z.object({
      id: key, weight: z.number().positive(), criterion: line,
      // Each group needs one of its sources. A recurring pattern can require several independent groups.
      needs: z.array(z.array(key).min(1)).min(1),
    })).min(1),
  })).min(1),
}).superRefine(({ sources, tasks }, ctx) => {
  const unique = (items: { id: string }[]) => {
    const ids = new Set(items.map(r => r.id));
    if (ids.size !== items.length) ctx.addIssue({ code: 'custom', message: 'Duplicate ID' });
    return ids;
  };
  const ids = unique(sources);
  unique(tasks);
  for (const t of tasks) {
    unique(t.points);
    for (const p of t.points) for (const id of p.needs.flat()) {
      if (!ids.has(id)) ctx.addIssue({ code: 'custom', message: 'Unknown evidence ' + id });
    }
  }
});
export type Book = z.infer<typeof Book>;
export type Task = Book['tasks'][number];
export type Point = Task['points'][number];
export const digest = (data: unknown) => createHash('sha256').update(JSON.stringify(data)).digest('hex');
export const supported = (p: Point, ids: Set<string>) => p.needs.every(group => group.some(id => ids.has(id)));
export const percent = (n: number, total: number) => +(100 * n / total).toFixed(2);
export function available(task: Task, keys: string[]) {
  const ids = new Set(keys);
  const found = task.points.filter(p => supported(p, ids));
  const sum = (points: Point[]) => points.reduce((n, p) => n + p.weight, 0);
  const fraction = task.points.reduce((n,p) => n + p.weight *
    p.needs.filter(g => g.some(id => ids.has(id))).length / p.needs.length, 0);
  return { sources: ids.size, evidenceCoverage: percent(fraction, sum(task.points)), ready: found.map(p => p.id), availableWeight: percent(sum(found), sum(task.points)) };
}
