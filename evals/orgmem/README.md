# Who decided what, and what replaced it

[OrgMemBench](https://github.com/JackCGardner/OrgMemBench) asks about decisions in one made-up company's papers: who made them, when, why, and what replaced them.

## Result so far

Only its small set, 11 questions, on 24 December 2026. Claude Sonnet answered and marked.

| | Score, of 1 |
|---|---|
| agent-brain, search only | 0.741 |
| agent-brain, organised | 0.720 |
| GBrain, as the benchmark published it | 0.394 |

**This does not show that we beat GBrain.** Eleven questions are too few, and ours used a newer model to answer.

It does show that **organising did not help here**. The difference of 0.02 is noise, so on a set this small, search alone was as good. The medium set, 73 questions over 443 documents, has not been run.

## Run it again

The benchmark's own loader makes the documents, so every system gets the same text. The steps are at the top of [run.ts](run.ts).
