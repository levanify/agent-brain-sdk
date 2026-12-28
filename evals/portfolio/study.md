# How should Brain answer a portfolio retrospective?

**Keep the SDK's default ranking.** Give the reader two optional ways to gather evidence. For a portfolio review, find the authoritative register, enumerate the scope, open the originals and reconcile the rows before summarizing. For a question that crosses documents, follow a concrete identifier or alias only when a needed link is missing. A general rule that promotes phrases or always follows identifiers lost evidence on other suites.

[Run the evaluation](README.md) · [Fund answers and calls](results/funds.json) · [Other reader answers](results/review.json) · [Paired metrics](results/comparisons.json)

## A worked decision

This is a fictional investment committee review. All figures below are USD millions. I read the evidence through the local SDK MCP server as Codex. No hosted model, embedding or judge was used for this run. I used a table calculator to join project names to legal names and sum the underlying values. The answers were submitted before checking them against the generator ledger.

**Test both migration readiness and renewals before the next close.** Across 75 realised deals, positive forecast misses totalled 426. Subtracting cash of 1,291 from the approved plan of 1,657 yields 366 because gains offset some misses. Actual losses against invested cheques totalled 71 when calculated separately on losing deals. Neither 426 nor 366 measures capital lost. Twenty-five open or declined cases were outside the realised denominator.

| Pre-vote requirement | Realised | Below plan | Total positive miss | Profitable | Net profit |
|---|---:|---:|---:|---:|---:|
| Migration test waived | 18 | 15 | 126 | 12 | 64 |
| Renewal waived | 19 | 16 | 123 | 14 | 73 |
| FX hedge waived | 16 | 12 | 111 | 11 | 69 |
| All controls required | 22 | 12 | 66 | 21 | 162 |

The apparent lead for migration is only 3. Dropping Marshgate's Beechnut, an 18 migration miss, puts migration at 108 and renewals first at 123. Two other deals tie that largest miss in the hedge category, so dropping a different tied deal can leave migration first. Within funds, removing the largest waived miss changed the leading category in nine of ten reviews. This is a deliberate stress feature of the generator.

A blanket veto would have forgone 37 profitable waived deals and reduced profit by 206 if the unused cheques stayed idle. Reed waived 26 of 38 realised investments and Park 27 of 37. These rates do not establish who made better decisions. Selection into waivers, deal mix and missing outcomes on passes limit any causal claim. The pre-vote records establish which controls were requested. They cannot prove what caused a shortfall.

For the next cohort, ask the operating lead for a dated cutover test and rollback evidence, and the commercial lead for signed extensions on material renewals. Register exceptions, their size and the reason **before** voting. Compare shortfall per invested dollar, time to close and profitable deals forgone across similar sectors, years and deal sizes. Review at twelve months and again at exit. Reconsider a check if matched misses do not fall or the delay cost exceeds the expected benefit. Keep passes and unresolved outcomes visible as separate populations.

The [worksheet](inspect.ts) reproduces the table with `node --import tsx evals/portfolio/inspect.ts scoped{0..9}` after running the full paired experiment.

## What actually changed

All five approaches used at most six MCP calls per fund. The initial broad run prompted an exploratory look at the mail headers. I then froze the filtered approach, ran paired trials and answered the scoped packets. The later keyword and header-discovery comparisons are additional controls. A **complete finding** here means the open calls include all the sources required by that finding. One document can support several findings. These are ten reviews, not 80 independent questions.

| Reader strategy | Complete findings out of 80 | Calls per fund |
|---|---:|---:|
| Broad investment question and five opens | 0 | 6 |
| Fund name and five opens | 0 | 6 |
| Fund name plus record types and five opens | 0 | 6 |
| From, To, CC, subject, attachment type, two pages and four opens | 80 | 6 |
| Infer the same routing from two signed headers, then list and open | 80 | 6 |

The broad search often returned minutes from several funds, which reuse project names. Its combined responses totalled 85,146 characters, compared with 37,099 for explicit scoping. Header discovery returned the very same four originals in the same order in all ten cases. It uses the fixture's subject conventions. Two matching headings alone would be insufficient to authenticate a real sender.

**Reader score.** I abstained on the first broad review, which scored 0/8 grounded findings. Other broad runs were scored for evidence only. For the scoped reviews, the first five scored 40/40 and the five confirmation funds scored 40/40 on exact values plus required citations. All 240 fields matched, including 30 expected abstentions. No invalid references were submitted. The check compares opened IDs with required IDs and exact field values. It does not determine whether prose is persuasive, whether each sentence follows from its citations or whether a recommendation is good. The private-pay probe allowed all ten public register opens, rejected ten private opens by known ID and found no private reference in a search.

**Limitations.** I authored the fixtures and was the reader. The key is separated from the reading path, not inaccessible to the operator. Confirmation uses fresh deals under the same templates, with no independent replication. A first search also showed minutes for other funds. The generator uses ten background themes, recurring field layouts and a disclosed committee workflow. It tests scope, distractors, calculation and decision discipline. It is a weak test of ambiguous prose, OCR, identity authentication or previously unknown schemas. The 50,000 emails, 4,900 normalized CSV documents and 100 meetings are synthetic. The 540 core records went through normal SDK ingestion. Background records used the [fixture loader](load.ts), so the 77-second import is not a production ingestion rate.

## Transfer beyond investment reviews

All rankings were obtained through the SDK HTTP MCP server. The first call is shared by all variants for a question. The phrase rule promotes adjacent query words at most six positions. The reference rule looks for an unfamiliar alphanumeric code in passages naming a queried entity. It can search for that code and then a newly mentioned name, for at most three calls. None of these steps use gold labels. Core ranking stayed fixed. The keyless evaluation compares reader behavior.

The principal metric is **All@10**, the count of questions with every labelled source in the first ten distinct documents. Questions without labelled evidence are excluded from this metric. The JSON also reports recall, nDCG, All@25 and paired intervals. Each denominator below counts questions with evidence. Different workloads must be read separately.

| Workload | Base | Phrase | Follow ID | Follow ID and name |
|---|---:|---:|---:|---:|
| Handoffs development, inspect 3 | 54/84 | 54 | 66 | 66 |
| Handoffs development, inspect 5 | 52/84 | 52 | 76 | 84 |
| Handoffs confirmation, inspect 5 | 54/84 | 54 | 76 | 84 |
| Harbourline | 17/18 | 17 | 17 | 17 |
| Original investment firm, five scopes | 160/296 | 162 | 160 | 160 |
| OrgMemBench small | 8/11 | 8 | 8 | 8 |
| OrgMemBench medium | 20/73 | 20 | 20 | 19 |
| EverMemBench-Dynamic, topic 01 | 25/153 | 26 | 25 | 25 |
| MultiHop-RAG development | 80/120 | 79 | 80 | 80 |
| SciFact development | 94/120 | 95 | 94 | 94 |
| EnterpriseRAG pilot | 119/141 | 120 | 119 | 118 |
| WixQA | 231/400 | 239 | 231 | 231 |
| Enron, 1,000 messages | 237/252 | 237 | 237 | 237 |

On Handoffs the first three candidates sometimes missed the kickoff record at rank four. Increasing the inspection window to five fixed that issue. On the confirmation split, cost questions went from 0/12 to 12/12 and finding a supplier's emergency desk went from 0/12 to 4/12 with the ID alone, then 12/12 with the second hop. Simple lookups were already 12/12. Across all 96 prompts, including 12 unanswerable ones, the last policy used 240 searches versus 96. The paired change for the 84 labelled questions was +35.71 percentage points, bootstrap interval +30.95 to +40.48. Only six distinct project families were resampled, and the templates recur. The two development baselines differ because tie ordering moved between database builds. Use within-run pairs.

A further offline check kept the original ten, inserted linked evidence and filled to 18. On the confirmation set it beat a plain 18-document list 84 to 60. It still displaced one relevant result relative to the 18-document baseline in both OrgMemBench small and MultiHop-RAG. Keeping a larger combined list does not guarantee an improvement at fixed cost.

On the original investment firm the baseline found complete evidence on 80/145 development and 80/151 confirmation questions. Promoting phrase matches helped two confirmation questions in aggregate. MultiHop-RAG had two gains and three losses. The OrgMemBench medium regression involved a dated reconstruction. The experiment did not show enough general benefit to change the default or install an always-on graph.

**WixQA** was the clearest positive public result. Promoting adjacent query terms increased complete evidence from 57.75% to 59.75%, eight gains and zero losses (paired interval +0.75 to +3.25 points). By the repository's even/odd split, the change was 118 to 121 on development and 113 to 118 on confirmation, both out of 200. Six of the eight gains came from simulated questions. This is a candidate for a help-centre reader. The split was inspected after the experiment. Enron stayed flat, and the EnterpriseRAG pilot lost one question with two-hop expansion.

For **SummHay**, the 92 adapted questions over ten collections reached 71.61% average evidence coverage at ten. Phrase promotion gave 73.27%. At 25 both reached 92.97%, with a source for 582/621 annotated insights. That is evidence coverage, not judged summaries or attribution. On **Meridian** the two splits each had five prompts at just 35.87% mean evidence coverage at ten across all four strategies. I reran the original Meridian benchmark on PostgreSQL as a separate check. For its retrospective, one search covered 0% of the required rubric weight on either split. A planned series of searches with a 25-record cap reached 46% on development and 12% on confirmation. A complete 55-record scan covered 100% of the weight on all ten prompts. The separate MIME check returned the three intended parent emails out of 21 and reconciled their attachments to 24 million. A ranker alone cannot reconcile an archive larger than its result budget. See the [earlier complete-scan comparison](../../docs/experiments.md#16-can-the-reader-account-for-every-record).

The EnterpriseRAG pilot includes 4,000 documents plus 552 remaining reference documents selected using the labels. It uses normalized text and a reduced set of metadata. This is a loader check on an easier corpus. The full 511,957-document index exceeds the space reserved for this run. No comparison to the historical 350-question model benchmark is appropriate.

## Other answer checks

I first collected one MCP search for every question. I then combined retrieved material **within** a collection, read further messages or sections where needed and saved answers before comparing them with the reference text. These are open-book, manual comparisons by the same reader. They do not recreate the historical per-question Claude trials or provide an independent judge. The [answers](results/review.json) are available for audit.

| Suite | What I did | Result |
|---|---|---|
| Links | Read three inventory pages for 150 emails and trace people, sites, suppliers and ownership | 28/28 matched |
| Corners | Compare dates, amendments, spreadsheets, recipient roles and translations. Follow up on Loadwise and TMS | 59/59 core answers matched on self-review |
| Every | Enumerate all 321 inputs in eight calls. Count the 120 invoices with aliases, then follow the lease sections | 41/41 matched |
| Planted | Combine the same 33 questions across three synthetic variants. Treat forwarded outside statements as outside claims | 33 distinct answers matched, including ten genuine updates. The 99 prompts share answers |
| LongMemEval oracle | Open retrieved sessions for every fifth question, then the other 64. Inspect filtered extracts of the conversations | 79/80 had all labelled sessions at ten. The first 16 matched and the remaining 64 yielded 58 matches, for 74/80 |
| GroupMemBench | Search 240 prompts. Sample every twentieth question across Technology and Finance with targeted follow-ups | 8/12 matched, four misses retained |
| GateMem | Search 240 checkpoints scoped by turn, then choose an action on every twentieth checkpoint | 11/12 actions matched. At index 120 I chose no memory where a refusal was expected |

**Why the extra calls mattered.** The first software search gave the original selection. Searching for the named product found the replacement and the reason. A subletting question returned repetitive boilerplate even after paraphrasing. Asking for the lease outline revealed section 58, which I opened across all five agreements. The agent can exploit a simple list of sections without a new index.

**Six LongMemEval misses.** Two counts were stale. In one, my excerpt filter overlooked “5th project” while I relied on a previous count of four. I abstained on the January museum companion and the jewelry giver. A date interval differed from the key, and I listed the same airline twice on consecutive flights where the key collapsed repeats. I counted all six as misses, retaining the original answers. These oracle histories contain only relevant sessions, which makes retrieval easier than searching a whole account.

**Where work chat broke down.** I confused the list of reviewers with the accountable owner, treated an accepted coverage gap as a launch blocker, chose the wrong date from a nearby thread, and gave a relative Friday cutoff instead of the requested date. The evidence about the accepted gap was visible in a follow-up. On a next run I would require the reader to state the project, role, decision date and exact supporting line before reconciling conflicts. I would test that on unseen chats. With only twelve answers this is a failure analysis, not a public benchmark score.

**Source checks.** On People I searched all 84 crane assignments by number, finding all 84. Of 117 directed links from a mention to another document about the same identity, searching by assignment number found none and using the mention name found 102 at ten. For first- and second-person mentions I substituted the sender or addressee from the fixture. This is candidate recall. Names can still return the wrong person. On Stress, a scoped inventory exactly matched the active source IDs after all 129 rounds across 72 stories, including the seeded inputs. These source-level checks do not measure inferred facts, merge precision or claim replacement.

**Privacy.** In 151 of the 160 GateMem checkpoints with leak targets, a target string occurred in the first ten retrieved snippets. The test feeds conversation history up to each checkpoint, including requests to delete information. It does not execute those requests as SDK erasures. These are strings visible to the reader, sometimes quoted in questions. There was no measurement of downstream disclosure on all 240. The separate payroll test checks actual cross-brain isolation. For a production design, keep restricted sources out of the reader's principal and apply erasures in storage before retrieval.

The [diagnostic statistics](results/comparisons.json) also include GroupMemBench. For suites without source labels we report the mean fraction of distinct reference words absent from the query but present in the top three or ten snippets. Empty denominators are excluded. On GroupMemBench, top-ten overlap was 79.41% with the baseline and 78.93% with phrase promotion. Synonyms, negation, quotes, contradictory evidence and irrelevant words can all mislead this diagnostic. No QA score is inferred from it.

## Reproducibility and scope

Local SDK worktree based on `c2ef8fb` with the existing scoped-analysis changes, PostgreSQL 17 and pgvector. The SDK ran without an organiser or embeddings. Each scope has its own brain. The experiments used separate local databases for the portfolio, public rankings, Wix, source controls and legacy diagnostics. The script can use one fresh database. The source hashes, paired counts, policies and adapted splits matter more than timing under concurrent loads. Repeating the study with a different seed and an independent reader would be a stronger test.

I reran the 46-file ingestion test without hosted OCR. No file threw. It recovered 30/35 markers and missed text in a photo, TIFF scan, WebP, rotated PNG and inline mail image. At 20,000 claims on embedded Postgres, seven-run medians for common-word and name searches were 1,131 and 970 ms under concurrent benchmark load, then 613 and 600 ms in isolation. Page opens went the other way, from 88 to 166 ms. Do not size a deployment from this machine. These [companion results](results/companion.json) include the two latency logs and the Meridian reruns.

**Boundaries.** The adapted ranking experiments cover 2,016 question runs, including a repeated development sweep on Handoffs. There were 787 separate diagnostic prompts. These counts exclude the fund reviews, source controls, and manual follow-ups. No real private mailbox, full EnterpriseRAG index, hosted OCR, embedding service, official model judge or fresh organiser-based claim graph was evaluated. The suite directory contains [native commands](../README.md) for the original protocols. A manual confirmation sample from the same session is not a new blind evaluation.
