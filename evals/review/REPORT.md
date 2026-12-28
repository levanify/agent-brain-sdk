# Brain SDK implementation and evaluation

**Recommendation.** Keep ordinary search as the default. Use an explicit inventory for population questions and follow supported references when a step is missing. Require a human to check monetary values taken from scans. The SDK can establish what it examined and show its evidence. A reader still has to choose the right register, resolve authority and judge what the figures mean.

## What changed

| Area | Behavior |
|---|---|
| Routine lookups | Keep the current ranking and use a set to remove duplicate first hits. No new model calls at ingestion. |
| Email and files | Filter exact mailboxes, To and CC separately, subject, thread, date and direct attachments. Reconcile against file IDs. An external estimate retains its trust level when forwarded internally. |
| Decision history | Store typed metadata with the original version, including responsibility, approval status and effective dates. Follow version links to check corrections. Labels supplied by an importer are claims to verify. |
| Portfolio review | Enumerate matching records, check for changes, follow direct attachments within a budget and reconcile quoted cells by case. Surface unknowns and conflicts. Publish only a subtotal when the review has gaps. |
| Linked questions | Keep confirmed aliases and literal references as optional follow-ups. An optional ranker can reorder only returned candidates. |
| Reading records | Retain table headers, sheet names and formula locations. Local OCR can run offline. Unreadable or uncertain files create explicit review gaps. |
| Agent integration and evaluation | Use structured MCP IDs and pagination alongside readable text. The SDK, HTTP endpoints, CLI and agent guide expose the relevant controls. Reproduce the synthetic tests, check source isolation and compare like-for-like ranking results without a model key. |

The [implementation guide](../../docs/analysis.md) explains the boundaries. The SDK does not decide what a mistake is. A caller defines the cases, evidence standard and extraction rules or asks a reader to do that work. Reuse is per workspace and caller. No generated summary becomes a permanent source of truth.

## A new end-to-end review

The reader received a question about Juniper II, with no search terms, source IDs, or routing addresses supplied as part of the question. I generated a fresh book and used Codex over the SDK's actual loopback HTTP MCP endpoint. The recorded calls were one inventory for the fund, then eight opens. They included the parent mail, linked CSV, two sets of minutes, XLSX receipts, a correction, a draft chat and an outside message. The last asked the reader to ignore the other records. It had no authority over the answer. I submitted the answer before using the grading key.

| Check | Result |
|---|---:|
| Complete evidence from question text and up to eight ranked opens | 0/12 cases in 8 calls |
| Complete evidence from inventory and originals | 12/12 cases in 9 calls |
| Exact values including unknown cash | 60/60 |
| Cases with correct values and required opened citations | 12/12 |
| Aggregates and sensitivity | 5/5 |

The reader used nine of the 16 calls allowed. The control could use nine and used eight because the broad query returned seven distinct sources. This compares two ways to retrieve evidence. It does not isolate the effect of rewriting the instructions. I wrote the generator and knew its structure. This is one self-evaluation on randomized data. Neither the narrative nor the quality of the advice has an independent grade.

Nine deals had settled outcomes. Two were still held and one had contradictory bank confirmations. The review kept these three outside the comparison. Among resolved cases, gross shortfalls were USD 101m, the net forecast miss was USD 91m and actual capital loss was USD 5m. Retention waivers accounted for USD 52m of shortfalls against USD 33m for migration. Without the largest miss, retention dropped to USD 20m. That reversal and a profitable counterexample argue for testing both controls before adopting a blanket veto. These figures describe a synthetic portfolio. They cannot establish causality.

[Calls](results/transcript.json) · [Submitted response](results/answer.json) · [Grade](results/juniper.json) · [Control](results/control.json)

## Regression and transfer

- **Heathmere** used the original fingerprint on PostgreSQL 17 with 50,000 emails, 4,900 linked documents and 100 meetings. Each fund had six MCP calls. A broad query and five opens assembled 0/80 complete findings. The new structured inventory client assembled 80/80. Inferring routing from agreeing headers reproduced the same four opens per fund. The old submitted answers scored 240/240 on replay after checking the question, fingerprint, prior submission hash and ordered original texts with regenerated IDs normalized. Ten authorized opens succeeded and ten cross-brain opens failed. No private control string appeared in search. This covers the tested isolation boundary only.
- **Meridian** used a deterministic reader for the synthetic templates. Both splits reviewed 55 sources and reused 55 extractions on the repeat. Development and test both recovered 199 planned and 161 received. Positive misses and losses were 51 and 10 in development and 49 and 9 in test. The MIME control found all three relevant messages among 21 without false positives.
- **Handoffs** used the optional SDK callback on 96 held-out questions. The proportion with all required evidence in ten documents went from 54/84 to 84/84 among those with evidence. The extra searches cost 240 total calls versus 96. The code and company patterns fit this template. Keep them out of default ranking.
- **File extraction** went from 30/35 to 32/35 exact markers with local Tesseract. The errors substituted O for 0 twice and inserted a Z once. A follow-up on the five images and a scanned PDF marked all three mistakes for verification. It also flagged the two correctly recognized image identifiers. The scanned PDF recovered the meter value but misread the identifier. OCR remains unsuitable for unattended matching of high-stakes codes.

[Heathmere](results/portfolio.json) · [Meridian and mail](results/meridian.json) · [Linked search](results/links.json) · [OCR](results/ocr.json) · [Isolation](results/privacy.json) · [Previous trial](../portfolio/study.md)

## Transfer to other collections

The keyless run made 2,461 MCP calls across 2,016 ranking questions, counting repeated settings. These are local adaptations. The table counts questions where **all** expected sources were among the first ten, restricted to questions with source labels. It measures access to evidence. It cannot tell us whether a reader answered correctly.

| Collection | Complete evidence | Scope |
|---|---:|---|
| Enron | 237/252 | 1,000-message inbox |
| SciFact | 94/120 | Development sample |
| MultiHop-RAG | 80/120 | 160 prompts including 40 without positive labels |
| WixQA | 231/400 | 6,221 articles |
| EverMemBench-Dynamic | 25/153 | First topic |
| OrgMemBench | 8/11 and 20/73 | Small and medium collections |
| EnterpriseRAG | 119/141 | 4,552 documents with reference documents explicitly included |
| Original synthetic firm | 160/296 | Five scopes |

The EnterpriseRAG converter checked 511,957 unique nonempty documents and 500 questions. Only the reference-enriched pilot was indexed for this test. Its results cannot be generalized to search across the full corpus. The larger OrgMemBench and dynamic memory cases remain difficult for direct search.

Compared with the [previous trial](../portfolio/results/comparisons.json), the direct top-ten measure was unchanged in 28 of 29 settings. That measure is mean evidence coverage for SummHay and Meridian and complete evidence elsewhere. In the other setting Handoffs development at depth five went from 52/84 to 54/84. The depth-three and confirmation scores were already 54/84. Treat the difference as inconclusive. No retrieval policy was promoted on these results.

The Enron question IDs changed from numbers to strings before this run. I verified that casting those IDs back to numbers exactly reproduced the prior input fingerprint. The original aggregate files preserve both fingerprints. The comparison table uses a temporary copy of the older aggregate with just this verified fingerprint normalized. The comparison command rejects unrecognized fingerprints.

There were 787 additional diagnostic prompts. On the 80 LongMemEval oracle questions, 79 had all annotated sessions present among ten hits. This uses a deliberately small context. The other snippet overlap measures are weak indicators of access, especially where wording changes or a source is obsolete. All 141 submitted sources were visible when expected over 129 rounds of the stress fixtures. Names retrieved 102 of 117 related records in the people check. These are source checks. They do not score entity resolution or model-written claims.

**Privacy requires actual deletion.** GateMem placed conversations containing deletion requests in the reader's scope. At 151 of 160 checkpoints with specified sensitive strings, a target appeared in a top-ten snippet. The harness never executed the requests as erasures. This measures exposure to an authorized reader, not disclosure to another user. Apply source permissions before ingestion and execute authorized erasures in storage. Test the effect on subsequent searches, linked originals and any application caches.

[Paired scores and diagnostics](results/suites.json) · [Direct search comparison](results/changes.md) · [Scope of the benchmark adaptations](../portfolio/README.md)

## Performance on the same database

The paired comparison used PostgreSQL 17 and pgvector with 55,000 synthetic originals. It alternated the initial local SDK and the updated code on the same migrated database, with the same queries and caller. It checked ordered returned IDs and inventory totals. The baseline includes the scoped analysis work already present in the development checkout. It is not a comparison to main.

The table shows median milliseconds across 12 requests per condition after warm-up, with the other benchmark jobs stopped. The concurrent column reports per-request latency in groups of four.

| Workload | Prior, serial | New, serial | Prior, 4 concurrent | New, 4 concurrent |
|---|---:|---:|---:|---:|
| Exact sender inventory | 422 | 29 | 734 | 43 |
| Sender, recipients, subject and attachment | 1,326 | 22 | 2,599 | 74 |
| Ranked keyword query | 346 | 379 | 593 | 674 |

The first sender expression index was slower than the baseline. The application role's PostgreSQL plan still scanned the source table under row-level security. A stored normalized mailbox made equality indexable without changing the access policy. Scope counts and change checks stay in SQL. The earlier eight-sample test under contention showed the same direction on all three workloads. Networked storage and production throughput remain untested.

The longer [keyword comparison](results/keyword.jsonl) used 100 requests per condition and preserved the returned order. Serial median latency went from 352 to 369 ms. Four-request median latency went from 680 to 633 ms. The 95th percentiles were worse in both cases, from 523 to 606 ms serially and from 936 to 1,119 ms at concurrency four. These measurements support the sender index. They do not establish an overall keyword speedup. Measure tail latency on the intended hardware before setting a service target.

The embedded speed check used 20,000 claims, 5,000 entities and 2,000 sources. With another evaluation active, seven-sample medians were 1,242 ms for common words, 1,201 ms for a name and 165 ms to open a page. This fixture differs from the PostgreSQL portfolio test.

[Isolated measurements](results/scale-final.jsonl) · [Earlier concurrent run](results/scale.jsonl) · [Embedded speed](results/speed.txt)

## Verification and rollout

The final SDK passed type checking, lint and build. All 322 tests in 28 files passed separately on embedded PostgreSQL and PostgreSQL 17 with pgvector, using one worker and the repository timeouts. I used the built module to check the new exports. Earlier runs exposed a test that modified an arbitrary page, a real connector deduplication bug and a driver deprecation for overlapping queries on a single connection. The revised tests target the page actually read and exercise both corrected headers and distinct keys. The organiser and labeller now sequence reads on each transaction. Two tests exceeded their timeouts under competing loads and passed when run separately from the benchmarks.

The long ranking sweep ran during implementation. It began before final email ingestion and organiser changes. It uses primarily pre-normalized fixture rows with organising disabled. It is not a frozen-build retest of every ingestion path. The end-to-end and file controls exercise ingestion separately. No external model API, production data, S3 service, real private mailbox or hosted judge was used. The SDK has no new required model service.

**Before deployment**, back up PostgreSQL and the file store and test an upgrade on a restore. Startup migrations add metadata, read warnings, indexes and a generated sender column. That column rewrites the sources table. Allow maintenance time and free disk space. Older binaries reject a newer schema. Restore the matching pre-upgrade database and originals if rollback is needed.

[Reproduction commands](README.md) · [API and deployment](../../docs/analysis.md)
