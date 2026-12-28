# Brain research and evaluation v2

The [follow-up study](IDENTITY.md) tests identity changes and later events on four topics.

**Ship the guide. Keep the default ranking.** Let the agent decide when to follow a person, compare dates or audit a full portfolio. Reserve the caller's best direct results when widening the investigation. The strongest remaining failure is finding a second event when the question describes the first event and leaves the person unnamed.

[Portable skill](../../plugin/skills/brain-research/SKILL.md) · [Run the evaluation](README.md) · [Earlier portfolio study](../review/REPORT.md)

## How the guide reaches agents

One packaged Markdown file serves four client paths. An agent can discover it as an MCP skill, read the resource `skill://brain-research/SKILL.md`, request the `brain-research` prompt or call `open` with that URI. The last path works with clients that only expose tool calls. The instructions and tool descriptions advertise it. The guide can also be installed with the plugin.

The server provides the guide on demand. It never selects a strategy, calls a model, mutates a brain or loops on the agent's behalf. Team-created skills still require approval. Read permissions and citation checks remain outside the language model. A host decides what to show its agent. The SDK client exercised the resource, prompt and tool interfaces. No claim is made about automatic loading by every commercial client.

## Why EverMemBench scored 25 of 153

The earlier number is **complete reference coverage among ten documents**. The adapted [EverMemBench-Dynamic](https://huggingface.co/datasets/EverMind-AI/EverMemBench-Dynamic) task treats each day's messages in one group as a document. A question can reference days surrounding an event. Every referenced group-day must be present for a full score. The official answer metric requires separate evaluation.

| Direct search diagnostic | Topic 01, development | Topic 02, confirmation |
|---|---:|---:|
| Questions | 153 | 154 |
| Documents | 723 | 715 |
| At least one reference in ten | 149 | 148 |
| Mean fraction of references found in ten | 54.07% | 50.32% |
| All references found in ten | 25 | 23 |
| Too many required days to fit in ten | 44 | 36 |
| Could fit in ten, complete only after expanding to 25 | 15 | 19 |
| Could fit in ten, still incomplete at 25 | 69 | 76 |

On topic 01 the four mutually exclusive outcomes are 25 complete, 44 impossible at this cutoff, 15 recovered at 25 and 69 still incomplete. Among the 109 questions that could fit, only 25 were complete in ten. The cutoff explains part of the low score. Real evidence gaps remain.

**Multi-hop questions are the largest problem.** Of 50 on topic 01, 48 returned some relevant evidence, zero were complete in ten, and only one was complete at 25. Twenty-six needed more than ten days. Forty used indirect language such as “the colleague responsible for.” For 29 of these 40, the first ten hits touched the first reference period and missed the last. Only six reached both. On topic 02, 35 of 40 hit only the first period and two hit both.

The period analysis is a post-hoc diagnostic. It groups reference days by conversation, starts a new period after a gap of more than seven calendar days and tests overlap with the earliest and latest periods. Indirect phrasing uses an English word pattern. The ranking code has no access to these classifications or reference windows. An overlap alone cannot establish that an event was read or understood.

## Following the person

For the development example `F_MH_Top01_013`, direct search found three of eight annotated group-days at both ten and 25. It missed the later start date. Using the live local MCP endpoint, I searched for the earlier task, identified the employee in the completion message, searched for that person in the following weeks and checked the same project. I opened both originals. The earlier work finished on October 24 and the next documented assignment started on November 10. I recorded **17 days** before checking the reference answer, which agreed.

This was one selected diagnostic example. I had seen the question and its leading matches. It illustrates a useful tactic for the guide and provides no estimate of answer accuracy. The next controlled experiment should compare two independent event searches against a person-and-date follow-up at the same call and token budgets.

## A paired experiment

The study used the same local MCP service, structured search IDs, an inventory of visible day and group headings, and the same final document cutoffs. The candidate assembled the inventory in 15 additional 50-item pages per topic and reused it across questions. Per-question search still used one call. The inventory has a real cost, especially for one-off jobs. The result measures available evidence, with no assumption that an agent opened or interpreted every candidate.

| Policy and measure | Topic 01 | Topic 02 |
|---|---:|---:|
| Direct, any reference at 10 | 149/153 | 148/154 |
| Move nearby dates up, any reference at 10 | 143/153 | 139/154 |
| Direct, complete at 10 | 25/153 | 23/154 |
| Move nearby dates up, complete at 10 | 42/153 | 37/154 |
| Direct, complete at 25 | 41/153 | 42/154 |
| Preserve ten and expand, complete at 25 | 54/153 | 54/154 |
| Direct, mean recall at 25 | 68.15% | 65.21% |
| Preserve ten and expand, mean recall at 25 | 71.28% | 69.30% |

The first candidate kept four direct hits and interleaved up to three earlier and later active dates from each of the first two hits in the same group. It improved completeness, but reduced the likelihood of finding any evidence. The gate rejected this tradeoff on both topics. The second used the same candidates after reserving all ten direct slots. Both versions had the same set at 25 for these fixtures. The second leaves the first ten untouched.

The estimated recall gain at 25 was 3.13 percentage points on topic 01, with a paired 95% interval of 0.88 to 5.46. Topic 02 gained 4.09 points, with an interval of 1.61 to 6.52. The 2,000 resamples treat questions as units. Shared conversations limit independence. The second topic confirmed the directional gain for this small study. The two topics do not establish generalization to other archives.

The gains mainly came from single-event and temporal questions. Complete multi-hop coverage at 25 remained one of 50 and zero of 50. Individual losses remain. On topic 02, 13 questions gained full coverage at 25 and one lost it. Keep this an optional reader tactic. Neither experimental policy is in the product ranker.

[Topic 01 statistics](results/topic1.json) · [Topic 02 statistics](results/topic2.json)

## Ten years of investment decisions

I evaluated a fresh synthetic fund as Codex over HTTP MCP, with no hosted model key. The generator created 79 records spanning ten vote years, including a mailed register, competing proposals, ten votes, late warnings, statements in thousands, a signed amendment and an outside attempt to redirect the reader. The review covered 30 opportunities. There were 17 settled positions, two holdings, one disputed receipt and ten declines.

| Check | Result |
|---|---:|
| Broad search and 19 ranked opens | 10/30 cases with complete evidence |
| Guide, scoped inventory, 18 opens, final cross-check | 30/30 cases with complete evidence |
| Exact fields | 180/180 |
| Complete and correctly cited cases | 30/30 |
| Financial and sensitivity checks | 7/7 |

Both used 20 calls, including the guide for the scoped reader. The broad control covered all ten declines and none of the funded cases. The direct and scoped traces contained 20,013 and 19,031 response characters respectively. These counts exclude protocol overhead. This compares retrieval strategies. There was no randomized comparison of agents with and without a guide. The numbers do not establish that the guide caused the improvement.

**What the synthetic review found.** Renewal waivers accounted for USD 46m in positive shortfalls, ahead of hedge waivers at USD 33m and migration waivers at USD 24m. Removing the first of two tied largest misses left renewal in the lead. Nevertheless, the no-waiver group had USD 73m in misses. Two borrowers with pre-vote renewal warnings produced opposite outcomes. One missed by USD 21m, the other beat plan by USD 8m. A blanket veto would be premature. Test a named owner and a documented customer check against comparable investments before making the rule permanent.

Across settled cases, positive shortfalls were USD 176m, losses below invested capital were USD 20m, and USD 86m of shortfalls occurred where a concern had been distributed before the vote. Distribution does not prove anyone read or ignored a warning. Total absolute forecast error was USD 155m for Lin and USD 170m for Kai.

I wrote the generator, knew its structure and submitted the answer from opened evidence before reading the key. The memo remains ungraded. This is one development self-evaluation. The revised guide includes the timing tactic after the original review. CI replays the recorded evidence and submitted answer with the packaged guide. A new independent reader is still needed to judge the usefulness of the advice.

[Development answer and calls](results/development.json) · [Grade](results/grades.json) · [Evidence comparison](results/portfolio.json)

## What can block a change

Pair runs by fixture, protocol, split, question and group. Compare primary and protected metrics overall and for each slice. The command returns an error on a decline or mismatched inputs. It saves per-case losses so an average cannot hide the examples to inspect. A flat result is inconclusive. An apparent win still needs a confirmation set, cost review and an independent review of consequential advice.

The development fixture is public. For an independent run, keep the operator's files separate, give the reader only the JSON-lines interface and freeze the transcript on submission. The interface was checked against write requests, attempts to switch brains, grading requests and reads after submission. A deliberately empty submission scored zero supported cases.

The embedded test suite passed 326 tests across 29 files. Type checking, lint, build and the local CI replay passed. The public runs used the normalized fixture loader and embedded PostgreSQL with organizing and embeddings disabled. The portfolio used standard ingestion. No new database migration or permanent inference layer is required for this change.
