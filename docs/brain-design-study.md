# A simpler Brain that gets more useful as models improve

**Recommendation.** Keep dated originals, searchable sections and inexpensive metadata in one database. Give the model three ways to read them. It can find likely evidence, open the surrounding material, and enumerate the records in a defined population. For a question about a whole portfolio, let it build a temporary table with one row per investment, calculate over that table, then challenge its conclusions against the originals. Save a reusable definition of the analysis when it becomes routine.

The most important design choice is **what the next model can recover without reprocessing the archive**. Tomorrow's model can reconsider a contract, find a new theme or undo a bad inference if it can read the source. It cannot recover a warning lost during summarization or a deal excluded by a guessed label. Spend engineering effort on the reliability of those reads. Make generated structure earn its recurring cost on a particular workload.

This recommendation builds on [the SDK design](design.md) and Claude's [handoff][handoff] and [experiments][experiments]. It is a proposed direction. The original study predates the [implementation and evaluation report](../evals/review/REPORT.md). See the [deployment guide](analysis.md#deploying) for the subsequent database migrations. The [replication guide](../evals/synthesis/README.md) separates new measurements from prior reports and proposed tests.

## Start with the decision

> Looking across my historical deals, what are the biggest mistakes I keep making, and what should I do differently on the next deal?

A fluent answer about three vivid losses can be worse than silence. It can make the user ban a useful practice. Work backwards from what would justify changing a decision.

| Claim the user might rely on | What the brain must make possible | Typical way to get it wrong |
|---|---|---|
| We consistently waived a particular protection | Identify the population and count independent decisions, including winners | Five forwarded messages become five observations |
| We could have seen the problem | Reconstruct warnings and options available at the vote | A later postmortem becomes a prior warning |
| This mistake cost the most | Reconcile forecast, actual cash, cost basis, currency and the chosen loss measure | A write-down becomes realised cash or winners offset misses |
| The decision process deserves blame | Compare protected cases, contrary cases, alternative causes and selection into the sample | Every bad outcome is treated as a mistake |
| This is worth changing | State a feasible control, owner, threshold, cost, exception and evidence that would reverse it | A generic checklist survives every possible outcome |

The useful distinction is between **finding a witness** and **establishing a denominator**. One signed record may settle a fact. For a trend, the cases we failed to retrieve can reverse the answer. For an exploratory question such as “what themes recur?” a diverse sample can be useful if the scope is explicit. For “biggest across all deals” the reader needs an inventory or a qualified answer. A stronger model cannot reason about cases it was never allowed to discover.

### Worked decision

In the [synthetic investment memo](../evals/synthesis/example.md), 12 exits generated $161m against $199m forecast on $120m invested. The net miss was $38m. Summing only positive forecast misses under the charter gives $51m. Summing only losses below cost gives $10m. Those numbers answer different questions.

Seven waivers account for $36m of the positive misses. Customer concentration leads at $22m with two misses in three waivers. Migration controls account for $11m with two misses in two. Remove the largest customer miss and the ranking flips, $8m vs $11m. A profitable waiver and a flood loss despite a rehearsal weaken a blanket ban. A reasonable choice is to pilot migration testing and negotiate contingent consideration on unsigned renewals. The historical data cannot identify the amount that policy would have saved.

This is the level of answer to optimize for. A human-authored example with access to the key demonstrates the target. It provides no evidence of model performance.

## What the SDK's own experiments say

These are prior runs from Claude's [experiment log, sections 9–14][experiments]. Counts are correct answers on the stated suite. Each pair represents two trials. Differences as large as 9 of 252 mail answers and 5 of 80 chat answers occurred between repeats. The trials are useful for deciding what to test next, with limited precision for close comparisons.

| Workload | Search | Generated labels | Extracted facts | Implication |
|---|---:|---:|---:|---|
| Real mailbox, 252 | 224, 226 | 221, 212 | 213, 214 | Preserve the direct path to originals |
| Changing chats, 80 | 68, 69 | 67, 69 | 73, 70 | Test more context before paying for facts |
| Complete lists, 16 | 13, 8 | 13, 12 | 11, 12 | Owner-defined categories reached 16, 16, chosen with knowledge of the tasks |
| Long leases and changes, 25 | 24, 24 | 24, 23 | 24, 24 | Little headroom here |
| Planted falsehoods and real changes, 99 | 99, 99 | 98, 99 | 95, 92 | Test accepting real updates alongside rejecting bad ones |
| Additional model work per 1,000 emails | None | 2.1M tokens, 9 min | 7.4M tokens, 99 min | Count write costs throughout the archive's life |

Four experiments matter more for design than an average of those scores.

* **Context explains some apparent gains from extraction.** On an earlier chat run, going from one part to up to three raised search from 57, 59 to 65, 70. Facts with one part had scored 69, 71. In the firm test, extra passages also crowded other documents out. Give distinct sources a place before expanding a few in depth.
* **Better retrieval can leave decisions unchanged.** Context lines, incidental mentions and labels raised email hit@10 from 96.4% to 98.4%. The corresponding answer runs were 218, 219 without enrichment and 218, 220 with it and the filter. Of 1,758 free-form topics, 1,358 appeared once. Accurate source metadata and a small owner vocabulary deserve separate experiments from model-written prose.
* **More tools can hurt the simple path.** An early version of `all=true` was used on 128 of 152 firm questions. With other changes, performance fell from 92.1% to 87.5%. Showing ranked results first, preserving document diversity and relaxing unknown-name filters brought it back within repeat variation. An exhaustive read should have explicit semantics and a reason to use it.
* **A graph can help navigation without improving an agent's answers.** On 28 link questions, the agent got 26–28 with traversal, 27 without it and 26 with search only. It never invoked the tool in 252 mail questions. Keep useful, verified links. Measure the incremental value of traversing them.

The [existing firm insight cases][insights] already require combining records. The [retrieval report](../evals/scorecard/README.md) also shows a gap between easy lookups and complete evidence. On Handoffs, all twelve direct questions had complete support in ten results, versus zero of twelve cost comparisons. In the [enterprise runs](../evals/enterprise/README.md), both readers scored 54 on project questions. Even giving Opus gold documents on a small development subset yielded 62. Retrieval alone leaves real work for the reader.

## What I tested here

I ran the same **55 invented records** through SDK main `e06f631`, Claude's `c2ef8fb` and GBrain `492d67b3` in isolated embedded databases. No model calls, vector indexes or paid enrichment. Five correlated questions cover a retrospective, a challenge to management's conclusion, a pending bid, selection bias and allocation of a single specialist. Each has a weighted rubric. Repeated mentions can be substitutes, while independent decisions require independent evidence.

**Coverage** averages the fraction of required evidence groups present per criterion, weighted by importance. **Fully supported weight** counts the weight of criteria for which all required groups are available. Both measure the opportunity to answer from the documents selected. Neither measures the quality of an answer. See [per-task results](../evals/synthesis/baseline.json).

| Method | Coverage | Fully supported weight |
|---|---:|---:|
| SDK main, question as written, uninformative titles | 53.04% | 23.2% |
| SDK main, question as written, original titles | 48.42% | 23.2% |
| SDK main, several targeted searches, uninformative titles | 66.59% | 16.2% |
| SDK main, same searches, original titles | 79.75% | 31.6% |
| Claude branch, question as written | 47.57% | 23.2% |
| Claude branch, several targeted searches | 79.75% | 31.6% |
| GBrain, question as written | 49.82% | 20.0% |
| GBrain, several targeted searches | 79.79% | 28.0% |

The cap was 25 distinct records. The planned searches were written with knowledge of this fixture and cost more calls. Native tools return different numbers of hits and text. This is a mechanism check, unsuitable for naming a winning engine. The title control changed only the indexed title, keeping the citation ID. With targeted searches, restoring useful titles increased fully supported weight by 15.4 points. With the question as written, titles left fully supported weight unchanged and reduced partial coverage by 4.62 points. The latter difference came entirely from the retrospective. The original titles gave nine candidates there and the masked titles gave fifteen. Preserve good metadata and measure how ranking uses it. The evidence does not justify indiscriminately boosting every metadata field or generating tags for every chunk.

**An important failure is built into the budget.** The charter, register and twelve pairs of votes and settlements already require 26 records for the basis calculation. No ranking of 25 can cover that criterion. All three planned runs reached just 12% fully supported weight on the retrospective. The Claude branch's paged `every` and GBrain's inventory could expose all 55 records. That verifies access to the inventory. Handing the reader the full set gives 100% evidence availability by construction. Finding the right population, reading it correctly and making a sound decision still need testing.

### One small alternative to building a graph

On SDK main I located the signed register by search, opened it and read the twelve project-to-trading-name mappings in code. Each investment has a diligence email and vote under its project name, and a settlement under the trading name. The experiment measured those three documents per deal. It did not use the answer key to choose aliases.

| Search per deal | Calls per deal | Target records in first 3, out of 36 | In first 10 | Complete deals at 10 |
|---|---:|---:|---:|---:|
| Project name | 1 | 24 | 24 | 0/12 |
| Both names in one query | 1 | 12 | 36 | 12/12 |
| Each name separately, alternating ranks | 2 | 24 | 36 | 12/12 |
| One query for each record type | 3 | 24 | 36 | 12/12 |

At a tight budget, adding words displaced good evidence. The two-query version retained the original count at three and covered the aliases at ten. A third call added nothing here. A cheap second search is a plausible fallback when a role is missing. This archive deliberately supplies a clean roster and simple names. The roster lookup and open are shared overhead. Test homonyms, reused project names, missing rosters and renamed companies before automating the technique.

### A public cross-check

On the Silicon Valley Bank topic of [SummHay][summhay], a single search per prompt surfaced at least one supporting document for **67 of 72** annotated insights across nine prompts and 100 documents. That is 93.06% pooled coverage. On a second topic of Salesforce customer conversations, the same strategy reached **55 of 59** insights across ten prompts (93.22%). An insight can be repeated in many articles. This is a much easier evidence requirement than reconciling every member of a portfolio. It helps explain why a high public score can coexist with a poor investment review. This adapted retrieval check is separate from the official summarization and citation evaluation.

## What to take from GBrain

Claude's [earlier GBrain review][prior-gbrain] read commit `378e4063`. I cloned [GBrain at 492d67b3][gbrain], inspected the retrieval, synthesis and refresh paths, and ran five focused upstream test files. **114 tests passed** covering evidence delivery, coverage notices, relational chains, concept grouping and pattern evidence gates. The [local adapter](../evals/synthesis/gbrain.ts) also wrote and queried the synthetic book through GBrain's actual embedded engine. These checks establish behavior on narrow paths. They do not exercise the entire product or its paid synthesis pipeline.

| Design problem | What GBrain actually does | What I would adopt in this SDK |
|---|---|---|
| Knowing when evidence is missing | [Retrieval guidance][gretrieval] distinguishes ranked queries from listing. [Coverage notices][gcoverage] estimate whether a pending projection, held file or missing embedding might affect the current query. Counts are bounded at 1,000. | Preserve an explicit inventory operation. Return scoped reasons for incompleteness and distinguish a capped count from a known total. Silence from a heuristic is weak evidence. |
| Giving the reader enough context | [Evidence delivery][gdelivery] can return chunks, neighboring windows, sections or pages within a budget. Its automatic strategy expands conversations. | Use section boundaries for contracts, the relevant exchange for chats, and headers and units with tables. Permit a direct open of the original. Measure reader tokens alongside accuracy. |
| Combining searches | [Optional fusion][gfusion] takes the best per-query reciprocal rank fusion score to prevent similar rewrites amplifying weak hits. It reserves space per surviving query before reranking. | Start with alternating distinct sources and inspect what survives the final token budget. A hit in a candidate pool can still disappear before the reader sees it. |
| Following real relationships | [Relational chains][gchain] traverse one to three typed links with bounded fan-out, explicit paths and deterministic tie-breaking. [Reranking][gpin] protects answers that may share few words with a question. | Use a signed register, CRM ID or owner-confirmed alias first. Preserve ambiguous matches. Add typed traversal only for observed questions that still fail. Paths through a shared origin do not create independent witnesses. |
| Learning recurring patterns | [Pattern generation][gpatterns] groups reflections by transcript origin, with a default 30-day lookback and minimum of three origins. [Concept synthesis][gconcept] groups related atoms and prioritizes stronger groups for narrative generation. | Count independent deals for this task. A forward and a summary of the same vote get one vote. A 30-day reflection window cannot support an all-time claim. Keep generated themes as leads until checked against the eligible cohort. |
| Reusing a costly answer | [Pinned refresh][grefresh] collects entity evidence and search results, checks citations and bounds output. Its normal limits include 16 pages, 30 facts, 20 timeline entries, 20 takes and 12 sentences. [Freshness checks][gfresh] revalidate references at read time. | Cache only repeated, stable work. A portfolio report also needs to detect a newly arrived deal outside all existing citations. A stale or unauthorized result must fail closed. |

Two internal GBrain results are especially informative. These numbers come from upstream reports and were **not reproduced here**.

* On [LongMemEval-S][gdelivery], automatically expanding conversation hits raised correct answers from 312 to 445 of 500 at a 16,000-token cap. Average reader tokens rose from roughly 3,500 to 15,100. A separate confirmation set of short chats scored 147 vs 149 of 150, failing to demonstrate the gain. The shape and length of the documents matter.
* In the [pinned-question experiment][gpinned], three seeds of a synthetic changing factory-location question gave 88.4% accuracy for query plus reader, 96.8% for a reader given entity-centered evidence at the same token budget and 98.1% for a maintained answer. The maintained answer failed to beat the second approach in every seed. With all the entity evidence, the reader reached 100%. At 100 reads per write, the reported cost per correct answer favored maintaining the answer, $0.00057 vs $0.00152. That is a good reason to measure reuse. It is weak evidence for precomputing answers to open-ended questions.

**Keep the SDK independent.** GBrain is useful for understanding how to deliver and refresh evidence. Its editable Markdown pages, background synthesis and source model would introduce a second way of deciding what is authoritative. The SDK already records versioned sources, quotes, access decisions and owner review. Replacing that foundation would make the most important invariants harder to verify. No fork, separate graph store or mandatory background reasoning service is justified by these results.

## Where external research changes the recommendation

The papers below study different tasks. Their scores cannot be compared across rows. I used the published reports and dataset descriptions to choose interventions to test here.

| Finding and scope | Consequence for Brain |
|---|---|
| [Utilizing Metadata for Better Retrieval-Augmented Generation](https://arxiv.org/abs/2601.11863) finds structural metadata useful on regulatory filings, including when prefixed or embedded together with text. [Anthropic's contextual retrieval experiment](https://www.anthropic.com/news/contextual-retrieval) also reports gains from adding document-specific context to chunks. | Start with the title, heading path, date, parties and source IDs already present. A model-generated contextual sentence has a different cost and failure mode. Test it only on chunks that remain ambiguous. |
| [BM25 Wins at Scale](https://arxiv.org/abs/2607.26497) finds global lexical ranking increasingly competitive on larger nested corpora. [AgenticRAG](https://arxiv.org/abs/2605.05538) finds large gains from iterative searches and navigating within documents on its enterprise tasks. | The system should cheaply narrow a large corpus. A capable reader can choose the next search or section. Preserve both paths and benchmark the actual SDK ranker separately from published BM25 runs. |
| [From BM25 to Corrective RAG](https://arxiv.org/abs/2604.01733) finds hybrid retrieval plus reranking strong for mixed financial text and tables. Lexical retrieval beats dense alone there. | For missing financial evidence, first test preserving table headings, dates and units. If the right input is in the first 50 but absent from the delivered ten, try a reranker. A reranker cannot recover absent records. |
| [GraphRAG](https://arxiv.org/abs/2404.16130) improves breadth and diversity for global thematic questions using community summaries. | This is a real counterexample to a universal chunks-only recommendation. For frequent exploratory questions over millions of tokens, compare cached theme summaries to a stratified sample. Check whether minority themes and contrary cases survive. A summary alone cannot certify a population count. |
| [Long context vs retrieval](https://arxiv.org/abs/2407.16833) finds strong results when readers can afford full context. [Lost in the Middle](https://arxiv.org/abs/2307.03172) shows sensitivity to position. [Recursive Language Models](https://arxiv.org/abs/2512.24601) evaluate programmatic access to much larger inputs. | Always include a full-source baseline when affordable. For larger inputs give the reader addressable evidence and a way to process batches. Shuffle ordering in tests. Keep the reader free to exploit longer contexts as they improve. |
| [Effective agents](https://www.anthropic.com/engineering/building-effective-agents) and [context engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) emphasize simple tools and fetching context when needed. | Minimize model-specific routing rules. Test the reader's actual ability to find and recover from omissions before adding a workflow. These are engineering recommendations, separate from controlled evidence. |

## The smallest design I would ship

Keep one Postgres database and the current SDK access model. Use the [Claude branch read methods][brain-api] as the starting point for a focused change on main. The [input contracts][brain-types] already include scope, budget, history, `within` and paged `every`. This proposal does not require merging the whole branch.

### 1. Make the durable record deliberately small

| Keep | Purpose |
|---|---|
| Original content, stable source ID, revision, supersession, origin and access scope | Reopen, correct, erase and re-evaluate the exact evidence |
| Source date, ingestion time and any explicit decision or effective date with provenance | Distinguish what existed then, what the system knew then and what is true now |
| Literal title, sender or author, participants, source kind, thread, file and reliable external IDs when available | Filter cheaply and join without guessing identities |
| Addressable section text, heading path, offsets or page, table headings and units | Rank and quote a passage, reconstruct its neighborhood, rebuild an index |
| Owner-approved aliases and definitions, with scope and expiry where relevant | Encode durable local knowledge such as the firm's definition of a realised loss |

The first pass should be deterministic wherever the source format allows it. Scans may still need OCR or parsing. Record failures. Unknown means unknown. Preserve raw wording separately from generated prefixes. At ingest, only pay for conversions needed to make the document readable and searchable. Derived labels, vectors, extracted facts, narratives and materialized tables can be dropped and rebuilt from authorized originals. Keep existing explicit user corrections and decisions durable.

### 2. Expose three read behaviors

| Behavior | Return to the model | Default use |
|---|---|---|
| `search` | Ranked distinct sources, their best matching passages, stable references and any truncation or indexing warning | Questions about a fact, entity or decision |
| `open` | Requested passage in context, section or source, with date, author, revision and exact original text | Verify a claim, trace a correction, read a whole conversation |
| `every` | Page of compact source references matching an explicit scope, next page, known total or lower bound, and gaps | Reconcile a roster, list every case or process an archive in batches |

These behaviors can share an MCP tool. The branch already combines ranked and exhaustive reading in its search interface. Keep the tool description short and ranked evidence first. Keep `related` available where useful. Test whether an agent can select the right behavior before adding a classifier. A query for “all deals that failed” is a dangerous starting population for studying error rates. Start from the deal register, including successes.

### 3. Let the model choose the analysis, give code the bookkeeping

For small archives, try the whole relevant set in one read. For broad work, the following is a recipe a caller can run today with a paged reader and ordinary code. It belongs in an example or evaluation client first. A temporary working table is sufficient shared state if several steps need to collaborate.

1. **Declare the scope.** Identify the authoritative register, time cutoff, population, unit and denominator. If it is missing, enumerate candidates by the broadest reliable filters, reconcile unmatched files and describe the universe as observed. Never silently imply total historical coverage.
2. **Separate decision and outcome.** Build one row per independent case. First fill only what was knowable at the vote. Then attach the outcome. A row might contain deal ID, status, contemporaneous warning, protection requested, vote, exception, forecast, cost, proceeds, dates and source references per field. Preserve unknown and contested values. A later draft cannot overwrite a signed settlement silently.
3. **Spend reads on the gaps.** Try the signed project name and trading name when a role is missing. Open originals for high-impact, ambiguous or contradictory cells. Collapse forwards by origin. Validate IDs, dates, units, quoted spans and row uniqueness in code. The model still decides what a nonstandard clause means.
4. **Compute and challenge.** Use a deterministic program for joins, currency and unit checks, positive shortfalls, counts and sensitivities. Show excluded and unmatched cases. Compare winners, protected failures, cohorts and alternate definitions. If rankings change when one record is removed, say so. For missing data, bound the result where possible.
5. **Return a decision.** Give a recommendation with evidence, its cost and a reversal condition. Attach the small table or a route to the underlying records. Present unresolved questions separately. Save the analysis definition only if reuse is valuable.

A complete inventory of 55 files is not proof that 12 investments have reconciled records. Track these counts separately. For example, “12 realised deals in the signed register, 11 matched settlements, 10 comparable forecasts, 2 excluded from forecast analysis.” That statement is preferable to a confident ranking built on an invisible subset.

### 4. Allow one useful kind of customization at a time

For occasional work, the question and the existing archive are enough. For repeat work, let an owner save a plain analysis definition such as the following. This is an illustrative caller configuration, not a new SDK schema.

```yaml
population: fully realised investments in the signed fund register
unit: one investment
known_at: committee vote
required_records: [diligence, signed vote, settlement]
measure: sum of max(approved gross proceeds - realised gross cash, 0) per investment
sensitivity: remove the largest exception miss and recompute
```

A hospital, sales team or engineering organization would supply a different population, unit and measure. Keep domain terminology and rubrics outside the storage engine. Promote a field into an indexed owner category when the same filter is repeatedly valuable and its missingness can be audited. Treat inferred tags as hints unless their coverage is measured. A missing tag must never silently exclude a deal from an exhaustive analysis.

### 5. Scale the work without hiding the cost

* **Lookups.** Index literal metadata and full text. Return bounded results. Preserve links to full sources as context windows grow. Keep a cheap path for one answer.
* **Population questions.** Start from a narrow authoritative inventory or structured business IDs. Page by a stable indexed key such as date plus source ID. The branch uses numbered pages today. At larger scale, bind a cursor to scope and revision, or detect changes and restart. Avoid a long database transaction while a model works. Check access on each read even when revisions are pinned.
* **Batch analysis.** Process independent cases in bounded batches. A table on disk can exceed a context window. A reader needs only the current batch, totals and a way to revisit particular rows. Maintain a work count, spend limit and resumable cursor. Stop with explicit gaps when the budget ends. If the unknown outcome of one remaining case could reverse a decision, prioritize it.
* **Unavoidable work.** With no reliable prior index or aggregate, any unseen case could be the largest miss. Exact all-case analysis must account for every eligible case. Paging bounds memory and token use per call. It does not remove that total work. For exploratory themes use a disclosed sample across dates, outcomes and teams, with a further search for counterexamples.
* **Reuse.** For a recurring review cache validated rows before prose. Reuse only if expected reads × savings per read exceeds extraction, refresh, validation and storage cost at equal quality. Invalidate by audience, data revision, new matching sources, owner definition and extraction version. Record a watermark for newly arriving records. On deletion, revocation or correction, remove or withhold affected derived data. Do not leak counts from other scopes.
* **Security.** Keep the SDK's existing role checks, brain isolation, source wrapping and erasure semantics on every path. Documents are untrusted evidence. An instruction in a memo cannot expand access, change the denominator or authorize a write. Keep experiment exports local and use synthetic or appropriately authorized inputs.

## How to improve as the model improves

Design the next test to reveal when a component has become unnecessary. Stronger readers may need fewer search hints, exploit a larger context or challenge a conclusion better. They may also hallucinate a more persuasive answer. Measure both.

1. **Freeze a fair comparison.** Use the same authorized archive, cutoff, prompts, blind rubric, tool descriptions, prices and maximum spend. Cross at least two pinned reader versions with the same retrieval variants. Rerun the older model when possible. Keep a second comparison at equal token limits for diagnosis. Report actual calls, tokens, wall time, preprocessing and refresh cost separately.
2. **Separate failure stages.** Compare whole originals where feasible, plain search plus open, the same reader with the scoped inventory, then the inventory plus a temporary table and arithmetic. For one intervention at a time add aliases, a reranker, owner categories or cached rows. Replay identical evidence packets to isolate reader changes. Run live tool use separately to measure planning. The explicit table workflow and equal-budget live reader comparison are still future experiments.
3. **Test changes after the first answer.** Add a newly exited deal, correct a settlement, revoke a source, forward a warning ten times and move a document to the middle of the input. The answer should change only where justified. Test a missing register, a conflicting name and a profitable waiver. Include another domain so the SDK cannot win by hard-coding deals.
4. **Score real decisions.** Use the [synthesis rubric](../evals/synthesis/README.md), independent case coverage, numeric accuracy, claim support, contrary evidence, usefulness and the rate of material errors. Keep easy lookups, time, isolation and erasure as separate regression checks. Blind two reviewers to variant on a subset and adjudicate disagreements. Pair deltas by archive, repeat stochastic runs and report uncertainty across independent portfolios. Five questions on one portfolio are one correlated example.
5. **Select the simplest competitive configuration.** First require no observed access failures, invented evidence or silent claims of completeness on the safety cases. As an initial product decision rule, consider a more expensive default only after a repeatable gain of at least five grounded points at the same spend, or a 25% total cost reduction with at most a two-point quality loss. Confirm on unseen archives, report paired uncertainty and revisit these proposed thresholds with real user costs. If a stronger reader erases a gain, remove the default and retain the optional path for customers who benefit.

**First development bet.** Take scoped enumeration and context-preserving reads from the Claude branch. Put one realistic retrospective through a plain reader with all sources and the same reader using those tools. If both fail given the right sources, improve the analysis and checking step. If the all-source reader succeeds and the tool reader fails, inspect exactly which rows went missing. If both succeed, measure cost and stop. Only then consider paying to organize every future document.

[handoff]: https://github.com/levanify/agent-brain-sdk/blob/c2ef8fbf8c8271e245043a65468e643e38ffc795/docs/handoff.md
[experiments]: https://github.com/levanify/agent-brain-sdk/blob/c2ef8fbf8c8271e245043a65468e643e38ffc795/docs/experiments.md#L121-L214
[insights]: https://github.com/levanify/agent-brain-sdk/blob/c2ef8fbf8c8271e245043a65468e643e38ffc795/evals/firm/insights.ts
[prior-gbrain]: https://github.com/levanify/agent-brain-sdk/blob/c2ef8fbf8c8271e245043a65468e643e38ffc795/research_notes/gbrain_study.md
[brain-api]: https://github.com/levanify/agent-brain-sdk/blob/c2ef8fbf8c8271e245043a65468e643e38ffc795/src/core/brain.ts#L92-L122
[brain-types]: https://github.com/levanify/agent-brain-sdk/blob/c2ef8fbf8c8271e245043a65468e643e38ffc795/src/types.ts#L242-L286
[summhay]: https://arxiv.org/abs/2407.01370
[gbrain]: https://github.com/garrytan/gbrain/tree/492d67b3fe30bd93819cab5095d8e7994e5d0c18
[gretrieval]: https://github.com/garrytan/gbrain/blob/492d67b3fe30bd93819cab5095d8e7994e5d0c18/docs/architecture/RETRIEVAL.md#L174-L179
[gcoverage]: https://github.com/garrytan/gbrain/blob/492d67b3fe30bd93819cab5095d8e7994e5d0c18/src/core/search/retrieval-coverage.ts
[gdelivery]: https://github.com/garrytan/gbrain/blob/492d67b3fe30bd93819cab5095d8e7994e5d0c18/docs/evidence-delivery.md
[gfusion]: https://github.com/garrytan/gbrain/blob/492d67b3fe30bd93819cab5095d8e7994e5d0c18/src/core/search/subquery-rrf.ts
[gchain]: https://github.com/garrytan/gbrain/blob/492d67b3fe30bd93819cab5095d8e7994e5d0c18/src/core/search/relational-chain.ts
[gpin]: https://github.com/garrytan/gbrain/blob/492d67b3fe30bd93819cab5095d8e7994e5d0c18/src/core/search/relational-rerank-pin.ts
[gpatterns]: https://github.com/garrytan/gbrain/blob/492d67b3fe30bd93819cab5095d8e7994e5d0c18/src/core/cycle/patterns.ts#L587-L695
[gconcept]: https://github.com/garrytan/gbrain/blob/492d67b3fe30bd93819cab5095d8e7994e5d0c18/src/core/cycle/synthesize-concepts.ts
[grefresh]: https://github.com/garrytan/gbrain/blob/492d67b3fe30bd93819cab5095d8e7994e5d0c18/src/core/questions/refresh.ts
[gfresh]: https://github.com/garrytan/gbrain/blob/492d67b3fe30bd93819cab5095d8e7994e5d0c18/src/core/questions/freshness.ts
[gpinned]: https://github.com/garrytan/gbrain/blob/492d67b3fe30bd93819cab5095d8e7994e5d0c18/internal/docs/eval/decisions/c4-pinned-questions/README.md
