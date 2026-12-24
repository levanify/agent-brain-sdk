# Who decided what, and what replaced it

[OrgMemBench](https://github.com/JackCGardner/OrgMemBench) asks about decisions in one made-up company's papers: who made them, when, why, and what replaced them.

## Result

24 December 2026. Claude Sonnet answered and marked, one run each.

| Score, of 1 | Small set, 11 questions | Medium set, 73 questions |
|---|---|---|
| agent-brain, search only | 0.741 | 0.646 |
| agent-brain, organised | 0.720 | 0.634 |
| GBrain, as the benchmark published it | 0.394 | 0.428 |
| Mem0, as the benchmark published it | 0.221 | 0.303 |
| Zep, as the benchmark published it | 0.252 | 0.213 |

**The published scores are not a fair race.** The questions and documents are the same, but we answered and marked with a newer model, and our agent may search as often as it likes. Part of the gap is the model.

**Organising did not help here.** On the medium set the difference is -0.012, and chance alone could make it anything from -0.042 to +0.020. The documents are short and each says plainly who decided what, so search finds them as they are.

By kind of question on the medium set, search only: what replaced what 0.71, who decided 0.68, what was true when 0.79, what was known when 0.71, evidence for a conclusion 0.35, contradictions 0.82. The weak one asks which of three documents were "direct testimony" and which "inference". Our answers often name the right documents and label them differently.

## Run it again

The benchmark's own loader makes the documents, so every system gets the same text. The steps are at the top of [run.ts](run.ts).
