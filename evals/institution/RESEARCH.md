# How much evidence can Brain verify across an investment firm?

**Use small batches of originals for broad questions. Keep the strongest ranked results, then check comparable records across the relevant teams.** Aster Bridge tested calculations with citations. Straits Meridian tested the evidence a decision maker would need. The two scores answer different questions.

The SDK now accepts up to four source IDs on the existing `open` tool. Optional caller-side helpers track coverage, dated relationships and accepted commitments. The [research skill](../../plugin/skills/brain-research/SKILL.md) explains when to use them. The investment-specific reader and the review rubric live under `evals`. There is no new index, background model, graph or mandatory sequence of calls.

## Aster Bridge · supported answers

A deterministic reader answered 150 questions against 10,000 synthetic records spanning ten years. It used the same focused inventory, financial calculations and stopping rules with single and grouped opens. The score requires all requested values and exactly the designated original citations. All 150 final answers and ordered original IDs matched across arms. The loopback MCP server handled 725 distinct requests. A cached reply still costs a logical call on each path.

| Call budget | Single | Up to four | Additional supported answers |
| --- | ---: | ---: | ---: |
| 3 | 20 | 75 | 55 |
| 10 | 85 | 120 | 35 |
| 30 | 105 | 150 | 45 |
| 100 | 150 | 150 | 0 |

Mean calls to finish fell from **19.27 to 6.07**, with the longest path falling from 82 to 22. Mean returned text rose from 13,358 to 17,478 characters at completion. At 10 calls it rose from 6,012 to 14,041. Each batch includes provenance and headers. Fewer calls do not guarantee less model context or lower end-to-end latency. These are results for a reader familiar with the records format. No outside model graded them. See [paired results](../decade/results/batching.json).

## Straits Meridian · complete evidence

The 348 originals span eight markets. A question counts only when the path contains every designated primary source, including required attachments. Each run includes 96 local and 32 cross-market questions. The final comparison uses the same **92 distinct originals per question** and eight searches, including all seven directory pages. The choice of originals can differ. At earlier checkpoints, only calls are held equal.

| Strategy | 3 calls | 10 calls | 30 calls | 100 calls | Firmwide at 100 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Single, ranked first | 0 | 18 | 70 | 105 | 9/32 |
| Same path in batches | 17 | 70 | 105 | 105 | 9/32 |
| Check teams after eight originals | 17 | 65 | 121 | 121 | 25/32 |
| Check teams after 36 originals | 17 | 70 | 119 | 119 | 23/32 |
| Later check with related records | 17 | 70 | **122** | **122** | **26/32** |

The first two rows establish the effect of transport. The same final evidence ceiling left 23 firmwide questions incomplete. In the next three rows, market paths stay identical to the grouped baseline. The development reader infers the desks from visible titles, selects categories from question wording, checks comparable records across each desk and includes shared policy. It opens the spreadsheet behind a final LP statement. The last variant also checks related permissions, operating and funding records. The code verifies that the last two variants keep the first 10 grouped calls.

Early expansion cost five short-budget wins. Waiting restored them. The last variant gained 17 firmwide completions without losing any against the grouped baseline at 100. Compared with early expansion it gained three and lost two. It covered **95.50%** of required firmwide evidence on average, up from 72.74%. Mean returned text over all questions at completion was 142,602 characters, against 142,658 for batching alone and 121,334 for singles. A firmwide path at 30 calls read 88 originals on the final strategy versus 29 for singles. This diagnostic intentionally spends the entire document allowance. An agent answering one question should stop once the decision is adequately supported.

A second seed gave the same completion counts, with 95.41% mean firmwide evidence coverage against 72.93%. Each seed used 483 baseline requests and 2,851 or 2,856 additional live MCP requests for grouped paths. We charged reused requests to every question. The comparison checks the snapshot, reuses recorded searches and opens actual batches. The grader evaluates frozen paths after selection. Figures count the text the reader received, excluding duplicate protocol serialization.

**Limits.** We examined the question set while developing the vocabulary and added related document types after examining misses. The rotation changes amounts, ordering and some outcomes but keeps the same templates and governance patterns. Neither run is a blind generalization test. A complete evidence set does not establish that an agent would interpret it correctly. The scorer currently insists on one designated source set, even where another combination might support the decision. See [first run](results/office-research.json) and [second run](results/rotation-research.json).

Six firmwide questions still lacked full support. In the original archive the missing evidence broke down as follows.

| Question | Found | Missing originals |
| --- | ---: | --- |
| One initiative for the whole team | 16/24 | Eight independent operating reviews |
| Two founder meetings | 17/25 | Eight prior summit attendance records |
| Pro rata follow-ons that clear both gates | 38/57 | Eight term sheets, eight LP schedules and three capital and credit statements |
| Bridge to the next customer readout | 20/24 | Four independent operating reviews |
| Fund re-up versus follow-ons | 27/34 | Seven term sheets |
| Warm introduction and technical reference | 45/49 | Four beneficial ownership records |

The meeting case deserves a rubric check. An attendance list might help disprove an apparent connection. A verified introduction and a later founder instruction might also suffice. Test alternative valid evidence sets and a new directory format before expanding the dictionary further.

## A chief executive's question

Which accepted founder promises are overdue, and which relationship should we repair first? I used the actual JSONL reader bridge and loopback MCP server. This was one manual Codex exercise in the development environment. It was not independently blinded.

The eight desks recorded **six accepted actions**. Two were delivered, one cancelled, two overdue and one due in January. Two other requests were proposals. Munich's grid-queue call was due December 11, ahead of Bengaluru's bank introduction on December 15. Munich's sponsor disclosed a conflict. The first move is to assign an independent lead and prepare an internal briefing. Permission for a private meeting through a named connector does not cover a third-party call or file sharing.

At ten calls all five fields were right, with only 17 of 25 required sources verified. After checking founder preferences and staffing, the final submission had 25 designated citations from 34 opened records in 15 calls. It passed the next two checkpoints. The [machine grade](results/ceo.json) checks the fields and sources. A [separate review](REVIEW.md) tests the recommendation. Four packets are ready for independent reviewers, including three earlier sessions. No independent judgment scores have been collected.

## Reproduce

Use Node 24 and the project's pnpm. Install dependencies at the SDK root with `pnpm install`. Use distinct run names and one process per embedded database. Leave model configuration unset. The two synthetic generators accept `DECADE_SEED` and `MERIDIAN_SEED`. For the exact archives set them from the respective operator bundle's `replay.json` before initialization. Otherwise the generators create fresh archives and counts can vary. IDs change on reload. Keep the operator bundle away from a blind reader.

```sh
node --import tsx evals/decade/init.ts aster4 test
node --import tsx evals/decade/batch.ts aster4

node --import tsx evals/institution/init.ts office4
node --import tsx evals/institution/coverage.ts office4
node --import tsx evals/institution/replay.ts office4
node --import tsx evals/institution/compare.ts office4
```

For the second Meridian seed set `MERIDIAN_SEED=meridian-rotation-four` on initialization and use a new name for all four commands. Outputs are under `evals/decade/runs/<name>/`. Review `batch-results.json` for Aster and `roster-results.json` for Meridian. The Meridian rows report gains and losses against single for batching, and against batching for each roster strategy. Keep the traces, fingerprints and receipts with each run. Avoid mixing IDs across databases.

For live evaluation use the [reader bridge](../decade/README.md) and the [independent review protocol](REVIEW.md). To integrate these approaches see [the SDK examples](../../docs/analysis.md#research-across-teams). The experiments ran with embedded PGlite and local HTTP MCP, without OpenAI or Anthropic keys. They do not measure remote PostgreSQL latency, effects on unrelated public benchmarks or real investment returns.
