# Design

What was decided, why, and what would change it. The evidence is in [research_notes](../research_notes), read on 24 December 2026. Numbers from papers are not comparable with each other or with ours.

## The shape

```
people's own agents, the dashboard, the command line
        │ feed                         ▲ search, open, related
        ▼                              │
   sources ──────► claims ──────► pages, map, skills
   word for word   dated, quoted   written from claims
        └──────── one Postgres ────────┘
```

One Node process and one Postgres, which can run inside the process ([PGlite](https://pglite.dev)) with its files in a folder.

- **Source**: something a person fed. Never changed. A new version replaces it, and the old one stays readable.
- **Claim**: one dated sentence about one thing, with the exact words it rests on, from one or more sources.
- **Entity**: a person, company, project or other thing. Only an identity and its names.
- **Skill**: a way of working the sources keep showing.

## The code

```
server/ and cli.ts   what comes in and goes out; no rules
        │
   core/brain.ts     role check, call a module, note who did it
        │
   core/*.ts         one file per subject: claims, graph, review, search, organise ...
        │
   core/db.ts        inBrain() gives a connection that sees one brain
```

- **A connection knows its brain.** Functions take a `BrainSql`, which only `inBrain` makes. The type stops a query for one brain from running on the connection that sees all of them, and row-level security stops it again in the database.
- **Ids say what they are.** A claim's id cannot be passed where a source's is wanted. Text from outside becomes an id in one place.
- **Settings, model replies and requests are parsed where they come in.** Past that point types are trusted.
- **Every model call goes through `metered`**, so the monthly limit cannot be forgotten.
- **What waits for an owner is a table of kinds** in `review.ts`. A new kind is one entry, and the compiler asks for it.

The compiler, the linter and `tests/architecture.test.ts` hold these. Each message says what to do instead.

## Decisions

### No graph database

A relationship is a claim between two entities, so the graph is already in the claims table. Walking it is a bounded search in SQL.

- In our own test, three steps over a million entities and five million links took about 25 ms on Postgres, when well-known names are capped.
- On 500 enterprise-style questions, plain word search (BM25) scored 74.7, the best graph system 66.2, and Microsoft's GraphRAG 45.9. The graph systems used 7 to 35 million tokens to build, word search none ([2607.26497](https://arxiv.org/abs/2607.26497)).
- Graphs do help with several-step questions, by a few points. We get that from `related`, and from the agent searching again.

*Would change it:* questions about the shape of the whole graph, such as communities or influence.

### Vectors are optional

Word search is the default and costs nothing. It also finds "Skylark" in emails that only say "Kestrel", because the brain knows both names. A code name leads to what it stands for in the same way (`code_name_for`): on a deal's papers that brought the documents found by one search from 77% to 93% ([evals/firm](../evals/firm/README.md)). Set an embedding model and results from both are combined, with meaning counting half: as equals, a small model pushed good word matches out of the first ten.

Whole documents are ranked first and their best passage is added and shown. Ranking passages alone missed questions whose words are spread over a document. On half a million documents a needed one is in the first ten results 76% of the time, up from 47% ([evals/enterprise](../evals/enterprise)).

How often each word is in a document lives in its own small table, `source_words`. The word index chooses 2,000 documents and that table scores them. Reading the counts from the index's own column meant 5.4 GB scattered over the disk for half a million documents; the table is 760 MB and stays in memory. Results are the same.

There is no vector index: one brain has thousands of rows, and an exact scan is fast and misses nothing.

*Would change it:* embeddings on a brain past roughly 100,000 passages, or people who search in words the sources never use.

### Claims, not summaries

Every page is put together by code from claims, at the moment someone opens it. Systems that let a model rewrite its own pages drift, and pay for each rewrite. Ours cannot drift, costs nothing, and can always show the original words.

The cost: pages read like organised notes, not like prose.

### The model proposes, code decides

One model call reads a batch of sources next to what the brain already knows, and returns entities, claims and replacements. Then code checks:

| Rule | Why |
|---|---|
| The quote must be in the source | stops made-up facts |
| The newer date wins, whatever order things are fed in | old mail is often fed late |
| A replacement starts on its own date | "from December, Sofia leads" is not true in November |
| Lower trust never replaces higher; an owner decides | a stranger's email cannot rewrite the team's facts |
| Trust comes from the sender's real address | the text cannot promote itself |
| Quoted and forwarded words are worth what their own writer is, from the day they were written | a colleague's reply must not turn a vendor's claim into the team's |
| An outsider can rename only their own organisation | same |
| Merge only on the same full name, or the same address when the names agree; different addresses stay apart | a wrong merge is worse than a duplicate |
| "the Company", "Customer B" and the like are not names | in the next document they are somebody else |
| Merges are links and can be undone | same |

### Several readers at once

A call takes about a minute, nearly all of it the model writing. So several run together, four unless set otherwise. The catch: none of them sees what the others read, and "the budget is now S$2m" would no longer close "the budget is S$1m".

So nothing is saved until the answers of a round have been compared. One short call per batch gets its claims next to the earlier ones about the same things, and names the pairs in which one replaces or repeats the other. The code takes only pairs it showed, and applies its usual rules on dates and trust. Then the batches are saved in order, each whole or not at all.

If a comparison is of no use, that batch and the ones after it are read again one by one. If a call fails, its sources stay pending and the others are saved.

Measured on 194 documents, four at once took about half the time of one at a time, with the same answers. Eight took a third, but recorded some things twice and got 3 of 59 questions wrong ([evals/firm](../evals/firm/README.md)).

*Would change it:* a model that writes ten times faster.

### One audience per brain

Everyone a brain is shared with sees all of it. We considered permissions on every claim. That is the hardest unsolved part of this field: one large vendor documents that when two documents with different permissions describe one thing, the second one's facts are silently dropped. A fact drawn from two emails has no honest audience smaller than both.

So the choice is made once, in the open, when someone feeds. Rows of different brains are kept apart by the database itself (row-level security), not only by our queries.

*Would change it:* one organisation-wide brain with private corners. Until then, several brains are simpler and safer, so making and sharing one takes a moment.

### Somebody else says who people are

Accounts, organisations, groups, passwords and the sign-in of agents belong to [Agent Access](https://github.com/levanify/agent-access-sdk), to the app that hosts the brain, or to nobody when one person uses it with an owner key. The server takes one `People` and does not know which it is.

A brain keeps only its organisation and a list of shares: a principal, such as a person in an organisation, a group or everyone in it, with a role. Principals are compared and never read. One function, `callerOf` in `access.ts`, turns the shares that name someone into what they may do, and both the list of brains and the opening of one go through it. It is asked again on every request, and nothing stays open in between, so someone who is taken off is out at once.

Who fed, corrected or decided something is kept as their id, with their name beside it so that history can still say it after they left.

### An agent is never an owner

An agent reads mail written by strangers. So for an agent, "owner" comes down to "editor", and to "viewer" if its person let it only read. Sharing, deciding, erasing and deleting are for the dashboard, or for the command line on the computer that has the owner key.

### One MCP address for all brains

An agent connects once. The alternative, an address and a sign-in per brain, would mean connecting again for each new one. The price is that with several brains every call must say which, and nothing is guessed: a note fed to the wrong brain is shown to the wrong people. `/mcp/<brain id>` spares an agent that choice when it needs only one brain. With several brains their skills are found by `search` and not listed as MCP skills, because one could not say whose they are.

### Organising by itself costs nobody

Where Agent Access runs credits, "Organise now" holds credits before each call to the model and settles with what it used. The background organiser has nobody to charge, so the monthly limit is what bounds it. If it charged whoever fed the source, a colleague's schedule could empty somebody's allowance unseen.

### People's agents do the feeding

Reading Microsoft 365 mail from a server needs an administrator's consent for the whole company. Someone's own Claude or Codex can already read their mail. So the brain holds the rules and remembers what is there, and the agent does the fetching.

Emails are matched by their Message-ID, which is the same in everyone's mailbox. Ten people can feed one thread and it is stored once.

*Next:* a connector for shared mailboxes and chosen SharePoint sites, through the same `feed`.

### Skills need evidence and a person

A fact is data. A skill is an instruction, so turning mail into skills gives the mail's author power over agents. Published results are clear that unchecked self-written skills are worthless or harmful, and that the check creates the value.

A draft needs at least three sources from inside the team, two people, seven days and three steps, with every step quoted from two sources. Links, addresses and commands are refused. Then an owner approves, in the dashboard or command line, never through an agent. If a source it rests on is replaced or erased, the skill is suspended.

Approved skills are served through the MCP Skills extension and by `search` and `open`, because Codex and ChatGPT do not load the extension yet.

### Vocabulary by proposal

It starts with common kinds of things and links. When the organiser wants one that does not exist, the claim is kept under the nearest one and the wish is counted. After three, an owner is asked.

### Six tools

Every tool costs every conversation tokens. Agents do well with search, open and follow: in the same study, an agent with word search scored 69.4 on half a million documents, one search alone 54.8, and an agent browsing files 36.9. Results are evidence with dates, sources and warnings, not a written answer.

## Compared with others

The nearest open project is GBrain: Postgres, human-decided merges, permissions per source. AWS Context is the nearest product: extraction guided by an ontology, one review gate, and skills from agent traces, but only on AWS. Ours is smaller than both, works with any agent, is built for mail and meetings, and treats "what changed" as a first-class thing.

For a few hundred files that one person holds, you may not need any of this. A good agent with those files is as accurate (see the README). The study above puts the point where browsing files falls behind at about 8,000 documents.

## Security

- **Planted instructions.** Everything an agent reads from the brain is wrapped and labelled as data, and cannot close its own wrapper. Agents can feed and correct, but not approve, share, erase or delete. This lowers the risk; no wording removes it.
- **Signing in** is not ours, see above. No passwords or keys are stored. The owner key made on your own computer is in a file only you can read.
- **What is not shared with you** answers like what does not exist.
- **The dashboard** refuses requests from other sites, and shows all text as text.
- **Erasing** removes a source, all its versions, and every claim only it supported, and refuses to take it back. Copies in backups, and in agents' past conversations, are not reached.
- **The organiser** runs with no tools. Fed text goes to the model provider you choose.

## Known limits

- Two changes to one fact on the same date are settled by the order they were read.
- Word search knows English word endings. Chinese and Japanese match on pairs of characters, other languages on whole words.
- A fact in a picture or a scanned page is not seen.
- "It could not answer" is a guess from how well the words matched, and is sometimes wrong. Anyone who can feed can dismiss a question.
- Search has been tested on half a million documents, organising only on small, made-up sets. The next step is a real team's month of mail.
