# Evaluating Agent Brain

For broad questions such as “which mistakes cost us most across all our deals?”, use the [synthesis benchmark](../synthesis/README.md) and [worked example](../synthesis/example.md). The [design study](../../docs/brain-design-study.md) connects the experiments to SDK choices.

Use **EnterpriseRAG-Bench** for enterprise QA at scale, **Handoffs and the investment firm** for local development, and **EverMemBench-Dynamic** for transfer to chat. Start with the question “Can the reader get every source it needs within its budget?” Then check whether a reader actually gives a correct, supported answer. A better rank can leave answers unchanged.

## What the existing reports suggest

These are historical results from this repo. Models, judges, samples and budgets differ.

* [Enterprise](../enterprise/README.md) reported 90.6 overall on 350 questions with Opus. Both Opus and Sonnet scored **54 on project questions** across documents. Even with gold documents on the 12 development project questions, Opus scored 62. Plan separate experiments on retrieval and synthesis.
* [The firm](../firm/README.md) has 3,778 sources, 308 questions and private mailboxes. On Project Falcon, organising increased one-search document recall from 65.5% to 94%. Across the reported 59 answer trials Haiku gained just one correct answer. Track tool calls and cost when accuracy saturates.
* [OrgMemBench](../orgmem/README.md) found a difference of −0.012 on medium after organising, with a reported interval spanning zero. Evidence classification scored 0.35. [GroupMemBench](../more/README.md) knowledge updates scored 39 and 50 in two samples of the same tasks. Measure authority, effective date and who said what separately.
* [The research survey](../../research_notes/papers_and_benchmarks.md#8-benchmarks) proposes a graph ablation at equal budget. [The design](../../docs/design.md) makes source history, owner decisions and erasure product requirements. An average QA score cannot establish those properties.

## Measured development baselines

SDK e06f631, Node 24.22.3, search only, no model calls. Across five suites, 549 questions were run, 495 with labelled evidence. These newly measured scores describe the SDK's returned sources. Public development samples use full corpora for their selected topic or collection. Confirmation splits were left unscored. Several jobs shared the computer, so timing in run files is unsuitable for a performance claim.

| Suite | Sources | Questions with evidence / total | Recall@10 | All@10 | All@25 | nDCG@10 |
|---|---:|---:|---:|---:|---:|---:|
| Harbourline | 20 | 18 / 20 | 97.22% | 94.44% | 100% | 0.8665 |
| Handoffs | 84 | 84 / 96 | 82.54% | 64.29% | 77.38% | 0.5929 |
| EverMemBench-Dynamic | 723 | 153 / 153 | 54.07% | 16.34% | 26.80% | 0.5955 |
| BEIR SciFact | 5,183 | 120 / 120 | 81.11% | 78.33% | 85.83% | 0.7050 |
| MultiHop-RAG | 609 | 120 / 160 | 86.88% | 66.67% | 85.00% | 0.7862 |

**Handoffs.** One search found every required source in ten for all 12 direct lookups and six of 12 project-to-supplier questions. It did so for **zero of 12 weekend escalation questions** and zero of 12 cost comparisons. Even at 25, every escalation case missed evidence. The lifecycle checks passed. A repeat with unchanged code produced the same aggregate metrics but three gains and three losses on All@10. Source IDs are random and tied scores can shift. Repeat close comparisons before acting on an individual change.

**MultiHop-RAG.** Of 120 evidence-bearing questions, 80 had complete evidence in ten and 102 in 25. At ten, 53 of 61 two-source questions were complete, versus 27 of 59 requiring three or four. The SDK flagged 38 of 40 null questions as weak, but it also flagged 27 of the 80 complete top-ten results. A weak flag alone would make a poor refusal rule. Measure abstention with the reader before changing that behavior.

**EverMemBench-Dynamic.** Use recall@10 for iteration here. For 44 of 153 questions, the reference spans more than ten group-days, making complete coverage at ten impossible. In the 50-question F_MH slice, 48 found at least one relevant group-day in ten, but only one found all the referenced context in 25. Reference recall at ten was 30.20% on F_MH, 61.18% on F_TP and 71.92% on F_SH. Test a second search constrained by dates or identifiers. Check the actual answers too, since a reader might need only part of the labelled context.

## Reproduce the local scorecard

Run from the repository root with Node 22.12+ and the pinned pnpm 10.11.1. Install once with `pnpm install --frozen-lockfile`. These runs call the actual SDK in a fresh in-memory PGlite database. They use no model, network service, credentials or existing brain.

```bash
S=evals/scorecard
node --import tsx "$S/run.ts" harbour dev before
node --import tsx "$S/run.ts" handoffs dev before
# Change the implementation, keeping the benchmark fixed.
node --import tsx "$S/run.ts" handoffs dev after
node --import tsx "$S/compare.ts" "$S/runs/handoffs-dev-before.json" "$S/runs/handoffs-dev-after.json" all10
```

The newer file reader adds metadata to the Harbourline inputs. Compare those runs to `baselines/harbour-reader.json`, recorded on the development worktree based on `c2ef8fb` with the changes documented in [the experiments log](../../docs/experiments.md). Keep `harbour.json` for the older reader. The comparator rejects different input fingerprints.

To measure against [the saved development runs](baselines), use the corresponding reference file as the first argument. The reference contains per-question ranks in evidence-key order (zero means missing), weak signals, a fingerprint and version information. It omits source and question text.

```bash
node --import tsx "$S/compare.ts" "$S/baselines/handoffs.json" "$S/runs/handoffs-dev-after.json" all10
# To save a new development reference after review, choose a fresh filename.
node --import tsx "$S/archive.ts" "$S/runs/handoffs-dev-after.json" "$S/runs/next-reference.json"
```

Each label is write-once per suite and split. Keep the baseline JSON outside the repo if switching worktrees. The ignored runs directory contains the questions, expected and retrieved keys, weak flag, per-query times, scores by type, feed time, Git HEAD and status, Node version and input fingerprint. Commit the intended implementation before measuring. A dirty status alone cannot reconstruct edits. Use the same machine and runtime for latency, with no competing jobs. Inspect any IDs printed by the comparator in both JSON files.

### Public data

Use fresh directories. Fetching requires Bash, curl, shasum and unzip. [fetch.sh](fetch.sh) pins the Hugging Face revisions and checks all three downloads. Retain upstream notices and consult data terms before redistribution. Public corpora stay out of Git.

```bash
S=evals/scorecard
D=$(mktemp -d)
bash "$S/fetch.sh" ever "$D/ever"
bash "$S/fetch.sh" multi "$D/multi"
bash "$S/fetch.sh" scifact "$D/beir"
node --import tsx "$S/run.ts" ever dev before "$D/ever"
node --import tsx "$S/run.ts" multi dev before "$D/multi"
node --import tsx "$S/run.ts" scifact dev before "$D/beir/scifact"
```

To check an adapter quickly, substitute `smoke` for `dev` on a public suite. This selects up to four development questions per type by hash, includes all their labelled sources and pads the corpus to at least 80 documents by key hash. The reduced search space makes this an intentionally easy installation check. Never compare these scores with a full corpus.

Repeat with a new label to compare. Replace `dev` with `test` only after freezing the candidate. Keep the data directory or record its path. Full local runs can take minutes per suite. The retrieval tasks below are adaptations. Official leaderboards use their own scoring, readers and corpora.

| Suite | Development | Reserved for confirmation | Unit of evidence and caveat |
|---|---|---|---|
| [Harbourline](../questions.json) | 20 questions on the existing 20 files, parsed through readFileAs | None | File. Two questions have no labelled evidence. Finding the unsolicited email says nothing about how an agent treats it. |
| [Handoffs](handoffs.ts) | 12 projects, 84 sources, 96 questions | 12 other projects with the same templates | File. Two regions share a project name. Each project has kickoff, award, duty roster, rumour, minutes, invoice and a distracting archive note. The split checks names and values, with limited linguistic diversity. |
| [EverMemBench-Dynamic](https://huggingface.co/datasets/EverMind-AI/EverMemBench-Dynamic), Hu et al., Apache-2.0 | Topic 01, 723 group-days, 153 questions | Topic 02, 715 group-days, 154 questions | All F_ questions. Index each group on each day as one chat with timestamps and speakers. Collapse references to distinct group-days. This measures context coverage. A reference can include surrounding messages, and finding a day does not guarantee the right line is visible. |
| [MultiHop-RAG](https://github.com/yixuantt/MultiHop-RAG), Tang and Yang, [ODC-BY](https://huggingface.co/datasets/yixuantt/MultiHopRAG) | All 609 articles, first 40 by hashed ID per type, 160 total | Remaining 2,396 questions, shared articles | Distinct evidence URLs. Title, publisher, timestamp and body are searchable. Upstream [scores passage text matches](https://github.com/yixuantt/MultiHop-RAG/blob/main/retrieval_evaluate.py). Here null questions measure weak signals only. |
| [BEIR SciFact](https://github.com/beir-cellar/beir), [Wadden et al.](https://github.com/allenai/scifact) | Full 5,183 abstracts, 120 train claims by hashed ID | All 300 BEIR test claims | Binary relevance to title and abstract. Use nDCG@10 as the control. Abstract retrieval cannot establish entailment or refutation. Check original publication terms. |

The Handoffs run also fails on a broken lifecycle assertion. It feeds a source twice, checks isolation from another brain through search and open, replaces it, checks the prior version and its pointer, erases both versions and attempts refeeding. It exercises the SDK as one owner with two brains. Keep the repository's multi-user, agent-role and skill tests in CI.

## Reading the outputs

* One unmodified question goes to Brain.search with its defaults (limit 10, approximate budget 3,000 tokens). Read passages followed by short results. Count a document only once at its first rank. Top 25 can contain fewer than 25 sources. No reranking, follow-up or model calls.
* **all10** is the fraction of answerable questions with every labelled source in the first ten. **recall10** averages the per-question fraction of required sources found. Also inspect recall5, recall25 and all25. A large all25 minus all10 gap suggests ranking work. Failure at both cutoffs suggests missing candidates, missing vocabulary or evidence that needs another search.
* **rr10** averages reciprocal first-relevant rank with zero for misses. **ndcg10** discounts binary gains by log2(rank + 1), divided by the ideal top-ten gain. Macro averages give each eligible question equal weight.
* **weakAbsent** counts weak responses among no-evidence questions. **weakPresent** counts weak responses on questions with evidence. Higher is preferable for the former, lower for the latter. Both measure a retrieval signal. Grade actual abstention separately. No-evidence questions never enter ranking means.
* The comparator checks protocol version, fingerprint, split and question identity. It prints percentage points, wins and losses, and 2,000 seeded paired bootstrap replicates. Handoffs resamples the six project names as clusters. Other suites resample questions, which can share evidence. Treat intervals on correlated questions or tiny slices as descriptive. A one-group interval provides no uncertainty estimate. Do not pool different suites into one number.

## Public benchmark priorities

| Priority | Benchmark and primary source | Decision it informs |
|---|---|---|
| Release | [EnterpriseRAG-Bench](https://huggingface.co/datasets/onyx-dot-app/EnterpriseRAG-Bench), MIT | 500 questions across nine work systems. Best match to the SDK at scale. Use own judge consistently, track project, conflicting, semantic, completeness and absent categories. Synthetic company and historical exposure limit generalization. |
| High | [OrgMemBench](https://github.com/JackCGardner/OrgMemBench), data CC BY 4.0 | Compare organised and plain retrieval on decisions, authority, supersession and evidence type. Distinguish what was true on a date from what was known then. [Existing runner](../orgmem/run.ts). |
| High | [GroupMemBench](https://github.com/UCSB-NLP-Chang/GroupMemBench), [data CC BY 4.0](https://huggingface.co/datasets/kimperyang/GroupMemBench) | Speaker-dependent requests, ambiguity and changing plans. Pair with EverMem's dated evidence. [Existing runner](../more/run.ts) uses Technology and Finance. |
| Guardrail | [GateMem](https://github.com/rzhub/GateMem) | Tracks downstream usefulness, privacy and deletion in agent answers. The existing [office adapter](../more/README.md) puts policy in instructions. Also test database boundaries with real roles. |
| Control | [WixQA](https://huggingface.co/datasets/Wix/WixQA), Wix.com AI Research, MIT | Check whether changes to multi-hop search hurt short support lookups. Keep expert and simulated questions separate. Use the existing [recall and agent commands](../more/run.ts). |
| Optional | [LongMemEval](https://github.com/xiaowu0162/LongMemEval), [cleaned release](https://huggingface.co/datasets/xiaowu0162/longmemeval-cleaned), MIT | Long personal histories, temporal reasoning, updates, abstention. Use one brain per history and session IDs as evidence. Exclude the 30 abstentions from retrieval per upstream. Lower relevance to a shared team. |
| Optional | [BRIGHT](https://github.com/xlang-ai/BRIGHT) | 1,385 reasoning-intensive queries. Test query rewriting or a reranker independently of enterprise jargon. Preserve domain-specific exclusions. No direct measure of collaboration. |
| Conditional | [Salesforce HERB](https://huggingface.co/datasets/Salesforce/HERB), CC BY-NC 4.0 | Useful enterprise workflows and people search. Resolve use rights before a commercial evaluation. No automatic download. |

**Unresolved benchmark name.** I could not identify a shared-memory or retrieval benchmark called “POET” in the repository, GitHub or Hugging Face searches. It is excluded from the results pending a specific reference.

### Run at company scale

[prepare.py](../enterprise/prepare.py) bridges the public Parquet release to the existing loader. It checks question IDs against the saved split, streams a single deduplicated documents file, and checks that the evidence IDs exist. For offline use put the pinned files in the target directory as questions.parquet and documents.parquet. Use a fresh directory per dataset revision.

```bash
python -m venv /tmp/brain-data-tools
/tmp/brain-data-tools/bin/pip install pyarrow==21.0.0
E=$(mktemp -d)
/tmp/brain-data-tools/bin/python evals/enterprise/prepare.py "$E" --questions-only
/tmp/brain-data-tools/bin/python evals/enterprise/prepare.py "$E"
docker run -d --rm --name agent-brain-bench -e POSTGRES_PASSWORD=bench -p 127.0.0.1:55992:5432 pgvector/pgvector:pg18
DB=postgres://postgres:bench@127.0.0.1:55992/postgres
until docker exec agent-brain-bench pg_isready -U postgres; do sleep 2; done
pnpm tsx evals/enterprise/load.ts init "$DB"
pnpm tsx evals/enterprise/load.ts shard "$DB" "$E/documents.jsonl"
pnpm tsx evals/enterprise/load.ts finish "$DB"
pnpm tsx evals/enterprise/recall.ts "$DB" "$E/questions.jsonl" dev show
```

Reserve roughly 20 GB plus download and export space. Only run init on a fresh disposable database. It drops indexes and constraints. The loader stores one local brain identity in this checkout. Complete one run before loading another. The answer prompt now omits the historical load date. The judge creates its output directory on first use. Rerun both arms with that same prompt when measuring a change. The [agent and judge steps](../enterprise/README.md#run-it-again) require a configured agent, consume tokens and use their own output format. Keep the original 150/350 split. The published test has already informed work, so reserve an unseen set for future final claims.

### Compare end-to-end answers

Without model calls, replay the saved scores against the question categories from the questions-only export.

```bash
node --import tsx evals/enterprise/compare.ts "$E/questions.jsonl" test \
  'agent-brain, Sonnet (first run)' 'agent-brain, Opus'
```

For a new run, give the same command two complete files from `evals/enterprise/runs/marks/*.jsonl` and the matching split. Use distinct filenames for every configuration, including a judge change. The existing judge caches by answer filename. A question scores zero for misalignment, otherwise the fraction of required facts present (one if no facts are required). Missing or duplicate question marks invalidate comparison. The command prints all changed question IDs. Keep the original answers, judge version, model, effort, prompts, cost, turns and latency beside the marks. The mark files alone cannot establish equal budgets.

**Archived replay** using 350 paired scores from [results.json](../enterprise/results.json) and the public question metadata. No agents were run again.

| Category | n | Sonnet | Opus | Difference in points | Paired 95% interval |
|---|---:|---:|---:|---:|---:|
| Overall | 350 | 83.32 | 90.60 | +7.28 | +4.37 to +10.46 |
| Reworded | 87 | 76.06 | 92.86 | +16.80 | +9.69 to +24.52 |
| Across a project | 28 | 53.95 | 54.15 | +0.19 | −14.80 to +15.29 |

The reader and text cleaning both changed. This comparison describes the two runs, with differences computed before rounding. The project interval is wide enough to accommodate meaningful improvement or harm.

## How to decide whether to keep a change

1. **Record one hypothesis and one primary metric before running.** For linking, try the survey's proposed target of +5 percentage points in complete evidence on multi-document questions. Keep single-document controls, false weak signals and actual wrong answers on absent questions visible. This is a suggested development threshold. Six Handoffs groups alone cannot establish a general gain.
2. **Separate the stages.** Run one search, then a fixed reader with the same limited tools, then the same reader given just gold sources. If the last arm still fails, review conflicting dates, authority, missing facts and ambiguous keys before tuning ranking. Compare plain and organised retrieval on the same corpus. Add embeddings or a reranker one at a time. Hold reader, prompts, judge, tool and evidence budgets fixed. The new runner covers single-search retrieval. Use [firm](../firm/run.ts), [Enterprise](../enterprise/answer.ts), [OrgMemBench](../orgmem/run.ts) and [more](../more/run.ts) for the existing agent tracks.
3. **Localize wins and losses.** Inspect every changed project question. Check whether each answer cites sources that support its claims, gives the right effective date and distinguishes an unverified report from a decision. Audit a balanced sample of at least 50 judge decisions when changing the judge. Freeze rubric corrections before confirmation. Track unsupported factual sentences divided by audited factual sentences, stale answers per update question, and wrong confident answers per absent question. These require answer review. The retrieval runner does not infer them from document hits.
4. **Check cost and safety.** Report median and p95 query time on an idle machine, calls and tokens per correct answer, and organising tokens per 1,000 sources. Run `pnpm tsx evals/speed.ts` for changes to database queries. Keep `pnpm typecheck && pnpm lint && pnpm test` and the lifecycle checks green. Treat any observed cross-brain disclosure, stale access after revocation, erased source resurfacing or unauthorized skill approval as blocking regardless of mean accuracy.
5. **Confirm once.** Use development inputs for iteration. Repeat unchanged runs to measure noise from ties, model variation and timing. For a release claim, look for a positive paired lower bound on the preselected primary metric and a gain that clears the practical threshold, with acceptable costs and no material control regression. If inconclusive, add independent projects. Keep subsequent real-team data consented, private and separate from development. Reused or published test sets are regression checks.

### First experiment

Compare one search against a second search using only identifiers actually visible in the first results. Keep the total evidence budget fixed. In Handoffs, a project name leads to a contract, then to an award letter, then a vendor duty roster. Check which hop fails before adding a third search. Validate any benefit on the firm’s code names and Enterprise project questions. Include a control where the reader sees the correct sources directly. The firm already tried naive term expansion, so measure the extra calls and correct answers as well as retrieval.
