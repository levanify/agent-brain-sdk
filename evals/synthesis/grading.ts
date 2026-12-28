import { z } from 'zod';
import { percent, supported, type Task } from './case.js';

const text = z.string().trim().min(1);
export const Review = z.object({
  reviewer: text, fatalErrors: z.array(text),
  marks: z.array(z.object({ id: text, grade: z.union([z.literal(0), z.literal(1), z.literal(2)]),
    quote: z.string(), citations: z.array(text), reason: text })),
});
export type Review = z.infer<typeof Review>;

/** The reviewer decides whether the cited text entails a conclusion. Code checks the receipt. */
export function score(task: Task, answer: string, review: Review, allowed: string[]) {
  const cited = new Set([...answer.matchAll(/\[([A-Za-z0-9_-]+)\]/g)].map(m => m[1]!));
  const seen = new Set(allowed);
  const invalid = [...cited].filter(id => !seen.has(id));
  const marks = new Map(review.marks.map(m => [m.id, m]));
  if (!answer.trim() || review.marks.length !== task.points.length || marks.size !== task.points.length)
    throw new Error('Expected one answer and one grade per criterion');
  let possible = 0, content = 0, grounded = 0;
  const missing: string[] = [];
  for (const p of task.points) {
    const m = marks.get(p.id);
    if (!m) throw new Error('Missing grade ' + p.id);
    if (m.grade && (!m.quote.trim() || !answer.includes(m.quote))) throw new Error('No exact quote for ' + p.id);
    if (m.citations.some(id => !cited.has(id) || !seen.has(id))) throw new Error('Unverifiable citation for ' + p.id);
    possible += p.weight;
    content += p.weight * m.grade / 2;
    if (supported(p, new Set(m.citations))) grounded += p.weight * m.grade / 2;
    else if (m.grade) missing.push(p.id);
  }
  const blocked = Boolean(review.fatalErrors.length || invalid.length);
  return { task: task.id, content: percent(content, possible), grounded: percent(grounded, possible),
    missing, invalid, blocked, score: blocked ? 0 : percent(grounded, possible) };
}
