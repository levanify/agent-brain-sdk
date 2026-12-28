# Finding the right person and what happened next

**Keep the general ranking. Give agents a chronological search and a way to follow verified identities.** On two previously unused [EverMemBench Dynamic](https://huggingface.co/datasets/EverMind-AI/EverMemBench-Dynamic) topics, the optional reader found evidence for both event dates on **35 of 80** indirect questions. The previous context policy found both on 6 of 80. After checking the messages, the simple reader correctly estimated both dates on **29 of 80**. That last number is the most important limit on using it to answer questions automatically.

These are local retrieval and date diagnostics on the public data. The study used no model API, embeddings or official answer judge. It measures a policy exercised through the actual HTTP MCP server. It cannot establish how much an arbitrary model will improve from reading the skill.

## One example explains the difference

In a development case the worker explicitly completed an accuracy check on October 20. The first day in a later cluster, November 28, held a comment about a consumer app. Opening the next active date, December 1, revealed the same speaker announcing the start of database initialization. The elapsed interval was **42 days**. In a second case, a November 5 comment preceded the actual November 6 start of a deployment checklist. I checked these selected development examples manually through the local MCP tools.

## Changes in the SDK

- `by` filters by complete author, exact mailbox or the label on a chat or meeting turn. A verified group of aliases can share a query. Use separate date bounds when a handle changes owners. A shared label alone cannot establish a person's identity.
- `order: "oldest"` on `brain.every` or MCP `search` with `all: true` puts subsequent records first when paired with `after`. Ordering is stable across pages, and the snapshot rejects a change of order or filters. The filter applies to a whole original. Always check who actually made the statement.
- One PostgreSQL index covers existing current originals. No new ingestion service, identity graph or model call is required. The migration creates an index at startup, which can block writes. Budget for it before deploying at scale. A restricted-role query plan on topic 02 used the index for 170 of 715 records. Production latency depends on the size and distribution of the corpus.
- The [portable skill](../../plugin/skills/brain-research/SKILL.md) tells the agent to verify the actor, ownership period, intervening events and source timestamps. It can fall back to ordinary searches. The server runs no fixed sequence of searches. Only the evaluation reader uses the English rules and three-day heuristic below.

```json
{"all":true,"by":"lee@firm.example","after":"2025-04-01","before":"2025-06-01","order":"oldest","metadataOnly":true}
```

## Public benchmark

Each original is one active group-day. A relevant day means one of the distinct group-days in the question's reference list. Recall is the mean fraction of these references found per question. The lists are capped at 25 sources. The strongest ten direct hits stay fixed. Topics 01 and 02 informed the reader. Topics 03 and 04 were reserved for confirmation.

**Multi-hop evidence recall in 25 results** increased from 46.91% to 62.78% on the two fresh topics. Each row covers 50 questions. Changes and paired 95% bootstrap intervals are percentage points. Complete means all reference days appeared in the list.

| Topic | Context | First stretch | Targeted | Change | 95% interval | Complete |
|---|---:|---:|---:|---:|---:|---:|
| 01 | 46.73% | 48.86% | 66.54% | +19.81 | +12.27 to +27.35 | 1 → 11 |
| 02 | 41.45% | 43.03% | 53.26% | +11.82 | +6.39 to +17.51 | 0 → 7 |
| 03 | 47.49% | 52.47% | 66.00% | +18.52 | +11.40 to +25.42 | 1 → 18 |
| 04 | 46.34% | 46.64% | 59.55% | +13.21 | +7.34 to +19.73 | 0 → 12 |

The control preserves ten direct hits and fills remaining slots with nearby active dates around the strongest results, then remaining hits. The first alternative searches by a tentative speaker and tries the first later stretch of activity. The targeted alternative looks for the first sustained stretch in the requested conversation or a different one. It requires language about beginning or taking on work. All variants use the same saved MCP responses.

**What the reader actually does.** On likely follow-up questions it opens up to three ranked originals. It favors repeated speaker turns that share distinctive terms with the question and give first-person accounts. It requests dated headers for the leading label, including a two-week lead-in. It groups consecutive active dates in each conversation and considers the end of the current stretch a tentative completion. It looks for a later run of at least three active dates after that end. It fits up to eight days from that run and ten near the anchor into the space after the direct ten. Ties, missing leads and insufficient activity revert to context. This can miss one-off events, overlapping assignments and same-day starts. Agent judgment is especially valuable there.

**What failed.** On topic 01, a rule allowing overlaps found both dates in 24 cases. Requiring the next run to follow the end reduced that to 23 but avoids treating overlapping activity as subsequent. A broad rule triggered on a request to total two people's workdays on topic 02. The paired check caught a decline on the temporal slice. Requiring start language removed that decline. Topic 02 is therefore development evidence even though its historical file uses the test split. The raw results include both policies.

## Date estimates and remaining errors

The diagnostic uses indirect multi-hop questions and two dates parsed from their reference answers after ranking. Both dates must occur in the annotated group-days. “Found” means the list includes a relevant original on each of those dates. “Estimated” requires selecting the correct pair. A second pass reopens up to two selected originals per boundary and looks for completion and start language by the candidate speaker. Without a cue it keeps the activity guess. A statement about another task can still mislead it.

| Topic | Scorable | Found before | Found now | Estimated by activity | After reading |
|---|---:|---:|---:|---:|---:|
| 01 | 40 | 2 | 23 | 11 | 16 |
| 02 | 40 | 3 | 13 | 3 | 8 |
| 03 | 40 | 1 | 20 | 13 | 15 |
| 04 | 40 | 5 | 15 | 9 | 14 |

Across the four topics the reader found both dates in **71/160** cases and correctly estimated both after reading in **53/160**. The second pass fixed 21 guesses and spoiled 4. A correct date pair can still come from the wrong reasoning. A question-level bootstrap does not account for correlated cases from the same topic. Two new topics give limited evidence about other domains.

## Cost and regressions

The next table includes all factual question types. Wins and losses count individual changes in recall. The budget for the final list is unchanged, but the reader does extra work.

| Topic | Questions | Context | Targeted | Wins | Losses | Extra calls | Date opens |
|---|---:|---:|---:|---:|---:|---:|---:|
| 01 | 153 | 71.28% | 77.75% | 23 | 6 | 217 | 85 |
| 02 | 154 | 69.30% | 73.13% | 17 | 4 | 274 | 92 |
| 03 | 152 | 75.16% | 81.26% | 22 | 4 | 236 | 96 |
| 04 | 152 | 71.35% | 75.69% | 17 | 4 | 247 | 103 |

The experiment used one direct query per question and a shared header inventory. It attempted follow-ups for 162 of 611 questions. Measuring both the broad and targeted versions required 974 extra calls, or 6.0 per attempted follow-up, with 3,728,149 returned text characters. The optional date check added 376 opens and 1,971,655 characters, plus inventory setup in a separate replay. We measured tool response text. Model token costs will vary. Use the extra searches only for questions that need them.

## Transfer beyond chat

- **Dated accounts.** On eight controlled cases with known staff registers, the original account alone scored 2/8. All aliases without dates reached 5/8 and selected the wrong owner three times. Bounded ownership windows reached 8/8, including two cases with no qualifying event. The synthetic vocabulary and trusted register make this a mechanism test. [Results](results/continuity.json)
- **People.** On 84 mentions from 72 messages, name search found 102 of 117 related originals in ten slots. Exact mailbox lookup alone held at 102. Following signatures and rename statements reached 105. The expanded lists also contained 132 unrelated candidate appearances. These are leads to inspect. They would be unsafe to merge. [Results](results/people.json)
- **Investments and mail.** A fixed reader replay supported 30/30 cited cases, 180/180 fields and seven calculation checks. The advice remains ungraded. On 21 email controls the filters found all three correct messages, no others and USD 24 million. The signed register linked all 12 project names to the required records. In Handoffs, the existing linked-search control recovered every required source in ten slots for 84/84 gradable questions, up from 54/84 direct. Each of these controls was rerun separately.

## Broader regression results

All 29 settings matched the previous build on their primary top-ten measure across 2,016 query runs. The controls include MultiHop-RAG, SciFact, SummHay, Enron, Wix, enterprise documents and the investment collections. The separate 787 legacy questions measure snippet coverage, sensitivity or completeness. They cannot be interpreted as answer grades. The stress replay found all 141 inputs and passed all 129 source checks.

Two secondary diagnostics moved. The Links phrase variant's overlap at ten fell from 44.92% to 42.54%. Every's direct overlap at three fell from 58.01% to 57.20%. Repeating the same build twice gave 44.92% and 37.78% on Links and 48.66% and 58.01% on Every. This variability precludes a stable conclusion on those diagnostics. Enron's direct ranking quality moved from 84.00 to 84.04 nDCG points. Its complete evidence rate held at 94.05%.

The main comparison ran concurrently with development, using the initial expression index. Those suites never invoked the new speaker filter. I shortened the transcript pattern and moved the length check outside it after observing slow scans on a database without statistics. The four final topic runs, repeated diagnostics and tests use the optimized migration. The speed run completed with 20,000 claims under heavy concurrent load. Median common-word search was 3,097 ms there. Measure isolated latency on the deployment hardware before making a capacity decision.

[Main comparison](results/comparison.md) · [Suite metrics](results/suites.json) · [Controls, repeated diagnostics and timings](results/checks.json)

## Verification

The embedded run passed 328 tests. Under concurrent load a subsequent CLI smoke test exceeded its two-minute deadline twice. Client commands were initializing server-only libraries. I moved those imports into `serve`. The final PostgreSQL run passed all 328 tests, including the CLI test with its original deadline. The CLI test starts its own embedded brain. Type checking, lint and the build passed. These runs used disposable local databases. No production deployment or external model call was made.

## Reproduction

See the [rerun instructions](README.md). Each paired file includes confidence intervals, slices and loss identifiers. Raw third-party texts, questions and answers stay local. Each topic is now a known regression set. Use a new collection for the next independent test.

[Topic 01](results/topic1-events.json) · [Topic 02](results/topic2-events.json) · [Topic 03](results/topic3-events.json) · [Topic 04](results/topic4-events.json)
