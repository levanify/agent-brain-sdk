# A made-up investment firm

What someone at an investment firm gets in a year and a half: deals, funds, listed companies, the companies the firm owns, and a lot of other mail. 3,778 documents and 308 questions with known answers. Use it to see whether a change to the brain helps.

**Everything is invented**, the firm, its people, companies, banks and funds included. A name may still belong to someone real by chance. The addresses end in `.example`, which nobody can own.

## Try a change

No model and no server needed, and it takes a few minutes. This puts the code of now next to the last release, question by question:

```bash
pnpm bench --against v0.4.0
```

Its two steps, to look closer:

```bash
pnpm tsx evals/firm/run.ts feed /tmp/firm-new
```
```bash
pnpm tsx evals/firm/run.ts find /tmp/firm-new dev
```

`find` asks the brain each question once and counts how many of the documents that hold the answer come up. Feed one folder with the old code and one with the new, and compare. `MISSING=1` in front lists what was not found. **Use it to see that a change broke nothing, not that it helped**: finding more did not give better answers here ([below](#what-we-tried-and-left-out)).

To see whether an agent gives the right answer, with your Claude Code sign-in:

```bash
pnpm tsx evals/firm/run.ts ask /tmp/firm-new dev my-change haiku
```
```bash
pnpm tsx evals/firm/run.ts judge dev my-change
```

Haiku shows more than Opus: Opus gets nearly everything right by searching again and again, which hides what the brain is bad at.

**Try things out on `dev` only.** `test` is about other deals, funds, companies and people. Score it at the end, once.

## Result

24 December 2026.

| Asked by | `dev`, 152 questions | `test`, 156 questions | Searches and openings per question |
|---|---|---|---|
| Claude Opus | 97.4 | **96.8** | 9 to 10 |
| Claude Haiku | 94.1 | **90.4** | 5 |

This is search only: nothing was organised. On `test`, both know the latest figure, what held on an earlier day, and who said what is asked about, almost without fail. They are weakest where nobody wrote the answer down: `insight`, 80 and 50.

**One search** brings up 78.5% of the documents an answer needs on `dev` and 74.9% on `test`.

**Organising helps where names differ.** People ask about Veridane; its papers say Project Falcon. Haiku organised six of the stories (two of them in one brain, the others each in its own). Documents found by one search:

| | Search only | Organised |
|---|---|---|
| Project Falcon, 21 questions | 65.5 | 94.0 |
| All six, 57 questions | 81.1 | 94.3 |

Before this benchmark, organising brought Project Falcon only to 77.4: the brain read that the two names mean one company and made no use of it. It does now. The answers hardly change, because an agent searches again: Haiku goes from 58 to 59 of 59, Opus has all 59 either way.

It also showed that the brain took "the Company", as every bank paper calls its subject, for a name, and proposed that two unrelated firms were one. That is fixed too.

**Several calls at once.** The same six stories, organised by Haiku one call at a time, or 4 or 8 together, and then all 59 questions about them asked by Haiku:

| | Falcon, 65 documents | Four others, 129 documents | Right, of 59 | "Are these two the same?" asked of an owner |
|---|---|---|---|---|
| One at a time | 12 minutes, twice | about 25 minutes | 59 | 0 |
| 4 at once | 5 and 6 minutes | 13 minutes | 59 | 0 |
| 8 at once | 3 minutes | 8 minutes | 56 | 11 |

Four is what the brain uses unless told otherwise. With eight, calls that cannot see each other more often record one thing twice. The 25 minutes are four brains added up, one per story; the others had the four in one. "Found by one search" differs as much between two runs of the same kind (87.5 and 94.8 one at a time) as between the kinds.

**Private mail stays private.** An agent (Claude Sonnet, following the [feeding instructions](../../plugin/skills/feed-brain/SKILL.md)) went through four people's mailboxes for the shared brain. It let through none of 191 private messages, four of them work mail with one private line. It took 257 of the 268 the firm needs, and 84 of 141 that nobody does. One run.

Which questions each run got wrong is in [results.json](results.json).

## What we tried and left out

All on `dev`, on brains that were not organised, without a model reading anything first. "Found" is the share of the needed documents that one search brings up; the brain finds 78.5.

| | Found |
|---|---|
| Add words that the first results share, and search again (7 settings) | 74.4 to 78.2 |
| Find the other name in the first results (Falcon for Veridane) and search for that too (10 settings) | 76.0 to 79.5 |
| Meaning next to words, with a small embedding model (bge-small, 4 weights) | 73.2 to 79.1 |
| Words in the title count extra; long documents, repeated words or the best passage count more or less; similar titles count less (10 settings) | 76.1 to 78.6 |
| No limit on mail from outside in the one-line results | 77.6 |
| 25 one-line results, not 15 | 83.7 |
| 40 one-line results | 86.7 |

Only the longer list finds clearly more, so we asked Haiku all 152 questions with it:

| One-line results | Right | Runs | Tokens per question |
|---|---|---|---|
| 15 | 93.4 | 3 | 39,600 |
| 40 | 94.1 | 2 | 45,600 |
| 15, then 25 titles | 92.8 | 2 | 43,200 |

The difference between 15 and 40 is +0.7, with a 95% range of -1.8 to +3.1: chance, for 15% more tokens. Nothing was changed.

**What does go wrong:** in those seven runs, 50 of the 70 failures are the same ten questions. Mostly Haiku opened many documents and then left one fact out. Opus answers eight of the ten with the same search. The failures that search could mend are papers that only carry a code name, and organising mends those.

## What is in it

| | |
|---|---|
| 10 deals | teaser, confidentiality agreement, information memorandum, data room, management meeting, expert and customer calls, accountants' report, committee papers and minutes, offers, drafts and the signed agreement, final price. Three are bought, one is lost, four are turned down, two are live |
| 6 funds we are in | capital calls and payouts, quarterly statements, letters, audited accounts, side letters, yearly meetings. Every payment adds up to the next statement |
| 5 listed companies | five quarters of results, calls and filings, four brokers' notes on each, and our own view |
| 5 companies we own | monthly reports, letters to lenders, board meetings, changes of management |
| The firm itself | leave, insurance, expenses, training, a staff survey |
| 4 people | their own pay slips, bonus letters, reviews, feedback, courses and leave |
| 2,808 other messages | morning notes, sales chatter, newsletters, cold pitches, invitations, office life, on the same subjects and in the same words |

The four people's private mail is never in the shared brain. Each has a brain of their own.

What makes it hard is what makes the real thing hard:

- **Things change.** Bids move, notices are replaced, a share is split, a company comes back under a new name.
- **Sources disagree.** The bank's profit is not the accountants'. The memorandum says customers leave at 4% a year, the data room says a month.
- **Papers use code names.** Two deals are called Project Falcon.
- **What was said is not why.** The bank gets a polite reason, the team the true one.

| Questions | | |
|---|---|---|
| lookup | 40 | one document says it |
| latest | 49 | it changed, and the last word counts |
| past | 24 | it changed, and an earlier day is asked about |
| conflict | 65 | documents disagree, and one of them counts |
| source | 38 | who said it matters |
| across | 58 | several documents have to be put together |
| insight | 22 | nobody wrote it down; it follows from papers that never mention each other |
| absent | 12 | nobody knows, and the right answer says so |

## How it was made

The facts came first, in code: every date, price and vote. Code laid out the statements, notices and pay slips. Claude (Opus, Sonnet and Haiku) wrote the rest, each text from a list of the facts it must state. Code then checked each text: every figure there, none added, no company named that its writer could not know of. So the answers are known without a model having to find them.

Each question was then tested. Given only its own documents, Opus answers 306 of 308 correctly. Given nothing, Sonnet gets 9 right, all where the right answer is that nobody knows.

An answer is right if it states every fact in the key and does not present an outdated or wrong value as true. Claude Sonnet marks.

## Read the scores with care

- One run each. A question or two is chance.
- Claude wrote the texts, answers and marks. Another maker's model may do worse for reasons that are not the brain's.
- We corrected keys after reading the first answers. On `dev` that was before the score below. On `test` one key was wrong; it is corrected now, and the score is as it was marked.
- 3,778 documents are few. For finding things among half a million, see [EnterpriseRAG-Bench](../enterprise/README.md).

## Change the firm

Facts are in `deals.ts`, `funds.ts`, `listed.ts`, `owned.ts`, `personal.ts` and `insights.ts`. After a change, delete the texts concerned from `texts.jsonl`, then run `write` and `valid`. The steps are at the top of [run.ts](run.ts).
