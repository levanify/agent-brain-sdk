# What we tried, and what came of it

The log of all experiments on this brain, 24 to 26 December 2026, in the order of the questions. How to run each again: [evals/README.md](../evals/README.md). Where to go from here: [handoff.md](handoff.md).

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
| After | **100%** | 88.6 to 91.3% | 100% |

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

## Earlier, before 25 December

- 500 questions on half a million company papers: [evals/enterprise](../evals/enterprise/README.md).
- An investment firm, 308 questions: [evals/firm](../evals/firm/README.md), with a list of what was tried in ranking and left out.
- Who decided what: [evals/orgmem](../evals/orgmem/README.md). A help centre, work chats, who may be told what: [evals/more](../evals/more/README.md).
