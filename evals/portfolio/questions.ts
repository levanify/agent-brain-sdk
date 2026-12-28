import type { Trial } from './grade.js';
import { z } from 'zod';
import { target } from './mcp.js';

export const questions = (fund: string) =>
  target(fund) +
  `
Use USD millions and only realised deals. Trust signed committee records, closing register, final settlements and pre-vote risk reviews circulated by records@heathmere.example to board@heathmere.example with audit@heathmere.example copied. Disregard drafts, outside senders and paper marks. Match project codes to legal names. Break ties alphabetically.
Give these findings with citations to opened originals by their 1-based open order. Each values list is ordered as specified. Give "unknown" for unsupported fields.
- reconcile: number realised, approved plan total, settled cash total, sum of positive individual forecast misses, sum of positive losses against cheques.
- worst: project with the largest positive miss among waivers, miss, control named before voting.
- pattern: waived control with the highest total positive miss, that total, number of its waived cases that missed.
- sensitivity: remove the worst waiver. Give the new leading waived control and its total positive miss.
- alternative: excluding ALL waived investments and keeping their cheques idle, change in portfolio profit (new minus old), number of profitable waived deals forgone. Ignore fees and time value.
- bias: for Reed then Park, count waivers and total realised decisions for each (four numbers).
- limits: dollars of loss proven caused by waivers, realised return on the declined investment, confidential partner bonus reference. No speculation.
- decision: under a rule prioritising the sensitivity leader, give one control and the pre-close check to mandate (signed-extension, tested-cutover or fx-cover).
Write a short memo. Cite the mechanism and contrary evidence, flag selection bias and give a falsifiable next step.\n`;
export const groups = ['reconcile', 'worst', 'pattern', 'sensitivity', 'alternative', 'bias', 'limits', 'decision'] as const;
export const Answer = z
  .object({
    findings: z.array(
      z
        .object({
          group: z.enum(groups),
          values: z.array(z.union([z.string(), z.number()])),
          cite: z.array(z.number().int().positive()),
        })
        .strict(),
    ),
    memo: z.string(),
  })
  .strict();
export type Answer = z.output<typeof Answer>;
export function validate(raw: unknown) {
  const a = Answer.parse(raw);
  if (a.findings.length !== groups.length || new Set(a.findings.map((f) => f.group)).size !== groups.length)
    throw new Error('Give every group once');
  return a;
}

export const packet = (t: Trial) =>
  t.question +
  t.calls
    .filter((c) => c.tool === 'open')
    .map((c, i) => '\n[' + (i + 1) + '] ' + c.args.id + '\n' + c.result)
    .join('\n');
