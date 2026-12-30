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
   original files in a folder or S3, read by a document parser of its own
```

One Node process and one Postgres, which can run inside the process ([PGlite](https://pglite.dev)) with its files in a folder.

- **Source**: something a person fed. Never changed. A new version replaces it, and the old one stays readable.
- **Claim**: one dated sentence with the exact words it rests on, from one or more sources, linked to every person and thing it is about.
- **Label**: whom or what a part of a source names, or its topic. Made by a small model, checked by code.
- **Entity**: a person, company, project or other thing. Only an identity and its names. Claims and labels both point at it by those names.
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
- Graphs help with several-step questions by a few points in those papers. In ours they did not: 26 to 28 of 28 right with `related`, 27 without, 26 with search only (`evals/links`). The agent searches again and joins the steps itself. The firm in that test is small, 150 mails, so this may differ where one thing has hundreds of links.
- On 1,000 real emails 73% of the links rest on one email, and two in three only say `related_to`. So a path of three steps is often a coincidence.
- So the map draws only links with two sources or more, once at least 30 things are left that way, and hides whatever is linked to over a tenth of all things (and to at least 20). A path between two goes around cities and around anything with more than 150 claims, if it can: "both are in Houston" explains nothing.

*Would change it:* questions about the shape of the whole graph, such as communities or influence.

### Facts, and the emails they came from

On 252 questions about 1,000 real emails, an agent with facts got fewer right than one that could only search. We asked all of them again under each layout, on the same day:

| Shown for a search | Right, each run |
|---|---|
| 5 emails, facts above them (as it was) | 206, 209 |
| 10 emails, facts above | 210 |
| **5 emails, facts below (now)** | 215, 210 |
| 10 emails, facts below | 211, 215 |
| 5 emails, facts hidden | 211 |
| 10 emails, no facts | 216, 219 |

- **The right email was nearly always there**: in 235 of 252. The answers were not false but short: 15 of the 20 questions that facts made worse were partly right, 5 were wrong. A fact is a summary, and the agent stops at the first thing that answers.
- **Two causes of about the same size**: facts stood first, and they took the place of half the emails.
- In a few the facts were right and the key was not: a meeting had been moved.
- Runs differ by about 4 by chance. That facts below is better than above is likely, not proven (p = 0.08). It costs nothing, and all other tests stayed as they were.

*Would change it:* showing 10 emails as well costs 15% more tokens for each question, and did not add anything we could measure.

### Labels beside facts

A label says whom or what a part of a document is about. It does not say what is true. So it needs no joining of facts, no "which is newest", and costs a third of the tokens of facts and a tenth of the time.

- **What labels win:** lists by a kind that an owner defined. All 16 of 16 right in both runs, against 8 to 13 for everything else ([README](../README.md#search-labels-or-facts)). With only the usual kinds, people and companies, labels are level with search.
- **What they do not win:** questions that one document answers. There search alone is as good or better.
- **Finding everything** is counted in SQL, not by the agent: a total, pages, how many documents hold only some of the words, and which sources are not labelled yet. An agent that sees "10 shown" stops at ten.
- **What is lost without facts:** the history of a value.

### Only search by default

A new brain only searches. Labels and facts are switches of each brain, because their worth depends on what it holds and their cost on how much.

- **Why off:** they read everything with a model, and won only on lists by a kind that an owner defined, and perhaps on long chats ([numbers](../README.md#search-labels-or-facts)).
- **Defining a kind puts labels on**, since finding things of that kind is why somebody defines one. Not if an owner switched them off, and not in a brain with facts, which sorts by kinds already. A topic is only used by labels, so it always puts them on.
- **A switch reads what is there too.** What waits is worked out from the sources, not queued, so nothing had to be built for that. Off deletes nothing.
- **What had facts or labels before the switches came keeps getting them.**
- **What would change it:** a month of a real team's mail where facts or labels clearly win.

### What a small agent does with a new tool

Each of these made search better on one test and worse on another, the firm's 152 questions, where it fell from 92.1 to 87.5. Three runs of the old code gave 89.5 to 92.1, so one run would not have been enough to tell. It is back at 90.1 to 91.4.

- **It uses a new setting everywhere.** `all=true` was meant for lists and was set for 128 of 152 questions. The answer then stood somewhere in a list by date. Now the best passages stand above the list, so overuse does no harm.
- **It trusts a filter.** `about` a name that nobody has put on a list was an error, and then a filter that hid the papers under a code name. Now an unknown name only adds words.
- **A second part of one paper costs the place of another paper.** With a few long ones, 4 of 10 documents were left. Every document now gets its place first.

*Would change it:* a test where a question can only be answered by joining what many documents say about one thing over time.

### Vectors are optional

Word search is the default and costs nothing. It also finds "Skylark" in emails that only say "Kestrel", because the brain knows both names. A code name leads to what it stands for in the same way (`code_name_for`): on a deal's papers that brought the documents found by one search from 77% to 93% ([evals/firm](../evals/firm/README.md)). Set an embedding model and results from both are combined, with meaning counting half: as equals, a small model pushed good word matches out of the first ten.

Whole documents are ranked first and their best passage is added and shown. In a thick handbook one line hardly counts that way, so a passage can also carry its document alone, and documents that hold most of what was asked are always looked at. Before that, one line of a handbook of 2,400 rules was not found among 3,800 other papers; now it is, and the scores on the other sets are the same. Ranking passages alone missed questions whose words are spread over a document. On half a million documents a needed one is in the first ten results 76% of the time, up from 47% ([evals/enterprise](../evals/enterprise)).

How often each word is in a document lives in its own small table, `source_words`. The word index chooses 2,000 documents and that table scores them. Reading the counts from the index's own column meant 5.4 GB scattered over the disk for half a million documents; the table is 760 MB and stays in memory. Results are the same.

There is no vector index: one brain has thousands of rows, and an exact scan is fast and misses nothing. With 100,000 facts and 110,000 vectors of 384 numbers, a search takes 0.5 s on a Postgres 16 server with pgvector 0.6, and 1.4 s in the built-in database, both on 4 shared cores ([evals/speed.ts](../evals/speed.ts)).

What meaning adds, on [SciFact](https://github.com/allenai/scifact) (5,183 abstracts, 300 questions with known answers), with the small open model `bge-small-en-v1.5` ([evals/meaning.ts](../evals/meaning.ts)):

| | Right one in the first 10 | nDCG@10 |
|---|---|---|
| Words only | 84.0% | 0.697 |
| Words and meaning | 87.6% | 0.732 |

*Would change it:* embeddings on a brain past roughly 100,000 passages, or people who search in words the sources never use.

### Claims, not summaries

Every page is put together by code from claims, at the moment someone opens it. Systems that let a model rewrite its own pages drift, and pay for each rewrite. Ours cannot drift, costs nothing, and can always show the original words.

The cost: pages read like organised notes, not like prose.

### The model proposes, code decides

One model call reads a batch of sources next to what the brain already knows, and returns entities, claims and replacements. Then code checks:

| Rule | Why |
|---|---|
| The quote must be in the source | stops made-up facts |
| An amount in a claim must be in the source too | a model that sees part of a long list counts its lines and gets it wrong |
| A date the model gives must stand in the text, and not lie after the day it was written | same |
| The newer date wins, whatever order things are fed in | old mail is often fed late |
| A replacement starts on its own date | "from December, Sofia leads" is not true in November |
| Lower trust never replaces higher; an owner decides | a stranger's email cannot rewrite the team's facts |
| Trust comes from the sender's real address | the text cannot promote itself |
| Quoted and forwarded words are worth what their own writer is, from the day they were written | a colleague's reply must not turn a vendor's claim into the team's |
| An outsider can rename only their own organisation | same |
| Someone at a customer does not lose their job to whoever looks after that customer here | both "deal with Corvane", at two companies |
| Merge only on the same full name, or the same address when the names agree; different addresses stay apart | a wrong merge is worse than a duplicate |
| "the Company", "Customer B" and the like are not names | in the next document they are somebody else |
| Merges are links and can be undone | same |

### How old is it?

Every claim shows the day it was said, and whoever asks can judge by that how current it is. That day comes from the source, never from the day somebody fed it. For a file, the first of these that shows one:

1. **The text**: "12 March 2023" on a line of its own near the top, "Date: ...", or what the organiser finds, such as "made on 12 March 2023". Code checks that the words are there.
2. **The name of the file**: `Budget 2023-03-12.xlsx`.
3. **When it was last saved**, as Word, Excel, PDF and photos note it themselves.
4. **The email it came with.**

If none does, its date is unknown, and every page and answer says so. Then it neither replaces anything nor is replaced: both claims stay. 2 to 4 are likely and not sure, and are shown with where they come from. "02/03/2026" is two days, so on its own it is none.

One document can hold many days. An entry in a log and a part of the minutes have their own, and so do the mails quoted in a mail.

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

### Who is who

This decides how good the graph is. One person split in two loses half of what is known. Two people joined into one is worse, because every answer about either is wrong and nobody sees why.

Three things look at it, in this order:

1. **The headers.** An address in From, To or Cc says who someone is. If the organiser takes two senders with one name for one person, code splits them again, one for each address. So someone outside who writes under a colleague's name is not that colleague.
2. **The organiser** gets the known people the text may mean, with their addresses and what they are linked to, and says which one it is, or that it is somebody else.
3. **Code** joins only on the same full name, or on the same address when the names agree. Names that are nearly the same ("Gianluca", "Gian Luca"), short for one another ("Kate", "Katherine") or in another order, a first name alone, and a new name or address become a question to an owner. It never guesses.

A person who writes from the team's own address "reach me at ... from March" gets that address too. Someone outside who writes that does not.

For companies code also stops two mistakes of a small model: taking the next one in the list of known ones, and calling one company by the name of another. Once three names begin alike ("Enron Europe", "Enron LNG", "Enron Broadband"), an owner is no longer asked whether the fourth is Enron.

[evals/people.ts](../evals/people.ts) scores it: 84 mentions of 40 people and companies in made-up mail, in 12 kinds of trap. Of all pairs of mentions, with Claude Haiku, 3 runs:

| | Share |
|---|---|
| Joined pairs that really are one person | 100% |
| Pairs of one person that were joined by themselves | 88.6% |
| The same, or put to an owner as a question | 100% |

The mail and the rules were written by the same hand, so expect less on real mail. The mistake to watch for: in one of the three runs before the last change, a first name alone, said of two people in two mails, became one person. Of the 84 mentions one or two a run were not recorded at all.

### Any file, and the original with it

What people send each other is messy, so nothing is refused. Every file is a source of its own, linked to the mail or archive it came in. What cannot be read is kept, found by its name, and says why it has no text.

- **The original goes to a blob store** (a folder, or S3), byte for byte. The text goes to Postgres. An agent searches the text, and can then get a link to the original that works for 15 minutes without a key. A file is written before its row, and a sweep removes what never got one.
- **Text is read here at once**: mail, Office files old and new, sheets with every tab, web pages, calendars, archives.
- **Scans, pictures and PDFs wait for a [document parser](https://github.com/levanify/agent-doc-parser-sdk)**, a service of its own that runs Docling. Reading a page takes a hundred times what the rest takes, so it has to grow apart from the brain. While it is down files wait and everything else goes on.
- **A long document is read in windows**, and no part of it is left out. A sheet keeps its headings with each row.
- **A reply is stored without what it quotes**, if that mail is here too. In a thread of forty mails the first would otherwise be read forty times. Whoever needs the mail as it was gets the original.
- **A reply is read next to what it answers**, or "Yes, I will do it" says nothing. Without the headers that say which, it is the last mail of that subject between the same people in 90 days.

### Removing takes along what is linked

Whoever fed something can remove it, on the Sources page or with `erase`. With it go the files it brought and the facts only they support, and, unless the person says otherwise, the mail it came with and the rest of the conversation. The page shows the list first. A file that somebody also fed by itself stays. A removed source is not taken again.

### What may come in

Rules come first, because code is free and does the same thing each time: by sender, receiver, subject, words, file, kind, age or size. The first that fits decides. An owner sets them for the brain, and can mark some as fixed; each person adds their own for what they feed. What was left out is listed with the reason. Whoever fed it can let it in after all, but what a fixed rule keeps out only an owner can.

Then there are two prompts in plain words, of the brain and of each person. One is for a model that looks at each mail the rules let through. The other tells the organiser what to look for. Neither can switch off a check in code, and mail waits outside search until it was looked at. When the model has no usable verdict on one, that mail waits longer each time and nothing else does. A corrected copy of a mail that is already in does not take its place unseen: it waits under Left out until somebody lets it in and feeds it again.

### Somebody else says who people are

Accounts, organisations, groups, passwords and the sign-in of agents belong to [Agent Access](https://github.com/levanify/agent-access-sdk), to the app that hosts the brain, or to nobody when one person uses it with an owner key. The server takes one `People` and does not know which it is.

A brain keeps only its organisation and a list of shares: a principal, such as a person in an organisation, a group or everyone in it, with a role. Principals are compared and never read. One function, `callerOf` in `access.ts`, turns the shares that name someone into what they may do, and both the list of brains and the opening of one go through it. It is asked again on every request, and nothing stays open in between, so someone who is taken off is out at once.

Who fed, corrected or decided something is kept as their id, with their name beside it so that history can still say it after they left.

### An agent is never an owner

An agent reads mail written by strangers. So for an agent, "owner" comes down to "editor", and to "viewer" if its person let it only read. Sharing, deciding, erasing and deleting are for the dashboard, or for the command line on the computer that has the owner key.

### One MCP address for all brains

An agent connects once. The alternative, an address and a sign-in per brain, would mean connecting again for each new one. The price is that with several brains every call must say which, and nothing is guessed: a note fed to the wrong brain is shown to the wrong people. `/mcp/<brain id>` spares an agent that choice when it needs only one brain. With several brains their skills are found by `search` and not listed as MCP skills, because one could not say whose they are.

### Organising by itself costs nobody

Where Agent Access runs credits, "Read now" holds credits before each call to the model and settles with what it used. The background organiser has nobody to charge, so the monthly limit is what bounds it. If it charged whoever fed the source, a colleague's schedule could empty somebody's allowance unseen.

### People's agents do the feeding

Reading Microsoft 365 mail from a server needs an administrator's consent for the whole company. Someone's own Claude or Codex can already read their mail. So the brain holds the rules and remembers what is there, and the agent does the fetching.

Emails are matched by their Message-ID, which is the same in everyone's mailbox. Ten people can feed one thread and it is stored once.

*Next:* a connector for shared mailboxes and chosen SharePoint sites, through the same `feed`.

### Skills need evidence and a person

A fact is data. A skill is an instruction, so turning mail into skills gives the mail's author power over agents. Published results are clear that unchecked self-written skills are worthless or harmful, and that the check creates the value.

A draft needs at least three sources from inside the team, two people, seven days and three steps, with every step quoted from two sources. Links, addresses and commands are refused. Then an owner approves, in the dashboard or command line, never through an agent. If a source it rests on is replaced or erased, the skill is suspended.

The SDK also ships one fixed, read-only [research skill](../plugin/skills/brain-research/SKILL.md).
Its content comes from the installed package. It is independent of team proposals and can be used across clients.
The packaged guide reserves the URI `skill://brain-research/SKILL.md`. A team skill with the same name remains
available by its own ID after owner approval. The agent decides how much investigation is warranted.

Approved skills are served through the MCP Skills extension and by `search` and `open`, because Codex and ChatGPT do not load the extension yet.

### Vocabulary by proposal

It starts with common kinds of things and links. When the organiser wants one that does not exist, the claim is kept under the nearest one and the wish is counted. After three, an owner is asked.

### Seven tools

Every tool costs every conversation tokens, so finding everything is a setting of `search` and not a tool of its own. Agents do well with search, open and follow: in the same study, an agent with word search scored 69.4 on half a million documents, one search alone 54.8, and an agent browsing files 36.9. Results are evidence with dates, sources and warnings, not a written answer.

## Compared with others

The nearest open project is GBrain: Postgres, human-decided merges, permissions per source. AWS Context is the nearest product: extraction guided by an ontology, one review gate, and skills from agent traces, but only on AWS. Ours is smaller than both, works with any agent, is built for mail and meetings, and treats "what changed" as a first-class thing.

For a few hundred files that one person holds, you may not need any of this. A good agent with those files is as accurate (see the README). The study above puts the point where browsing files falls behind at about 8,000 documents.

## Security

- **Planted instructions.** Everything an agent reads from the brain is wrapped and labelled as data, and cannot close its own wrapper. Agents can feed and correct, but not approve, share, erase or delete. This lowers the risk; no wording removes it.
- **Signing in** is not ours, see above. No passwords or keys are stored. The owner key made on your own computer is in a file only you can read.
- **Files are untrusted.** Archives have a limit on what they may unpack to. The parser runs apart and cannot reach the internet. An original is always saved and never shown in the browser.
- **A link to a file** names one file and one person, is signed, and stops after 15 minutes. Until then it works for whoever holds it.
- **What is not shared with you** answers like what does not exist.
- **The dashboard** refuses requests from other sites, and shows all text as text.
- **Erasing** removes a source, all its versions, and every claim only it supported, and refuses to take it back. Copies in backups, and in agents' past conversations, are not reached.
- **The organiser** runs with no tools. Fed text goes to the model provider you choose.

## Known limits

- Two changes to one fact at the same moment are settled by the order they were read.
- A day in the text is found without a model only in English, or written as 2023-03-12. In other languages the organiser finds it.
- Word search knows English word endings. Chinese and Japanese match on pairs of characters, other languages on whole words.
- Sound and film are kept and not heard.
- Without a document parser, scans and pictures have no text. With one, what is read from a poor picture can be wrong.
- Rows and pages that are hidden in a file are read too.
- Passwords and keys are blanked in the text, not in the original.
- "It could not answer" is a guess from how well the words matched, and is sometimes wrong. Anyone who can feed can dismiss a question.
- Search has been tested on half a million documents, organising on 1,000 real emails of one mailbox. The next step is a real team's month of mail.
- On real mail an owner gets about 10 questions per 100 emails on whether two names are one.
- Facts do not make an agent better at "what did that mail say": on 1,000 real emails search alone got about 10 of 252 more right ([why](#facts-and-the-emails-they-came-from)). Telling it to open the mail did not change that. They help where names differ, where something changed, and to see who is who.
- A small model leaves out some facts, mostly remarks made in passing. The text itself is still found.
