# GBrain, read closely (December 2026)

[GBrain](https://github.com/garrytan/gbrain) (MIT) is the nearest open project. We read version 0.60.887, commit `378e4063`, on 25 December 2026. **We read the code and docs and never ran it.** Its scores are its own. An earlier, shorter look is in [open_source_engines.md](open_source_engines.md).

## Should we build on it?

No. Borrow ideas.

| | Agent Brain | GBrain |
|---|---|---|
| The truth is | the original, never edited, and dated claims that quote it | a Markdown page that people and agents edit |
| Pages | written from claims when opened, so they cannot go stale | stored, read better, can go stale |
| Storage | Postgres | Markdown files, often in Git, and Postgres, kept in step |
| A fact changes | code closes the old one by date and trust, or asks an owner | can be marked as replaced; a check suggests, a person decides |
| Who sees what | one audience for each brain | by login, source and page |
| Tools for agents | 7 | 205, of which it shows few |
| Code | about 6,000 lines before labels | about 1.3 million lines |

A fork would mean following 1.3 million lines that change every day, and reworking facts, changes and sign-in. Those three are what makes ours different. Its roadmap also plans to replace Postgres.

## How it takes something in

Take "Alice is now our CTO", in an email.

**Half one, mostly plain code: it can be found**

1. Content comes from files in Git, connectors such as Gmail, or an agent.
2. It becomes Markdown. A mail and its replies are one page.
3. Rules can sort mail into tiers. Bulk mail is dropped, less important mail is kept but not read by the fact model (`src/core/google/ingest-tiers.ts`).
4. If the fingerprint of the text is known, it stops.
5. The page is cut into pieces of about 300 words, each with an embedding.

**Half two: it is understood**

6. Code finds links and guesses their kind from the words around them (`works_at`). No model.
7. If fact extraction is on, a small model reads up to 8,000 characters and gives facts with names. It is **off by default**.
8. Code looks "Alice" up by exact name, then known names, then a careful loose match. If nothing fits, the fact is kept without a page.
9. The fact goes into the list on Alice's page. The summary of the page is not rewritten.
10. At night, jobs catch up, group facts and flag contradictions. Some are off by default.

**So which of 70,000 pages does it update?** It never compares with all of them. Git names the files that changed, or the name leads to one page, or an agent searches and picks one. The last way is the dear one. For 50,000 emails of ten people we estimated $4,500 for that, against $3 when a small model reads only the important fifth.

After a large import everything can be found, but little is understood: a run queues at most 50 pages for facts.

## What it knows about kinds of things

- Built in as entities: person, company, account. Project and deal are not, in the standard pack.
- 32 kinds of page and 19 kinds of link. Packs in YAML add more, and people can write their own.
- Links are used by search, for questions like "who invested in Acme?" When a fact changes, linked pages are not rewritten.

## Its own scores, and what we took from them

| It found | We did |
|---|---|
| Handing over the matching **section** instead of one piece adds 9.6 and 10 points on long documents that disagree ([proof.md](https://github.com/garrytan/gbrain/blob/HEAD/docs/proof.md)) | `open` and `search` show sections of long documents, and up to three parts |
| **Renamed things** are its worst loss: 35.7% right, plain search 55.5% | a list of names that mean one thing, which an owner confirms |
| **Quietly changed facts**: 29.7%, plain search 53.6% | a date on every part and fact |
| Turning facts on only narrows its gap to plain search from 7.7 points to 6.2 | one more reason to measure facts against plain search |
| Its automatic joining was right 77 of 77 times, and found 77 of 436 | join on hard proof only, ask about the rest |
| Agents do not find filters, so it adds one hint that names the next call (`src/core/search/filter-hint.ts`) | hints in the results |
| Its exact search says whether it saw everything, and why not | `all=true` gives a total, pages and what is missing |

It is ahead of us on: connectors, permissions inside a brain, number of agents it works with, answers from personal notes, and users.

## Not taken

- Context lines before each piece. It uses them only in its dearest mode. See [search_labels_context.md](search_labels_context.md).
- Many tools. Ours stay at seven.
- Its mail tiers by plain code are worth copying if facts are ever made from a whole team's mail.
