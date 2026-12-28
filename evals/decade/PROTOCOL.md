# Aster Bridge v3 evaluation plan

The primary comparison is date order versus selection from headers on a fresh firm. The secondary comparison adds a sender filter based on the pilot. Preserve the same analyst calculations, attachment policy, scope and scoring. Keep model runs separate from the scripted comparison. No tuning after viewing the confirmation grades.

## Material

A development firm and a new confirmation firm use separate random seeds, independent event values and original IDs. They share the schema and question templates. Freeze the confirmation prompts and score against the same evidence for all policies. The five books overlap in cross-book questions. Treat book-clustered intervals as descriptive, especially on those questions. The number of templates is 30, with five cases per template. Do not count checkpoints as independent trials.

## Measures

Use 3, 10, 30 and 100 cumulative search/open calls per question. Keep the earlier answer before requesting more evidence. Reuse an answer when done. Count every invocation. Compute the share of the 150 questions where all requested structured values are correct and all and only the designated primary originals were opened and cited. Report population coverage and field accuracy beside it. Protect the family averages for these measures and exact structured answers. Review unknowns and invented citations separately. Log any loss of a previously supported case. Use the paired comparison from the earlier intelligence suite.

Quantify the budget constraint by counting how many questions fit even with perfect selection and one discovery call. This is an optimistic upper bound in the single-original open protocol. A ranker cannot fix missing capacity. Compare exposure, logical calls and elapsed time per original, and avoid treating warm replay sums as end-to-end latency.

## Live reading

For a separate qualitative check, take the first shuffled confirmation prompt for each of the following field names. Use the same order within each trial and keep answers before grading.

- `priority` tests the historical diagnosis, alternative explanation and removal of an outlier.
- `signalControl` tests what the firm could have known before deciding.
- `firstBurden` tests two books over ten years with a counterexample.
- `staff` tests identity and later activity.
- `disposition` with `realizedMiss` tests an unknown outcome.
- `obligor` tests legal names, units and a replacement.

Use only the prompt, guide and MCP replies to answer. A calculator may operate on returned evidence. The author knows the data layout. This is a diagnostic sample and cannot estimate independent model accuracy or the causal effect of the guide. Keep the grade of each checkpoint. Do not ask the same model to award itself an independent judgment score.

For an independent memo review, hide the variant and present each completed response beside the original evidence. Have two reviewers record 0 (missing or false), 1 (partly substantiated) or 2 (specific and supported) for each item below. Resolve disagreements with references. Keep the scores separate from the structured result.

1. Defines the population and exclusions. Distinguishes realized cash, shortfall and loss.
2. Links the explanation to records available at decision time. Avoids assuming knowledge or causality.
3. Tests a counterexample or sensitivity and reports how it affects the conclusion.
4. Gives a plausible competing explanation and the evidence that could separate them.
5. Suggests a specific operational change with an owner, outcome measure and a reason to revise it.

## Scale

Use a separate disposable database of short normalized originals. Verify every probe. Measure one warm-up then twenty requests for each task and concurrency at 10k, 100k and 1M. Report sample medians and nearest-rank p95. Keep ingestion increments and database sizes. No embeddings, OCR, long documents or paid model calls. These are local engineering observations.
