# Evaluating analysis across an archive

Use this alongside the [retrieval scorecard](../scorecard/README.md) and [design study](../../docs/brain-design-study.md). The target is an investment committee memo that could change the next decision. A model that finds an anecdote and gives plausible advice should score poorly if it misses the population, misstates the arithmetic or ignores contrary evidence.

## What is here

[Meridian Review](portfolio.ts) generates 55 fictional sources. A signed register connects 12 project names to different trading names. Each realised deal has a warning, a vote and a cash settlement. Other records include a charter, a forwarded warning, a conflicting draft, a paper mark, rejected offers, an undecided bid and twelve distracting reminders. The five tasks have 31 weighted criteria, some shared across tasks.

| Task | Required analysis |
|---|---|
| `retrospective` | Rank repeat mistakes across the portfolio. Reconcile the denominator and loss measures, remove the largest miss and propose controls. |
| `redteam` | Challenge a partner's assertion that a blanket ban would have saved every loss. Specify a falsifiable test. |
| `next` | Decide whether to sign a pending bid. Identify unresolved terms, a deadline and evidence that would reverse the decision. |
| `bias` | Explain what the declined and unrealised deals can tell us about excessive conservatism. Design a better future comparison. |
| `budget` | Allocate one scarce specialist. Reconcile dollar impact, frequency, outliers and opportunity cost. |

The [worked memo](example.md) shows the intended standard for the first task. It was written with the answer key visible. The unit tests reconcile the cited rows and totals to the fixtures. Keep it away from readers. The `test` variant changes names, outcomes and the leading exposure but shares templates and public code. Use it as a transfer check. For a release claim, add privately held, independently authored portfolios before tuning further.

## Reproduce the SDK experiments

Run from the SDK root with a Git checkout, Node 22.12+ and pnpm 10.11.1. The measured SDK runs used Node 24.22.3. Each label creates a new directory under ignored `evals/synthesis/runs/` and refuses to overwrite it. The first four modes use a local in-memory brain with no organiser or embedder. The optional `agent` mode calls a paid reader.

```bash
pnpm install --frozen-lockfile
node --import tsx evals/synthesis/run.ts dev main-one one
node --import tsx evals/synthesis/run.ts dev main-plan plan
SYNTH_TITLES=blank node --import tsx evals/synthesis/run.ts dev main-blank plan
SYNTH_TITLES=blank node --import tsx evals/synthesis/run.ts dev main-blank-one one
node --import tsx evals/synthesis/run.ts dev originals full
node --import tsx evals/synthesis/anchors.ts > evals/synthesis/runs/anchors.json
```

* **one** uses the literal question with the SDK's default search settings. It reads passages then the extra hits, taking at most 25 distinct source IDs.
* **plan** alternates ranks across the five to seven hand-written searches for that task, deduplicating sources and keeping up to 25. This tests a deliberately informed search strategy. A model did not generate these terms. It takes more calls than a single search.
* **full** provides every original as a reading control. It tests what the reader can do without a retrieval bottleneck when the archive fits.
* **scan** obtains the inventory through this SDK's paged `Brain.every`, reusing the first page's change token. It uses the date scope starting 1900-01-01, checks totals, missing warnings and all IDs. All supplied fixtures fall within this scope. On main this method is unavailable.
* **anchors.ts** finds and opens the signed register on main, parses the project and trading names from its text and tries four ways of looking up the remaining three documents per investment. The result contains individual counts at three and ten, including any losses at the smaller budget. The queries for each named document type are specific to this fixture.

The SDK modes save a manifest containing the book fingerprint, SDK revision, selected source paths with local modifications, model settings and per-task results. Save a copy of the harness revision as well when comparing code changes. In offline modes the files `TASK.prompt.txt` and `TASK.sources.json` contain the prompt and the original fixture documents selected by ID. This isolates source selection. It does **not** test the text actually delivered to the model by the SDK's tools. `SYNTH_TITLES=blank` substitutes “Archive entry” at indexing time, retaining the ID. Exported documents still contain original titles. The full mode includes distractors. No gold criteria or planned search terms are exported to readers.

To compare another trusted SDK checkout, install its dependencies separately. The harness imports that checkout's code. The measured Claude branch was `c2ef8fbf8c8271e245043a65468e643e38ffc795`. The comparison used main `e06f631991d2d5ddffcc58501a56f04bbeb5105c` plus the new evaluation files.

```bash
# In a fresh clone where the sibling worktree does not yet exist
git worktree add --detach ../agent-brain-sdk-claude c2ef8fbf8c8271e245043a65468e643e38ffc795
pnpm --dir ../agent-brain-sdk-claude install --frozen-lockfile

for mode in one plan scan; do
  SYNTH_SDK=../agent-brain-sdk-claude node --import tsx evals/synthesis/run.ts dev "claude-$mode" "$mode"
done
```

### Optional GBrain comparison

Use a trusted checkout of [GBrain](https://github.com/garrytan/gbrain) and Bun (tested on 1.4.4). The following installs its pinned dependencies without project install scripts. The adapter depends on internal GBrain interfaces at this revision. It needs an isolated home, a new output file and no live database or model configuration.

```bash
git clone https://github.com/garrytan/gbrain.git ../gbrain
git -C ../gbrain switch --detach 492d67b3fe30bd93819cab5095d8e7994e5d0c18
(cd ../gbrain && bun install --frozen-lockfile --ignore-scripts)
mkdir -p evals/synthesis/runs
env -i PATH="$PATH" HOME="$(mktemp -d)" TMPDIR=/tmp bun evals/synthesis/gbrain.ts ../gbrain evals/synthesis/runs/gbrain.json
```

[gbrain.ts](gbrain.ts) uses GBrain's PGlite schema and its upstream test helper for real page writes. It imports the same 55 sources as notes with titles and dates, verifies the page inventory, then calls the local `query` tool with expansion and caching disabled, no embeddings and a limit of 25. It reuses identical query results across tasks. No model, custom edges or background synthesis. This uses GBrain's own page semantics and result budget. Avoid comparisons of latency or ranking superiority against SDK default settings.

The focused upstream checks used this command from the GBrain directory.

```bash
env -i PATH="$PATH" HOME="$(mktemp -d)" TMPDIR=/tmp bun test \
  test/relational-chain.test.ts test/evidence-delivery.test.ts \
  test/retrieval-coverage-notices.test.ts test/cycle-synthesize-concepts-grouping.test.ts \
  test/cycle-patterns-evidence-gate.serial.test.ts
```

## Measure evidence and answers separately

A criterion's `needs` is a list of groups. One document from **each** group is required. For example, `[["D001","D002"],["D003"]]` accepts either of the first two documents plus the third. Repeated copies give no extra credit. The score is relative to the key's designated evidence. Review legitimate alternative support and update a future version of the key consistently across all methods.

| Field | Meaning, on a 0–100 scale |
|---|---|
| `evidenceCoverage` | Weighted mean of the fraction of required groups present for each criterion |
| `availableWeight` | Percentage of criterion weight with every required group present in the selected documents |
| `content` | Human-assigned weighted credit, independent of the automated citation test |
| `grounded` | Same credit restricted to criteria with references to all required groups in the answer and review |
| `score` | Grounded score, set to zero on any recorded fatal error or invalid bracketed source ID |

Report means across prompts and the blocked count. Show individual results too. The first two scores diagnose the input to the reader. An answer can have every document available and still be wrong. The [measured baseline](baseline.json) includes only these first two measures. The [design study](../../docs/brain-design-study.md#what-i-tested-here) explains the differences. In particular, none of the ranked runs supplied all 26 sources needed for the retrospective's reconciliation under the 25-document cap. The scan result is a control. The five prompts reuse one portfolio and cannot support independent confidence intervals.

### Produce and grade actual answers

**For a fixed evidence packet**, start a fresh reader for every task and give it exactly `TASK.prompt.txt` plus `TASK.sources.json`. No tools, repository access, memory of other tasks or external facts. Store its reply in `TASK.md` next to those files. Record the reader version, generation settings, cost, time and token budget alongside the packet. Repeat with new labels. A shell example for an already authenticated Claude CLI follows. It sends the packet to a model and incurs usage. Use only permitted data.

```bash
# Run after creating the "originals" packets above
set -e
run="$PWD/evals/synthesis/runs/originals"
reader_dir="$(mktemp -d)"
for prompt in "$run"/*.prompt.txt; do
  task="${prompt%.prompt.txt}"
  (cd "$reader_dir" && cat "$prompt" <(printf '\n\nSource records\n') "$task.sources.json" | \
    claude -p --tools '' --no-session-persistence --setting-sources '' --model sonnet) > "$task.md"
done
```

**For a live tool-using reader**, use the existing [agent harness](../agent.ts) with an authenticated Claude Code CLI. It runs a local SDK MCP server, limits each question to 60 turns and records the reader's answers and usage. This also incurs usage. Pin a concrete model version for comparisons. Main allows search, open and related. The other branch's tool list differs. The manifest records calls, but does not prove which returned documents the reader actually saw.

```bash
env -u AGENT_BRAIN_EMBED node --import tsx evals/synthesis/run.ts dev live-sonnet agent sonnet
```

**For either route**, after all answers exist, generate the review forms once. Use the matching book and run label.

```bash
node --import tsx evals/synthesis/grade.ts dev originals guide
# Complete the five *.review.json files in evals/synthesis/runs/originals
node --import tsx evals/synthesis/grade.ts dev originals score
```

1. Give the reviewer anonymous answers, the guide and `review-sources.json`. Keep review material out of model context. Check the meaning of each source, the figures and whether it supports the cited sentence. Accept other well-supported decisions. Do not require the same recommendation as the example.
2. Enter `reviewer`, a reason per criterion and integer `grade`. Use 0 for missing or wrong, 1 for a defensible partial answer with a material omission, 2 for the complete criterion. For positive credit paste an exact quote and enter supporting IDs such as `["D001","D003"]`. Every ID must occur separately as `[D001]` or `[D003]` in the answer. Include the relevant rows of an appendix when checking a total. The key in the book controls weights and evidence requirements.
3. Record material errors in `fatalErrors`, for example inventing a settlement, treating the unrealised mark as cash, using unavailable future information as prior knowledge or representing all associated shortfall as proven savings. An invalid source in a review mark must be corrected before scoring. An unknown standalone bracketed ID in the answer blocks that answer. Reserve brackets for source IDs.
4. The grader checks book and answer digests, one mark per criterion, quotes, references and evidence groups. For offline packets it restricts citations to selected documents. For a live agent it checks against the whole archive. It cannot establish entailment, completeness of unmarked claims or reviewer judgment. A second blinded reviewer should independently score a sample before using the result to choose defaults.

To add a new archive, pass a path to a JSON book instead of `dev` to both scripts. Follow [case.ts](case.ts). Give sources stable IDs, titles, ISO dates, kinds and original text. Keep each task's question separate from the planned searches, criteria, weights and supporting source groups. Choose cases that change the answer if one decisive record changes. Make room for “cannot tell” when appropriate.

## Public benchmark for multi-document synthesis

[SummHay paper](https://arxiv.org/abs/2407.01370) · [Dataset and terms](https://huggingface.co/datasets/Salesforce/summary-of-a-haystack) · [Converter](summhay.py)

The converter uses curl and PyArrow. It pins the dataset revision and verifies the parquet digest. It converts all ten books, 100 documents each, with 92 prompts and 621 annotated insights. The generated files include reference labels. Give readers only the question and selected originals. Keep the generated books outside Git. Use a fresh output folder.

```bash
python3 -m venv /tmp/summhay-env
/tmp/summhay-env/bin/python -m pip install pyarrow==21.0.0
/tmp/summhay-env/bin/python evals/synthesis/summhay.py /tmp/summhay
node --import tsx evals/synthesis/run.ts /tmp/summhay/hay3.json svb one
node --import tsx evals/synthesis/run.ts /tmp/summhay/hay6.json sales one
```

For all books after freezing the experiment, run the following with a fresh label prefix. Replace `one` with `full` to export entire reading packets. For `guide` and `score`, use the same JSON path as the first argument to `grade.ts`.

```bash
for i in {0..9}; do
  node --import tsx evals/synthesis/run.ts "/tmp/summhay/hay$i.json" "frozen-$i" one
done
```

Each criterion here is one equally weighted insight. Any one of the source documents annotated with the insight is sufficient for **availability**. The converter provides a common placeholder date, generic titles, and adds reporting instructions to each query. It does not insert topic metadata, summaries, annotated insight text or upstream retrieval results into documents. The planned search list has only the original subtopic query, so it is not a decomposition experiment. This is an SDK adaptation and cannot be placed on the official leaderboard. It does not score the fidelity of the retrieved passage, the reader's summary or the completeness of its citations.

| Topic and development file | Prompts | Available insights out of all labels | Pooled | Mean per prompt |
|---|---:|---:|---:|---:|
| Silicon Valley Bank, hay3 | 9 | 67/72 | 93.06% | 93.97% |
| Salesforce customer conversations, hay6 | 10 | 55/59 | 93.22% | 93.33% |

Each run used one SDK search per question and up to 25 distinct source documents. Only these two topics were scored here. Eight remain for later tests. Use exact topic fingerprints and compare the same questions. In a changing index, ties can move individual results. Repeat close comparisons. To check the averages for any local SDK run, use the following command.

```bash
node -e 'const {rows}=require("./evals/synthesis/runs/main-plan/manifest.json")
for (const key of ["evidenceCoverage","availableWeight"]) console.log(key,(rows.reduce((n,r)=>n+r[key],0)/rows.length).toFixed(2))'
```

## Other benchmarks worth using

Choose the benchmark according to the failure. The following are research recommendations from the linked primary sources. Only the SummHay adaptation above and the SDK runs described in the [scorecard](../scorecard/README.md) have local measurements in this evaluation. A public financial analyst task rarely supplies a private firm's complete deal register, original reasons to pass and eventual investment outcomes.

| Priority and source | What it can test | How to use it here and what remains missing |
|---|---|---|
| 1. [EnterpriseRAG-Bench](../enterprise/README.md), project slice | Cross-document work in a large enterprise archive | Keep as an external scale check. Compare normal evidence and supplied evidence. Short reference answers underweight a decision memo. |
| 2. [DealBench-100](https://huggingface.co/datasets/SamuelChien821/dealbench-100) | 100 deterministic investment-banking tasks across ten synthetic transaction worlds, covering source control, valuation, bids and approvals | Test finance workflow accuracy against a known verifier. [Upstream source](https://github.com/blobfishai/deal-agent-simulation/tree/main/benchmark/dealbench100) includes the generator and grading. It does not establish whether the agent learns across the user's investment history. |
| 3. [DRACO](https://huggingface.co/datasets/perplexity-ai/draco), [ResearchRubrics](https://arxiv.org/abs/2511.07685) and [DeepResearch Bench](https://arxiv.org/abs/2506.11763) | Expert criteria, material omissions, logic, objectivity, overall report quality and citation accuracy | DRACO has a 20% finance share. Use the rubric practices to blind-grade advice and adverse evidence. For a closed archive, freeze sources and identify unsupported questions. Web access changes the task. |
| 4. [Finance Agent v2.1](https://huggingface.co/datasets/vals-ai/finance_agent) and [FinSearchComp](https://huggingface.co/datasets/ByteSeedXpert/FinSearchComp) | Public-company research, filings, calculations and complex historical investigation | Select tasks with several filings and periods. Preserve dates, original table headers and units. Report source collection separately when a search engine is required. |
| 5. [GDPval](https://huggingface.co/datasets/openai/gdpval) | Work products across occupations | Use matched briefing materials and blinded reviewers as a transfer test outside finance. Output format and domain expertise can dominate a memory change. |
| Guardrails. [Handoffs, EverMemBench-Dynamic, MultiHop-RAG and other suites](../scorecard/README.md) | Simple lookups, multiple sources, updates, missing evidence and lifecycle | Track separately so a good memo cannot hide a broken lookup, stale correction or access failure. |

For an unmodified DealBench run, its [dataset card](https://huggingface.co/datasets/SamuelChien821/dealbench-100) specifies the Harbor invocation below. Use a configured Harbor installation, supported agent and model. It may incur provider and environment costs. The command exercises the upstream agent. A Brain-backed agent adapter is needed before crediting any score to the SDK.

```bash
harbor run -d blobfishai/dealbench-100-suite -a "$AGENT" -m "$MODEL"
```

## A development loop

1. Preserve the cheap lookup, correction and access tests. Run the five local questions and two public topics at a fixed evidence budget.
2. For the same model, compare a full-source answer, search-only tool use and search with enumeration. Record which required rows were missing, what the reader ignored, wrong arithmetic, unsupported causal claims and cost per usable memo separately.
3. Change one thing. A retrieval change should repair a documented miss. An analysis change should help when the sources are already available. Charge ingestion and refresh costs at realistic reads per write.
4. Repeat across reader generations, then confirm on independent books. Freeze model versions, prompts, criteria and budgets first. Report paired gains and losses by portfolio. Keep private records and reference answers out of reader context, training examples and version control.

## Run the local suites together

From the root, set `D` to a fresh directory and use the [scorecard downloads](../scorecard/README.md#public-data) to create `$D/ever`, `$D/multi` and `$D/beir/scifact`. Run the SummHay converter above with the same `$D` as its output folder. Then run the following with a new label.

```bash
bash evals/run-local.sh candidate1 "$D"
```

This runs the five development scorecards, comparisons with the saved references, all ten adapted SummHay collections, four offline portfolio evidence controls, both deterministic portfolio reconciliations, the MIME email exercise, the register experiment and the speed test. It also runs the file test if its fixtures have been generated. The scorecards, file test and synthesis commands use PGlite by default. With `AGENT_BRAIN_TEST_DB` set to a **disposable** PostgreSQL test server, these commands create separate new databases there. They are retained until the test server is discarded. The speed command in this script stays embedded. For firm, Wix, enterprise and paid agent runs see [the benchmark directory](../README.md).

[reconcile.ts](reconcile.ts) reads the signed register from the SDK, builds a roster from it, checks body quotations through the analysis workspace and calculates per-case and aggregate values. It runs twice on each portfolio to check extraction reuse. The extractor uses hand-written rules for the synthetic document formats. The exercise measures plumbing and arithmetic. A human should still assess the resulting recommendation against the decision rubric.


[mail.ts](mail.ts) sends 21 synthetic MIME messages through the SDK file reader. Eighteen differ from the filter in just one way, with misleading addresses and filenames in their bodies. The check follows the three matching attachments across two pages and reconciles their cash back to the messages. Run it separately with `node --import tsx evals/synthesis/mail.ts`.
