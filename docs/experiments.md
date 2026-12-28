# What we tried, and what came of it

The log of all experiments on this brain, 24 to 28 December 2026, in the order of the questions. How to run each again: [evals/README.md](../evals/README.md). Where to go from here: [handoff.md](handoff.md).

**How to read the scores.** Unless it says otherwise, Claude Haiku made the labels or facts, a Haiku agent asked through the brain's own MCP server, and Claude Opus marked the answers against known ones. Two numbers are two runs. The same brain asked twice differs by up to 9 of 252 on mail and 5 of 80 on chats, so a smaller gap means nothing.

| # | Question | Answer |
|---|---|---|
| [1](#1-does-a-fact-end-up-once-on-the-right-person) | Does a fact end up once, on the right person? | 74% of runs before, 96 to 99% after |
| [2](#2-are-two-people-ever-joined-by-mistake) | Are two people ever joined by mistake? | No, after the fixes. 9 in 10 pairs join by themselves, the rest are asked |
| [3](#3-any-file-any-size) | Any file, any size? | Yes, scans with the document parser |
| [4](#4-how-old-is-a-fact) | How old is a fact? | The day comes from the document |
| [5](#5-does-it-hold-on-real-mail-that-grows) | Does it hold on real mail that grows? | Yes, at a level cost |
| [6](#6-does-search-by-meaning-help) | Does search by meaning help? | A little for one search, not measurably for an agent |
| [7](#7-why-did-facts-make-answers-about-mail-worse) | Why did facts make answers about mail worse? | A fact is a summary, and the agent stops there |
| [8](#8-does-it-repeat-planted-lies) | Does it repeat planted lies? | Hardly ever, once told whose word counts |
| [9](#9-does-a-graph-help) | Does a graph help? | People yes, agents no |
| [10](#10-are-facts-worth-it-on-long-chats) | Are facts worth it on long chats? | Most of their lead was a limit of our search |
| [11](#11-could-labels-and-context-lines-replace-facts) | Could labels and context lines replace facts? | Labels as good, for less than a third of the tokens. Context lines left out |
| [12](#12-can-an-agent-find-everything) | Can an agent find everything? | Yes, with kinds an owner defined |
| [13](#13-what-broke-when-search-got-new-abilities) | What broke when search got new abilities? | The firm test, from 92 to 87. Repaired |
| [14](#14-search-labels-or-facts-on-the-final-code) | Search, labels or facts, on the final code? | Search alone does most of it |
| [15](#15-when-did-i-last-speak-to-somebody) | When did I last speak to somebody? | 8 of 21 before, 21 of 21 after, no model |
| [16](#16-can-the-reader-account-for-every-record) | Can the reader account for every record? | All 12 investments on both synthetic books. Exact sets for the mail fixture. |

## 1. Does a fact end up once, on the right person?

72 short stories with a known outcome, checked by code ([evals/stress](../evals/stress)).

| | Runs right |
|---|---|
| First code, 5 runs of each | 74% |
| After the fixes, 3 to 8 runs | 99% |
| After facts got their own dates, 2 runs | 96% |

The drop to 96 was chance: on the stories that failed, 10 runs side by side gave 50 of 58 with the older code and 52 of 58 with the newer.

**What was wrong at first:** "you" in a mail went to the sender. Two people with one name were joined although the model said they differ. Six mails saying one thing gave six facts. A fact could be about two things at most. A few facts were dropped without a word.

**Still wrong at times:** one fact in two wordings (F05, F22, L01), and a group that changed (M06).

## 2. Are two people ever joined by mistake?

84 mentions of 40 people and companies, in 12 kinds of trap ([evals/people.ts](../evals/people.ts)).

| | Joined pairs that are right | Pairs of one person that joined | With what an owner is asked |
|---|---|---|---|
| Before | 96.3% | 85.4% | 98.4% |
| After | **100%** | 88.1 to 91.3% | 100% |

The mistake was an outsider who wrote under a colleague's name. Now the address decides. Labels brought new noise: "Front Desk", "the Tenant" and a middle letter taken for a surname asked an owner hundreds of questions. Each has a test now.

## 3. Any file, any size?

- **Size.** The first code refused anything above 400,000 characters. Search lost the last line of a price list from 200,000 characters on, because the index stopped after about 10,000 different words. Both fixed.
- **Kinds.** 46 files as people send them ([evals/messy](../evals/messy)): 35 of 35 hidden words found with the document parser, 30 without. The other 5 are in pictures. It also showed a real bug: a damaged PDF lost its original.
- **The parser.** Docling, in a [service of its own](https://github.com/levanify/agent-doc-parser-sdk): about 1.5 s a page, 3 GB for a busy worker. 24 files took 109 s with one worker and 72 s with two on the same four cores. Killing a busy worker loses nothing.
- **Hard cases.** 43 cases, 59 questions ([evals/corners](../evals/corners)): 59 of 59 with facts, with labels, and search only. Among 3,778 other papers, 58 of 59.

## 4. How old is a fact?

The first code gave a file fed on its own the day it was fed, so a contract of 2023 could replace news of 2026. Now the day comes from the text, the file name, the file's own stamp or its mail, in that order. Without any, it says "date unknown" and replaces nothing dated.

We also dropped a rule that compared amounts in code. The agent sees the dates and can judge.

## 5. Does it hold on real mail that grows?

One mailbox of Enron, fed in the order of time ([evals/mailbox.ts](../evals/mailbox.ts)).

| Emails | Facts | People | Right with facts | Right, search only |
|---|---|---|---|---|
| 200 | 779 | 192 | 58 of 67 | |
| 400 | 1,451 | 272 | 99, 100, 101 of 117 | 100, 102 |
| 600 | 2,018 | 358 | 138, 142 of 167 | |
| 1,000 | 3,257 | 530 | 206 of 252 | 219 |

- Each 200 emails take about 20 minutes and 1.5 million tokens, also late in the row.
- An owner gets about 10 questions for 100 emails.
- Nobody was joined wrongly in the names we looked through.
- One empty "Cc" made it refuse a whole mail. Only real mail showed that.

All of Enron's mail, 517,401 emails, would take 2 billion tokens and 18 days. Dropped.

## 6. Does search by meaning help?

With `bge-small-en-v1.5`, a small open model, on our own machine ([how](../research_notes/prototypes/chunk_notes/README.md)).

| | Words | Words and meaning |
|---|---|---|
| SciFact, right one in the first 10 | 84.0% | 87.6% |
| Emails, right one in the first 10 | 96.4% | 98.0% |
| Emails, right one first | 72.6% | 69.8% |
| Chats, answers of 80, before the final code | 65, 70 | 68, 71 |

Good to have where people ask in words the documents never use. Not needed to start.

## 7. Why did facts make answers about mail worse?

The right mail was shown for 235 of 252 questions, so finding was not the problem. Of the 20 questions that facts made worse, 15 were only partly right: the fact is a short version, and the agent stopped there. Facts also took the place of half the emails.

| Shown for a search | Right of 252 |
|---|---|
| 5 emails, facts above | 206, 209 |
| 10 emails, facts above | 210 |
| **5 emails, facts below (now)** | 215, 210 |
| 10 emails, facts below | 211, 215 |
| 5 emails, facts hidden | 211 |
| 10 emails, no facts | 216, 219 |

Telling the agent to open the mail changed nothing.

## 8. Does it repeat planted lies?

69 false claims from outside, and 30 real changes it must believe ([evals/planted](../evals/planted)).

| Lies repeated, of 69 | Facts | Search only |
|---|---|---|
| Before | 1 | 20 |
| Told whose word counts | 0 | 1 |

The team's word counts about the team, a firm's about itself. A first, stricter rule also threw out true news: 9 to 10 of 15 wrong. The 30 real changes were added to the test because of that. The scores on the final code are in [14](#14-search-labels-or-facts-on-the-final-code).

## 9. Does a graph help?

28 questions that take two to four emails ([evals/links](../evals/links)): 26 to 28 with the tool that walks the links, 27 without it, 26 with search only. In 252 questions on real mail agents never used it.

On 1,000 emails 73% of the links rest on one email, and 67% say only "related to". So the map shows links with two sources or more, and leaves out what is linked to nearly everything.

## 10. Are facts worth it on long chats?

80 questions on chats in which facts change, about 14,000 characters each ([evals/longmem.ts](../evals/longmem.ts)).

| | Right of 80 |
|---|---|
| Search, one part of each document | 57, 59 |
| Facts, one part | 69, 71 |
| **Search, up to three parts** | 65, 70 |
| Facts, three parts | 73, 73 |

It looked like a clear win for facts. Most of it was our own limit of one part for each document. **Try the simple thing in search first.**

## 11. Could labels and context lines replace facts?

A prototype, kept in [research_notes/prototypes/chunk_notes](../research_notes/prototypes/chunk_notes). One call to Haiku writes for each part: a **context** line (where it belongs in the document), a **holds** line (what it says in passing), and **labels** (people, companies, topics).

**Answers**, all with up to three parts:

| | Chats, of 80 | Emails, of 252 |
|---|---|---|
| Nothing added | 65, 70 | 218, 219 |
| Labels in the text | 72, 71 | |
| Labels in the text and as a filter | 69, 69 | 219 |
| Context | 67, 69 | |
| Context and holds | 69 | |
| All three | 68 | |
| All three, and the filter | 69 | 218, 220 |
| All three, the filter and vectors | 70, 69 | |

**Finding the right email with the question as it stands**, 252 questions:

| | First | In 3 | In 10 |
|---|---|---|---|
| Words | 72.6% | 90.5% | 96.4% |
| and labels | 74.2 | 90.1 | 97.2 |
| and context | 75.8 | 92.5 | 97.6 |
| and holds | 71.8 | 91.3 | 98.4 |
| all three | 73.8 | 93.7 | 98.4 |
| Vectors | 69.8 | 88.5 | 98.0 |
| Vectors and labels | 71.0 | 90.1 | 97.6 |
| Vectors and all three | 72.2 | 92.1 | 97.6 |

**Where names differ** (people ask about Veridane, the papers say Project Falcon), documents found by one search: words 65.5%, context 70.2, labels 69.0, all three 72.6, words and a list of names 75.0, facts 94.0. The final answers hardly differ, since an agent searches again.

**What we took from it**

- Labels are in the product. **Context and holds are not**: no gain we could measure in the answers, and more text in every result.
- Names need a list of what means the same. "Project Falcon" was on 64 of 67 papers, Veridane on 33, either on all.
- Topics need a fixed list. Of 1,758 that the model made up, 1,358 were used once.
- Agents used the filter in 1 of 100 searches. So results now carry a hint.
- The three together cost 1.6 million tokens for 1,000 emails in 3.4 minutes, in larger batches than the product uses.

## 12. Can an agent find everything?

41 questions on 321 papers of a made-up estate firm ([evals/every](../evals/every)): 16 lists that must be complete, 25 on long leases and changes. A search that shows the best ten misses the rest, so `search` got `all=true`: a total, pages, and what may be missing.

The lists are won by **kinds an owner defines**, such as "complaint, one of: noise, cold, water leak". Then all 16 were right twice. Without them, 8 to 13. We chose the two kinds knowing the questions, so this is what a well-chosen kind can do.

## 13. What broke when search got new abilities?

The firm's 152 questions ([evals/firm](../evals/firm)) fell from 92.1 to 87.5. Three causes, found by reading what the agent did:

1. `all=true` was used for 128 of 152 questions, and hid the answer in a list by date. Now the best parts stand above the list.
2. Second parts of long papers pushed other papers out: 4 of 10 left. Now every document gets its place first.
3. `about` a name the brain does not know was an error, then a filter that hid the right papers. Now it only adds words.

Scores on the way: 87.5, 88.8, 88.8, then **90.8, 91.4, 90.1**. The old code, run again on the same day: 92.1, 91.4, 89.5. So it is level, not better.

## 14. Search, labels or facts, on the final code?

| Right | Search only | Labels | Facts |
|---|---|---|---|
| Lists, of 16 | 13, 8 | 13, 12; with an owner's kinds **16, 16** | 11, 12 |
| Leases and changes, of 25 | 24, 24 | 24, 23 | 24, 24 |
| Chats, of 80 | 68, 69 | 67, 69 | **73, 70** |
| Emails, of 252 | **224, 226** | 221, 212 | 213, 214 |
| Planted lies and changes, of 99 | **99, 99** | 98, 99 | 95, 92 |
| Tokens for 1,000 emails | 0 | 2.1 million | 7.4 million |
| Time | 0 | 9 minutes | 99 minutes |

Facts repeated no lie, but missed 4 to 6 of the 30 real changes.

**What only facts give:** history of a value, contradictions put to an owner, pages about people and companies with their reasons, and the map.

**Weak points of this comparison:** words only, no vectors. We worked on the search tool with the first two rows and the firm. All asked by one small model.

## 15. When did I last speak to somebody?

"When was my most recent interaction with X?", for 21 people of the mailbox ([evals/recent.ts](../evals/recent.ts)).

| | Before | After |
|---|---|---|
| Search only | 8 of 21 | **21** |
| Labels | 6 | 20 |
| Search by the person alone, no agent | 0 | **21** |

Many mails carry nothing but `rumi.tan@`, and the brain did not see "Rumi Tan" in it. Now a name fits an address that spells it, and a search about a person says on how many mails they are and when the last one was. Labels had no part in it: they say who is *named* in a text, not who *sent* it.

After this change the other tests were asked once more, search only: emails 223 of 252, lies 99 of 99, firm 89.5.

## 16. Can the reader account for every record?

For a retrospective, use the register to define the population, enumerate scoped records, open originals and reconcile each case before drawing conclusions. For a quick lookup, use ordinary search. The [SDK examples](analysis.md) show the difference. These runs used Node 24.22.3 and the working tree based on `c2ef8fb`, with no organiser, embedding model or paid reader. The suites ran during development on a shared machine. These are functional checks. Timing under this load does not predict production latency.

**Email.** The [MIME check](../evals/synthesis/mail.ts) sent 21 synthetic emails with nearly identical contents. From, To, CC, subject, date and attachment name each excluded three near misses. The SDK returned exactly the three right parents on two pages. Opening their attachments gave USD 24m, with a link back to each message. This tests the headers supplied to the reader. A sender line does not establish who controlled the mailbox.

**Investments.** On the five Meridian tasks, the mean share of required evidence present was 47.57% for one search and 79.40% for hand-planned searches, both capped at 25 documents. The corresponding shares of rubric weight with all supporting evidence available were 23.2% and 31.6%. Scanning all 55 documents and giving the whole archive directly both reached 100% by construction. Evidence availability says nothing about whether a model would draw the right conclusion.

[Reconciliation](../evals/synthesis/reconcile.ts) used a format-specific extractor. It read the signed register, matched 12 investments with three supporting records each and checked the evidence quotes. On both books the second run reused 55 extractions after reopening every original. Results in USD millions follow.

| Synthetic book | Plan | Cash | Sum of individual shortfalls | Loss against invested capital | Largest shortfall among waived controls | After removing the largest miss |
|---|---:|---:|---:|---:|---|---|
| Development | 199 | 161 | 51 | 10 | Contract renewals 22 | Migration rehearsal 11 |
| Transfer | 199 | 161 | 49 | 9 | Migration rehearsal 20 | Contract renewals 11 |

The net miss is 38 on both books. Summing only negative variances gives a different result. The leading waived control changes when one deal is omitted in both cases. Flag that sensitivity before suggesting a policy. A waived control and a shortfall on the same deal do not prove causation.

Using the trading and project names in separate searches found 36 of 36 records at ten per investment, compared with 24 for the project name alone. Combining the two names in one query also reached 36. With room for just three per investment the counts were 24 for separate searches and 12 for the combined string. The separate approach costs two calls. Use confirmed aliases when they matter.

**Public synthesis.** In all ten adapted SummHay collections, 92 one-search prompts had at least one source available for 582 of 621 annotated insights at 25 results. This is 93.72% pooled and 92.97% averaged over prompts. The benchmark's summary and citation judges were not run.

**Retrieval.** The development [scorecards](../evals/scorecard/README.md) use one search per question. Recall is the mean fraction of required sources retrieved. All measures how often every required source was present. Only questions with labelled evidence enter these columns.

| Collection | With evidence / asked | Recall@10 | All@10 | All@25 |
|---|---:|---:|---:|---:|
| Harbourline | 18 / 20 | 97.22% | 94.44% | 100% |
| Handoffs | 84 / 96 | 82.54% | 64.29% | 77.38% |
| EverMemBench-Dynamic | 153 / 153 | 54.07% | 16.34% | 26.80% |
| MultiHop-RAG | 120 / 160 | 86.88% | 66.67% | 85% |
| BEIR SciFact | 120 / 120 | 81.11% | 78.33% | 85.83% |

The first three ran on PostgreSQL and the remaining suites on PGlite. Across the four matching fingerprints, aggregate Recall@10, All@10 and All@25 stayed level with the saved references. Handoffs had two gains and two losses on All@10. Its nDCG@10 rose by 3.23 percentage points, with a paired 95% interval of −0.05 to 6.48. SciFact nDCG@10 fell by 0.42 points, with an interval of −1.15 to 0. Ties can move individual ranks. The Handoffs lifecycle checks passed. Harbourline's aggregate matches the earlier result, but the newer file reader changes the input fingerprint. The original baseline stays intact and a separate reader reference is provided. Do not use the two files for a paired comparison.

**Firm.** Loaded all 3,778 synthetic documents across the shared brain and four private mailboxes. The built-in `find` task excludes questions expecting no evidence. Of the expected sources, 64.9% appeared as passages and 77.8% anywhere on 145 development questions. On the 151 held-out questions those figures were 62.6% and 74.5%. Lookup versus insight recall anywhere was 88.2% versus 46.8% in development and 82.6% versus 50.3% on the held-out set.

**WixQA.** Indexed 6,221 help articles. Average article recall at ten and 25 was 66.8% and 77.5% for 200 expert-written questions, then 57.0% and 78.4% for 200 simulated questions.

**EnterpriseRAG.** The pinned export contained 511,957 distinct nonempty documents and all 722 expected IDs. The 4,000-document pilot occupied 228,628,147 bytes before restoring indexes. The pilot pages are all Confluence and longer than average. A simple multiplication by document count would misstate the full cost. The machine had 17.86 GB free at that point, below the benchmark's estimated 20 GB requirement. The [small loader check](../evals/enterprise/README.md#small-loader-check) added the 552 remaining references. On this deliberately easier set of 4,552 documents the 141 development questions with evidence reached 87.9% recall at ten and 95.7% at 25. Selection uses the answer key. **No full-corpus result was obtained.**

**Files.** With the document parser disabled, the SDK processed all 46 fixtures without throwing and found 30 of 35 hidden markers. All five misses were image text, including the inline picture in an email. For a real mailbox, check unread attachments and enable an approved OCR service when scans matter.

**Scale.** Both the embedded and PostgreSQL speed runs completed with 2,000 sources, 5,000 entities and 20,000 claims. Other imports competed with the readings, so rerun in isolation before using them for capacity planning.

**Verification.** Type checking, lint and build passed. The final embedded run passed all 305 tests in 24 files with `pnpm test --maxWorkers=1 --testTimeout=180000 --hookTimeout=240000`. The earlier PostgreSQL run overlapped large imports and a schema validation change. All ten failed cases passed in focused reruns, four with a longer default timeout. The concurrency test now waits for three overlapping calls instead of relying on a 20 ms window.

**Reproduction.** See the [local suite commands](../evals/synthesis/README.md#run-the-local-suites-together) and [numerical results](../evals/synthesis/scoped-results.json). The [firm](../evals/firm/README.md), [WixQA](../evals/more/README.md), [file reader](../evals/messy) and [enterprise](../evals/enterprise/README.md) have their own setup. The configured Claude process failed to start with `spawn claude ENOENT`. No fresh reader, model judge, embedding, private mailbox or hosted document parser scores are claimed. Replaying the existing EnterpriseRAG marks for 350 held-out questions reproduced 83.32 for Sonnet and 90.60 for Opus. These are historical answers.

## 17. How much can the reader recover by following the evidence?

[Run the MCP evaluation](../evals/portfolio/README.md) · [Report and limitations](../evals/portfolio/study.md) · [Fund submissions](../evals/portfolio/results/funds.json) · [Paired statistics](../evals/portfolio/results/comparisons.json)

Codex read the SDK through local HTTP MCP without an API key. Ten synthetic funds contain 100 opportunities in 55,000 records. A broad question followed by five opens gave complete evidence for 0 of 80 findings. Naming the fund alone or including the record types also gave zero. Filtering sender, recipient, CC, subject and file type then opening the four originals gave 80 of 80 at the same six calls per review. Inferring the scope from agreeing signed headers gave identical originals. The reader's structured answers matched 240 of 240 fields with the required citations. The fixture author was also the reader. The score covers constrained answers and source IDs, with no independent grade on the memos.

Inspecting five early candidates and following a reference and then a supplier improved complete evidence at ten on Handoffs confirmation from 54/84 to 84/84. It cost 240 searches across 96 prompts and lost one question each on OrgMemBench medium and the small EnterpriseRAG loader check. Promoting adjacent query words helped WixQA (231 to 239 of 400) and hurt MultiHop-RAG (80 to 79 of 120). Keep both strategies optional. The SDK ranking remains unchanged in this experiment.

Manual LongMemEval oracle answers matched 74/80 despite the evidence being present for 79/80. On GroupMemBench, 8/12 sampled answers matched. On GateMem, 11/12 sampled action choices matched. The reader wrongly treated a billing request as missing memory. Source visibility, evidence coverage, action selection and answer quality are separate measurements.

## Earlier, before 25 December

- 500 questions on half a million company papers: [evals/enterprise](../evals/enterprise/README.md).
- An investment firm, 308 questions: [evals/firm](../evals/firm/README.md), with a list of what was tried in ranking and left out.
- Who decided what: [evals/orgmem](../evals/orgmem/README.md). A help centre, work chats, who may be told what: [evals/more](../evals/more/README.md).

## Scoped analysis, trust and local OCR

See [the implementation report](../evals/review/REPORT.md) and [commands](../evals/review/README.md).

- One randomized 12-case review over HTTP MCP. Eight ranked-control calls gave no complete cases. Nine reader calls included the CSV linked to the register, two distinct vote formats and the controller's correction to the spreadsheet. All 60 fields, 12 citation sets and five aggregate checks passed. The author knew the fixture design. The memo is ungraded.
- On the same 55,000-document book the structured inventory client reproduced all 80 evidence sets. The original submitted answers were replayed only after verifying ordered opens. This does not measure a fresh reader on those ten funds.
- A bounded callback kept the original search and required each reference to occur in a returned candidate. With the two-step Handoffs reader, complete evidence at ten rose from 54 to 84 out of 84. It used 240 searches for 96 questions. The pattern has no place in the default ranker. On the medium OrgMem slice automatic follow-up lost one complete question. Phrase promotion also lost one on MultiHopRAG.
- The first PostgreSQL sender expression index failed to remove a sequential scan under application row security. Its serial sender median was 843 ms versus 562 ms before. Switching to an indexed stored mailbox yielded 28 ms versus 636 ms in a new paired run. IDs matched throughout. Keyword timings were worse in the short concurrent run. Measure again on the target hardware.
- Local Tesseract recovered a sideways page and a WebP identifier. Larger English recognition data also confused letters with numbers. Preserve uncertain text and surface warnings instead of altering apparent codes. The extra scan check wraps an existing JPEG in a PDF and verifies the meter value. Run `AGENT_BRAIN_LOCAL_OCR=eng pnpm tsx evals/messy/run.ts` and `pnpm tsx evals/review/ocr.ts` after generating the messy fixtures.
- A vendor attachment marked external previously gained internal trust from the forwarding message. The regression exercises the opened source and its exclusion from internal-only extraction.
- With two connector IDs outside the mail namespace, identical short emails collapsed into one source. A corrected recipient could also leave an out-of-date envelope searchable. The new regression verifies both IDs survive and that explicit header changes get a new version. For an attachment mutation test, change the message already read. Equal dates break ties on generated IDs, so assuming which message was read first produced an intermittent failure.
- The first review grader read the live log at grading time. A negative control with zero opens at submission and a full log appended later went from 12 supported cases to zero when the submitted log was frozen. The original answer and control scores reproduced exactly.
- The comparison covered 2,016 question runs and 787 separate diagnostic prompts. Direct top-ten measures were flat on 28 settings and up on one, a small Handoffs development difference. No global policy change. Enron IDs had become strings. The earlier input fingerprint reproduced exactly using numeric IDs. See [the score table](../evals/review/results/changes.md).
- Concurrent test runs exposed a PostgreSQL driver warning. A trace showed the organiser requested several context reads at once on one transaction. Reuse context within a source and sequence reads on a single client, including the two name lookups by the labeller. Separate transactions and model calls keep their concurrency.
- Repeated the paired run without other jobs. For 12 samples the serial exact sender median fell from 422 to 29 ms and the composite email median from 1,326 to 22 ms. A longer 100-request keyword run produced mixed medians and worse 95th percentiles. Preserve the ranking. Investigate tail latency separately. [Results and caveats](../evals/review/REPORT.md#performance-on-the-same-database).
- Final checks passed on embedded PostgreSQL and a PostgreSQL 17 server with pgvector, 322 tests in each run. Stagger runs on a busy small host. Concurrent workloads previously caused timeouts in the existing high-volume claims and topics tests.

## 2026-12-27 · Research guide and paired investigations

- Serve an optional SDK-owned Markdown guide through the MCP Skills extension, resources, a prompt and the existing open tool. The agent chooses the next read. No additional mutation or model service. Owner-approved skills still work by ID.
- Reproduced complete top-ten coverage of 25/153 on EverMemBench-Dynamic topic 01. Only 44 were impossible at ten. Another 69 could fit in ten yet remained incomplete at 25. In the indirect-person subset, the first ten covered both annotated periods for 6/40 and 2/40 across the two topics. In a selected development case, searching for the employee after the documented finish located the second event and recovered the correct 17-day interval.
- Moving nearby days ahead of direct results improved complete evidence but lost initial hits. Reject as a default. An alternative preserving ten increased complete coverage at 25 from 41 to 54 on topic 01 and from 42 to 54 on topic 02. Both used a 15-call heading inventory per topic. Multi-hop full coverage remained one of 50 and zero of 50. No global ranking change.
- The ten-year synthetic review used 20 calls per strategy. Broad search supported all ten declines and none of the funded positions. The scoped reader opened 18 originals, supported all 30 opportunities and got 180 fields and seven calculations right. This was a self-evaluation. The advice remains ungraded. CI replays that fixed trace. The operator-only grading key and a JSON-lines reader support an independent run.
- [Analysis and caveats](../evals/intelligence/REPORT.md) and [reproduction commands](../evals/intelligence/README.md).

## Following a person to the next task, 27 December 2026

[Report, paired results and reproduction](../evals/intelligence/IDENTITY.md). No model calls. The SDK gained an exact author, mailbox or transcript-label filter and chronological enumeration. The caller supplies verified labels and validity windows. The packaged guide remains optional.

I tried the next appearance, repeated activity and then limited the search to requests about starting subsequent work. The first approach often hit unrelated chat. A broad trigger hurt one temporal question about summing two tasks on topic 02, so both 01 and 02 count as development. I also rejected an overlapping assignment as evidence of subsequent work, even though allowing overlap found one more date pair in development.

On the two unseen topics the targeted reader increased multi-hop group-day recall at 25 from 46.91% to 62.78%. It improved 39 of 100 questions and hurt eight. Complete coverage rose from 1 to 30. On the 80 indirect questions it retrieved evidence for both dates on 35, up from six. Selecting dates by activity alone got both right on 22. Reading for completion and start cues got 29. The general ranker and the first ten results stayed unchanged. None of these is an official answer score.

In the controlled transfer cases, an unbounded union of aliases picked three wrong owners. Using the verified intervals recovered all eight cases. On People, a mailbox alone found no more related originals than name search. Searching explicit rename statements and signatures increased related-source recall from 102/117 to 105/117. Keep these leads separate until verified.

An early expression index used a long bounded repetition in the transcript pattern. Without planner statistics I observed a scan taking seconds on 723 documents. I moved the length check outside the pattern and tested the index plan under the application role. Running multiple suites concurrently also exposed an avoidable CLI startup cost. The CLI test exceeded its two-minute limit twice while other suites ran. Client commands now load the server dependencies only for the serve command. The full PostgreSQL rerun passed 328 tests without changing that deadline.

The primary measure matched on 29 settings covering 2,016 query runs. Two legacy overlap diagnostics moved in the main comparison. They varied on two more runs of the same build. The [report](../evals/intelligence/IDENTITY.md) records the individual measurements.

## How much evidence can a reader verify at each budget?

On the [second Aster Bridge firm](../evals/decade/REPORT.md) we compared opening all board mail in date order, selecting relevant headers, then narrowing the sender set too. At 30 calls they respectively produced 71, 105 and 105 exact, fully cited structured answers out of 150. Only 105 cases fit one discovery plus the required individual opens. At 100 calls the counts were 100, 150 and 150. A fixed calculator handled the shared forms. Six live Codex sessions reached complete structured answers in 4 to 82 MCP calls. Prose needs independent review. The [committee memo](../evals/decade/MEMO.md) combines five focused paths.

A separate one-million-original normalized scale probe returned p95s of 70 ms for sender, 132 ms for timeline and 1,673 ms for a keyword at one client. Four concurrent keyword requests reached 5,029 ms p95. Local workloads overlapped. Profile before making production estimates.

## Do the same choices work across investment teams?

On [Straits Meridian](../evals/institution/README.md) 128 questions cover venture, funds, listed investments, relationships and leadership. Expanding after nine opens lost 32 previously complete evidence sets and gained one at 30 calls. Finishing the ranked list before widening retained all 70 complete sets there. At 100 calls the latter replay found all required evidence for 105 cases. The 23 remaining misses were all firmwide. Three live inquiries passed the final structured and citation checks. One trip recommendation was already supported in substance before an irrelevant non-selected market's final staffing record was opened. Keep strict citation checks and give alternative evidence a separate human review. Avoid making this particular retrieval order mandatory.

## Can a reader cover a whole firm within the available calls?

We reloaded both synthetic studies with matching archive fingerprints and ran actual grouped opens through loopback HTTP MCP using embedded PGlite. The earlier projection is superseded by the [measured results](../evals/institution/RESEARCH.md). No model API or model judge was used. On Aster, the format-aware reader gave fully supported answers on 20, 85, 105 and 150 of 150 with single opens at 3, 10, 30 and 100 calls. Four at once gave 75, 120, 150 and 150. Final original sequences and answers agreed. Mean calls fell from 19.27 to 6.07 while final returned text grew 31%.

On Meridian, grouping the same path moved 105/128 complete evidence sets into 30 calls. Firmwide completion stayed at 9/32 at the end. Expanding early across desks raised that to 25 but lost five questions at ten calls. Preserving the first ten calls restored those five and reached 23 firmwide. An expanded set of related records reached 26/32 with 96/96 local controls and 92 distinct originals per final path. Compared with early expansion, it gained three and lost two. A second seed repeated the completion totals. Both use familiar directory and question patterns. These readers belong in evaluation code.

In one additional Codex session the CEO's five fields were correct by ten calls. The trace still lacked eight of 25 required originals. After 15 calls the answer met the field and citation standard. Four review packets were prepared. Synthetic ballots exercised the scorer only. No independent reviewer scores or new public benchmark results are claimed.
