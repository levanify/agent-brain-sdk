# What this brain must do

What was asked for, in the order it came, and where it stands. A line is ticked only when a test or a measurement shows it.
This is the list to check work against before calling it done.

## Facts and people

- [x] A fact can be about any number of people and things. (`claim_entities`, `tests/people.test.ts`)
- [x] The From, To and Cc of an email count as people, also when the text names nobody.
- [x] The same fact said twice is one fact with two sources, also across the parts of a long document.
      A small model still words one fact in two ways now and then. (scenarios F03, F05, F17, L01)
- [x] Two people are never joined by a guess, and one person is never two without an owner being asked. **The most
      important one: it decides how good the graph is.** Scored: `evals/people.ts`, numbers in [design.md](design.md#who-is-who).
- [x] A short reply ("Yes, I will do it.") is understood from the emails before it.
- [x] All 72 scenarios run again with a small model, with before and after.
      Claude Haiku, 3 to 8 runs of each: 74% of runs were right before, 99% after. In 4 scenarios the right answer is to ask
      an owner. Still wrong at times: a repeat in other words (F05, L01), and an old budget that arrives late (F10).
      Run again after facts got their own dates, 2 runs of each: 96%. On the scenarios that failed, 10 runs side by side
      gave 50 of 58 with the code before and 52 of 58 with the code after, so nothing got worse.
- [x] Every fact shows the day it was said, so that whoever asks can judge how current it is. The date of a document comes
      from the document, never from the day it was fed. (`tests/dates.test.ts`, `evals/corners`)

## What can be fed

- [x] A single email, a reply in a thread, a very long thread, an email with files. (`tests/intake.test.ts`)
- [x] Files attached to an email are read too, each as a document of its own that is linked to the email.
- [x] Pictures in an email are read, both those in its text and those attached. Needs the document parser.
- [x] Any file type. One that cannot be read is still kept, found by its name, and says why it has no text.
- [x] Any size, up to a limit the host sets (200 MB). Nothing is cut without a word.
- [x] Excel: every sheet, and the headings stay with each row.
- [x] Real mail: up to 1,000 emails of one person at Enron. Numbers in the [README](../README.md#on-a-real-mailbox).
- [x] Messy, real input: a wide set of odd cases, for emails and for files. (`tests/intake.test.ts`, `tests/read.test.ts`)

## Documents

- [x] Originals are kept in blob storage (S3), tested against a local S3. (`tests/files.test.ts` with `AGENT_BRAIN_TEST_S3`)
- [x] An agent finds content fast, by words and by meaning together, and can then get the original file.
- [x] Every document can be searched as soon as it is fed. It is read for labels or facts only where an owner wants that. (`tests/switches.test.ts`)
- [x] Layout, tables, scans and pictures are read by Docling, in a service of its own: `agent-doc-parser-sdk`.
      Hosted apart, so its memory and CPU grow without the brain. Other products can use it.

## Finding

- [x] Facts and documents: words and vectors together (pgvector), with filters by property. (`tests/search.test.ts`, `evals/meaning.ts`)
- [x] A search can stay inside one document or several, and show the parts before and after.
- [x] Labels on each part: people, companies, projects, topics, and kinds that an owner defines. Agents list them and search by them. (`tests/labels.test.ts`)
- [x] "My last contact with X", from who a mail is from and to, without a model. (`evals/recent.ts`)
- [x] Everything that fits, with a total and pages, not only the best ten. (`evals/every`)

## Control

- [x] Removing an email or a file removes what is linked to it.
- [x] A page where whoever fed something can look through every email, file and fact, and remove it.
- [x] Rules for emails: let in, keep out, by sender, by words and so on.
- [x] Each person can write a prompt that filters their emails, and one for which facts to take.
- [x] An owner sets the rules and prompts that hold for the whole brain by default.

## Proof

- [x] Questions with known answers, made from the test data and asked by a small model through the MCP server.
      `evals/corners`: 43 hard cases, 59 questions. Also asked with 3,778 other papers in the same brain.
- [x] Data from elsewhere, not written by us: Enron mail (`evals/mailbox.ts`), chats in which facts change
      (`evals/longmem.ts`), a help centre (`evals/more`).
- [x] False claims planted by outsiders: an agent does not repeat them, and still believes real changes. (`evals/planted`)
- [x] Whether a graph helps agents, measured. (`evals/links`)
- [x] A map of the people and things and how they are linked, on the dashboard: all of it, one thing, or the way between two. (`web/map.js`, `tests/map.test.ts`)
- [x] The earlier benchmarks run again after each larger change.
- [x] All experiments and research are written down, so that somebody else can continue. ([handoff.md](handoff.md), [experiments.md](experiments.md))
- [x] Every test can be repeated: ours are in the repo, the others are fetched by one command, always the same version.
      ([evals/README.md](../evals/README.md))
