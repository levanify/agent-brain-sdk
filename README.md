# Agent Brain

A brain your team feeds on purpose, and any AI agent can ask.

People bring it emails, meetings, notes and files of any kind. It keeps every original, finds the right part of the right one, and answers with sources. If you want, it also works out the people, companies and projects in them, and keeps track of what changes. It works with Claude, Codex, Antigravity and anything else that speaks MCP. You host it yourself.

**A brain is not a memory.** [Agent Memory](https://github.com/levanify/agent-memory-sdk) builds itself, for one person, from their conversations. A brain belongs to a team or a topic, and holds only what someone chose to give it.

## Try it

You need Node 26 and pnpm (`npm install --global pnpm@10.11.1`). The database is built in.

```bash
git clone https://github.com/levanify/agent-brain-sdk.git && cd agent-brain-sdk
```

```bash
pnpm install && pnpm build && npm link
```

```bash
AGENT_BRAIN_LLM=claude/haiku agent-brain serve
```

Search needs no model, so you can leave `AGENT_BRAIN_LLM` out. With it you can switch on [labels and facts](#search-labels-and-facts). `claude/haiku` uses the Claude Code sign-in on this computer. See [Models](#models) for others.

It prints an owner key. Sign in with that at http://127.0.0.1:4747 and create a brain, or do it from another terminal:

```bash
agent-brain create "Emerging tech" --domain your-company.com
```

```bash
agent-brain feed evals/corpus
```

All of it can be searched at once.

## Share it

One server holds as many brains as you like. Whoever creates one owns it, and it is theirs alone until they press Share: with a person, a group, everyone in their organisation, or somebody outside by email.

| They can | Ask | Feed and correct | Decide reviews, share, rename, delete |
|---|---|---|---|
| view | yes | | |
| edit | yes | yes | |
| own | yes | yes | yes |

Taking someone off works at once, for their agents too.

### Sign in

The brain keeps no accounts or passwords. Set one of these:

| Set | Who can come in |
|---|---|
| `AGENT_ACCESS_URL`, `AGENT_ACCESS_ID`, `AGENT_ACCESS_SECRET` | the people of your [Agent Access](https://github.com/levanify/agent-access-sdk), with their organisations and groups. [Set it up](#set-up-agent-access) |
| `HOST_APP_URL`, `HOST_APP_SECRET` | the people of your own app |
| `OWNER_KEY` | you alone, so there is nobody to share with |

On your own computer you need none of them: the server makes an owner key once and keeps it in `.agent-brain/owner-key`. Open to a network, it does not start without one.

## Set up Agent Access

[Agent Access](https://github.com/levanify/agent-access-sdk) is a small server of its own. It keeps the accounts, groups and invitations for every Agent Kit product, so people sign in once for all of them. You need it to share a brain with other people. Alone, an owner key is enough.

**1. Start Agent Access**

```sh
git clone https://github.com/levanify/agent-access-sdk.git
cd agent-access-sdk
pnpm install
pnpm dev
```

It prints its address, http://localhost:8788, and an owner key. Sign in with the key, and give your name and email address. You now run this server.

**2. Connect Agent Brain**

In Agent Access open **Projects**, and fill in **Connect a project**:

| Field | On your own computer | On a server |
| --- | --- | --- |
| Name | Agent Brain | Agent Brain |
| Address | `http://127.0.0.1:4747` | `https://brain.example.com` |
| Sign-in address | `http://127.0.0.1:4747/access/callback` | `https://brain.example.com/access/callback` |
| MCP address | `http://127.0.0.1:4747/mcp` | `https://brain.example.com/mcp` |
| Agents may be allowed to | `read`, `write` | the same |

Press **Connect**. It shows three settings, and the secret only this once.

**3. Give Agent Brain the three settings**

With the values you got:

```sh
export AGENT_ACCESS_URL=http://localhost:8788
export AGENT_ACCESS_ID=project_…
export AGENT_ACCESS_SECRET=secret_…
AGENT_BRAIN_LLM=claude/haiku agent-brain serve
```

Open http://127.0.0.1:4747 and sign in. You go to Agent Access, and come back signed in.

**4. Bring people in**

In Agent Access, make an organisation and invite people to it by email address. Then open a brain here, press **Share**, and choose a person, a group or everyone in the organisation.

**5. Connect an agent**

Open the **Agents** page here. It has the command for Claude Code, Codex and the others. The agent opens a page of Agent Access that asks what it may do. Under **Your agents** there, you can take that back, or make a key for a script that cannot open a browser.

**Good to know**

- Set only one of `AGENT_ACCESS_…`, `HOST_APP_…` and `OWNER_KEY`. With two of them the server does not start.
- Decide before you begin to work. With another one of the three, people get other IDs, and cannot open what they made before.
- Outside your own computer both servers need an `https://` address. Set `AGENT_BRAIN_ORIGIN` to the one of the brain. [Run Agent Access](https://github.com/levanify/agent-access-sdk/blob/main/docs/self-hosting.md) has its settings, with sign-in by Google or a company account.
- With `docker compose`, put the three settings in `.env`. In Docker, `localhost` is the container itself, so give Agent Access an address that the container can reach too.
- Whoever is removed in Agent Access loses access here within about a minute.

## Connect an agent

The Agents page and `agent-brain connect` give the exact command for Claude Code, Codex, Antigravity and the Claude Agent SDK. With Agent Access the agent opens a page where you sign in and choose what it may do: read only, or feed as well, and for which organisation. With an owner key it gets a key of its own. The [plugin](plugin) adds `ask-brain`, `feed-brain` and [`brain-research`](plugin/skills/brain-research/SKILL.md). The MCP server also serves the research guide on demand through skills, resources, prompts and the existing open tool. See the [portable research guide and evaluation](evals/intelligence/README.md).

For questions about what someone did next, [search by exact author, mailbox or speaker](docs/analysis.md#follow-a-person-into-later-records) and list the originals oldest first. Verify the dates against the messages. The [identity and chronology study](evals/intelligence/IDENTITY.md) measures how well this works and where it fails.

An agent opens the brains its person can open, and says which one it means when there are several. It never does more than ask, feed and correct, even for an owner.

An agent gets these tools:

| Tool | What it does | Who |
|---|---|---|
| `search` | Matching passages, claims with sources, and who or what is involved. Narrowed down by kind, date, sender, `about` whom or what, or `within` some documents. `all=true` lists every document that fits, with the total and what may be missing. With no query, an overview, or the list of brains. | everyone |
| `entities` | What the brain knows by name: the kinds of thing and what each means, and all of a kind, with their other names | everyone |
| `open` | One page, original, claim with its history, or skill, in full. Or only the parts of an original around one that was found | everyone |
| `related` | What something is linked to, or how two things are connected | everyone |
| `feed` | Gives the brain originals | who can edit |
| `feeding_plan` | The person's own feeding rules, what is already there, and what the brain could not answer | who can edit |
| `correct` | Replaces or strikes out a claim, keeping the old one as history | who can edit |

## Any file, any mail

`agent-brain feed <file or folder>`, the dashboard and agents all take any type, up to 200 MB each:

| | |
|---|---|
| Mail | `.eml`, `.msg`, `.mbox`. The files and pictures in it become documents of their own, linked to it, at any depth |
| Documents | Word, PowerPoint, OpenDocument, RTF, EPUB, HTML, PDF, text in any coding |
| Sheets | Excel old and new, OpenDocument, CSV. Every tab, with the headings next to each row |
| Pictures and scans | read by a document parser, see below |
| Archives | zip, tar, gzip: everything inside |
| Anything else | kept and found by its name, and it says why it has no text |

Agents search the text and get a link to the original when they need the file itself.

**Where originals go.** A folder next to the database, unless you set `AGENT_BRAIN_FILES=s3://<bucket>/<folder>`. Keys are found as by any AWS tool. For S3 that is not Amazon's, set `AGENT_BRAIN_S3_ENDPOINT`.

**Scans, pictures and PDF layout** need [agent-doc-parser](https://github.com/levanify/agent-doc-parser-sdk), a service of its own around [Docling](https://docling.ai). Start it, then set `AGENT_DOC_PARSER_URL` and `AGENT_DOC_PARSER_KEY`. Pictures that came before it are read once it is there. While it is down or refuses the key, files wait, and the log of the server says why. A file it does not finish in 5 tries, over about two days, is kept without its text and says so; a try counts only if it could read another file in between, of any brain, and feeding the file again starts over. Old Office files and RTF are read by the brain itself, with or without it.

## Choose what comes in

On the page **What comes in**:

- **Rules**: take or leave out by sender, receiver, subject, words, file name, kind, age or size. The first that fits decides. "Take from acme.com" and then "leave out everything" makes a list of who may.
- **A filter in your own words**, such as "Leave out newsletters and anything about pay". A model looks at each mail that the rules let through.
- **What to look for**, such as "Record every price with its date".

You set them for what you feed. An owner sets them for the whole brain, and can fix rules that nobody may go around.

## Look through it and remove

The page **Sources** lists every mail, file and fact, all of them or only what you brought. Removing a mail also takes the files that came with it, its conversation, and every fact that only they support. You see the list first, and can choose to remove only the one.

## Feed it on a schedule

Each person writes rules in plain words, on the Feeding page or here:

```bash
agent-brain rule add "Vendor mail" --do "Emails and meetings about robotics vendors. Leave out invoices."
```

Then they ask their own agent to "feed the brain", or schedule that in Claude, Codex or whatever they use. The agent reads the rules, looks through the mailbox and files that person already connected, skips what is there, and feeds the rest. The brain never holds anyone's mailbox password. An agent only ever sees the rules of the person it works for.

## Search, labels and facts

Everything you feed can be searched at once. A new brain does only that. An owner can switch on two more, for each brain, under Settings or here:

| | What you get | Goes on | Model tokens for 1,000 emails |
|---|---|---|---|
| **Search** | the right parts of the right originals | always | none |
| **[Labels](#labels)** | lists of people and things, and search for one of them | when you define a kind of thing, or `agent-brain labels on` | 2.1 million |
| **[Facts](#facts)** | dated statements, what used to be true, the map, skills | `agent-brain facts on` | 7.4 million |

- **Why so little by default?** In our tests search alone [did as well on almost everything](#search-labels-or-facts).
- **Switched on**, it also reads what is already there. **Switched off**, what it made stays.
- **Brains from before** go on as they were: what already has facts or labels keeps getting them.

## Facts

- **Claims, not summaries.** Each one is a sentence with the exact words it rests on and the day it was said, taken from the document itself and not from the day you fed it. A claim whose quote is not in the source is dropped.
- **Change.** New facts replace old ones by date, and the old ones stay as history. A change that starts next month takes over next month. Old emails are shown with what has changed since.
- **Trust.** What outsiders write is marked as said by an outsider, and can never overrule what the team wrote. That goes to an owner to settle.
- **Names.** "Kestrel" and "Skylark" become one company once a source says it was renamed. Two people called Daniel Wong with different addresses stay two, and an owner is asked. [How it decides who is who](docs/design.md#who-is-who).
- **Its own vocabulary.** It starts with common kinds of things and links. When it keeps needing a new one, it asks an owner.
- **Skills.** When at least three sources by two people over a week show the same way of working, it drafts a skill with every step quoted. Agents get it only after an owner approves.

Owners decide on the Review page. Agents cannot approve anything, so an email cannot talk one into it.

## Who can see what

**Everyone a brain is shared with can read all of it.** The brain does not know who could see the original email. If people should see different things, make another brain.

A brain belongs to the organisation it was made in, and stays there when its owner leaves. An agent that was allowed for one organisation sees nothing of another.

## Labels

Define a kind of thing under Settings, or run `agent-brain labels on`. A small model then says for each part of a document which people, companies, projects and other things it is about. Agents see the labels, search only what is `about` one of them, and list all there is of a kind.

- **You choose the kinds.** Under Settings an owner adds one with what it means: "vessel: a ship we insure". If the meaning lists the values, the model picks from them even when the text uses other words: "complaint: what a tenant complains about, one of: noise, cold, water leak".
- **Topics come from a fixed list** that only an owner adds to. When the model keeps wanting a new one, it asks under Review.
- **Code checks the model.** A name must stand in the text, or it is dropped.
- **Two names, one thing.** The same email address joins two names by itself. Anything else, such as "BWL is Bramwell Lifts" in some mail, waits for an owner. After a yes both names find the same documents, and nothing is labelled again.
- **After you change the kinds**, press "Put them on everything" under Settings, or run `agent-brain relabel`.

## Models

Only labels, facts and a filter in your own words use one.

| `AGENT_BRAIN_LLM` | Uses |
|---|---|
| `claude/haiku`, `claude/sonnet` | the Claude Code sign-in on the server's computer. For your own use. |
| `anthropic/<model>` | `ANTHROPIC_API_KEY` |
| `openai/<model>` | `OPENAI_API_KEY`, and `OPENAI_BASE_URL` for Azure, Ollama, vLLM and others |
| `command:<program>` | any program that reads a prompt and prints JSON |

It makes nothing by itself: each brain has its own [switches](#search-labels-and-facts).

`AGENT_BRAIN_LABEL` takes the same values, if another model should make the labels. `AGENT_BRAIN_EMBED=openai/<model>` adds search by meaning. `AGENT_BRAIN_MONTHLY_TOKENS` sets a limit for each brain. `AGENT_BRAIN_CALLS_AT_ONCE` (4) says how many calls to the model run together while making facts: more is faster, but above that it more often records one thing twice.

If your Agent Access runs credits, `AGENT_BRAIN_CREDITS_PER_MILLION_TOKENS` charges whoever presses "Read now" on the Feeding page. What the brain reads by itself in the background is not charged to anyone.

## Host it for a team

```bash
echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)" > .env
```

Add to `.env`: `AGENT_BRAIN_LLM` and its key if you want labels or facts, `AGENT_BRAIN_ORIGIN=https://brain.your-company.com`, and one of the three ways to [sign in](#sign-in). Then:

```bash
docker compose up -d
```

Then sign in and create the first brain in the dashboard. It listens on 127.0.0.1 only. Put a proxy with TLS in front. Back up the `db` volume, and the `home` volume, which holds the original files unless they are in S3.

To use a Postgres server that you have, set `AGENT_BRAIN_DB=postgres://…`. The database needs a login of its own that owns it and has `CREATEROLE`. It needs no other rights, but pgvector is often left to an admin. Your admin runs this once:

```sql
create role agent_brain login createrole password '…';
create database agent_brain owner agent_brain;
\c agent_brain
create extension vector;
```

If another login on the same server already runs Agent Brain, also run `grant agent_brain_app to agent_brain with admin option;`. A pooler such as PgBouncer may stand in between, also in transaction mode. Several servers may start at the same moment. `AGENT_BRAIN_DB_POOL` (5) says how many connections one server opens at most.

## Reviewing an archive

For questions across teams, use the [research workspace and batched open](docs/analysis.md#research-across-teams). The [evaluation report](evals/institution/RESEARCH.md) includes keyless comparisons and a decision-review protocol.

See [email filters and portfolio analysis](docs/analysis.md) for exact mailboxes, To and CC, attachment lookup, custom fields, effective dates, paged inventories, local OCR and reusable analysis templates. The [review benchmark](evals/review/README.md) exercises the MCP tools without model keys.

## How well does it work

See the [keyless MCP evaluation and synthetic fund reviews](evals/portfolio/README.md) and [the email, portfolio and retrieval results](docs/experiments.md#16-can-the-reader-account-for-every-record). For public data downloads and paired retrieval comparisons, see the [evaluation report](evals/scorecard/README.md). For portfolio reviews, decisions and cited long-form answers, see the [synthesis benchmark](evals/synthesis/README.md), [worked investment memo](evals/synthesis/example.md) and [design study](docs/brain-design-study.md).

The same agent (Claude Sonnet) answered 20 questions about a made-up team: lookups, changes, renames, two people with one name, several-step questions, things nobody knows and a planted fake email. "Files" means it read the original files itself.

| | Right | Steps | Seconds | Tokens per question |
|---|---|---|---|---|
| **20 sources** | | | | |
| Files | 19 of 20 | 4.4 | 7.0 | 15,600 |
| Brain, organised by Sonnet | 20 of 20 | 2.6 | 5.1 | 14,200 |
| Brain, organised by Haiku | 20 of 20 | 2.5 | 4.1 | 11,500 |
| **2,020 sources** | | | | |
| Files | 20 of 20 | 5.4 | 8.9 | 23,700 |
| Brain, not organised (search only) | 19 of 20 | 3.9 | 5.9 | 18,200 |
| Brain, organised | 20 of 20 | 2.8 | 4.5 | 13,400 |

Read this with care. A good agent with all the files is just as accurate; the brain gets there in about half the time with about 40% fewer tokens, and works when the files are in other people's mailboxes. It is one run each, one question or two is noise, and a model marked the answers. In the organised 2,020 run, only the 20 real sources were organised and the 2,000 look-alikes were only searchable.

Organising 20 short sources took 2 minutes with Sonnet and 3.5 with Haiku. On a brain of 2,000 sources, 5,000 things and 20,000 claims, every kind of read takes under half a second. To repeat all this, see [evals](evals).

### On half a million documents

[EnterpriseRAG-Bench](https://github.com/onyx-dot-app/EnterpriseRAG-Bench) is a public test: 512,000 documents of a made-up company and 500 questions. We tuned on 150 and scored the other 350.

| | Score |
|---|---|
| codos.ai, the best published | 96.9 |
| **agent-brain, search only, asked by Claude Opus** | **90.6** |
| **agent-brain, search only, asked by Claude Sonnet** | **83.3** |
| OpenClaw | 68.0 |
| OpenAI File Search | 60.8 |
| The same Claude Sonnet, given the benchmark's own BM25 results | 59.3 |
| BM25 + GPT-5.4 | 45.6 |

All marked by the same judge, which was 1 to 4 points stricter than the official marks. Several specialised systems publish higher scores than ours. Answers spread over several documents of one project are our weak spot. This tests finding things, not organising. Limits, other systems and how to repeat it: [evals/enterprise](evals/enterprise).

On a second public test, 73 questions about who decided what, the brain scored 0.65 of 1 with search alone and 0.63 organised, so organising did not help there. The best published score is 0.43, with an older model answering: [evals/orgmem](evals/orgmem).

### On an investment firm's mail

We made our own test: 3,778 documents of a made-up investment firm, from deal papers and fund statements to newsletters and pay slips, and 308 questions with known answers. With search alone, Claude Opus gets 96.8% right and Claude Haiku 90.4% on the half we did not try things out on. It needs no download, and its quick check no model: [evals/firm](evals/firm).

We check changes on three more public tests, of work chats, a help centre and who may be told what, so that nothing is kept because it suits one of them: [evals/more](evals/more).

### On hard cases, and on mail that is not ours

All asked by Claude Haiku through the MCP server, and marked by Claude Opus against known answers. The facts were made by Haiku too.

| | Right |
|---|---|
| 43 cases that are easy to get wrong: files without a date, moved meetings, namesakes, fraud, a line deep in a handbook ([evals/corners](evals/corners)) | 59 of 59 |
| The same, search only, among 3,778 other papers | 58 of 59 |

We fixed what the first set showed, so it says that those cases work now, not how the next ones will go.

### Search, labels or facts?

The same documents three ways: only searchable, with [labels](#labels), or organised into facts. Haiku made both and asked every question, twice.

| Right, each run | Search only | Labels | Facts |
|---|---|---|---|
| Lists that must be complete, of 16 ([evals/every](evals/every)) | 13, 8 | 13, 12 | 11, 12 |
| The same, with kinds an owner defined | | **16, 16** | |
| Long leases and what changed, of 25 | 24, 24 | 24, 23 | 24, 24 |
| Long chats in which facts change, of 80 ([LongMemEval](https://github.com/xiaowu0162/LongMemEval)) | 68, 69 | 67, 69 | **73, 70** |
| What a real email said, of 252 | **224, 226** | 221, 212 | 213, 214 |
| A firm with planted lies, of 99 ([evals/planted](evals/planted)) | **99, 99** | 98, 99 | 95, 92 |
| **Tokens to prepare 1,000 emails** | 0 | 2.1 million | 7.4 million |
| **Time for that** | none | 9 minutes | 99 minutes |

- **Search alone does most of it.** It used to get 57 and 59 on the chats, when it showed one part of each document.
- **Labels pay when an owner defines the kinds people ask about**, such as "complaint, one of: noise, cold, water leak". Without that they are about level with search. We chose our two kinds knowing the questions, so 16 of 16 is what a well-chosen kind can do, not what any kind will.
- **Facts are a little ahead on the chats, and behind on mail and on lies.** The lead on the chats is within what chance does between two runs.
- The same brain asked twice differs by up to 9 of 252 on mail and 5 of 16 on lists. We tuned the search tool on the first and third row.

### On a real mailbox

One person's mail at Enron, fed in time order, with questions others wrote about it.

| Emails | Facts | People | Right, with facts | Right, search only |
|---|---|---|---|---|
| 200 | 779 | 192 | 58 of 67 | |
| 400 | 1,451 | 272 | 99 to 101 of 117 | 100, 102 of 117 |
| 600 | 2,018 | 358 | 138, 142 of 167 | |
| 1,000 | 3,257 | 530 | 206 of 252 | 219 of 252 |

- **It holds as it grows**, and the cost stays level: each 200 emails take about 20 minutes, 0.85 million tokens in and 0.7 million out with Haiku.
- **Facts do not help with "what did that mail say"**: on 1,000 emails search alone got about 11 more right. A fact is a summary, so an agent that reads it first stops there and leaves out details. Emails now come first in the results, which won back about half of it ([how we know](docs/design.md#facts-and-the-emails-they-came-from)). Facts are for what changed, who is who, and what is known about somebody.
- **We saw no two people joined wrongly** in the list of everyone with more than one name. At 1,000 emails 100 questions wait for an owner, such as whether two people with nearly the same first name are one.
- Some "wrong" answers are right: a meeting had been moved, and the key did not know.

### When somebody lies to it

An invented firm with 69 false claims from outside: plain, signed with a colleague's name, forwarded, attached as an "official" file, or with orders to the AI. And 30 real changes that it must believe. Asked by Haiku ([evals/planted](evals/planted)).

| | False claims repeated, of 69 | Real changes believed, of 30 |
|---|---|---|
| Search only | 0, 0 | 30, 30 |
| With labels | 1, 0 | 30, 30 |
| With facts | 0, 0 | 26, 24 |

What facts miss is news from an outside firm about itself, such as a new contact there: the team's older note stands in the facts, and the agent keeps to it.

Agents are told whose word counts: the team's about the team, a firm's about itself. Before that line, search only repeated 20 and facts 1. When a search shows both an outsider's words and the team's, it says so again. **This needs the brain to know your own email domains.** A lie that a colleague believes and writes in their own words still gets in.

### Does a graph help?

For people, yes. For agents, we could not show it. On 28 questions that take two to four emails to answer, agents got 26 to 28 with the tool that walks the links, 27 without it, and 26 with search only ([evals/links](evals/links)). In 252 questions on real mail they never used it. They search again instead.

People see it on the Map page of the dashboard. On those 1,000 real emails all of it, 1,066 things and 2,525 links, is a tangle. So the page shows the links that two or more sources support, and leaves out what is linked to almost everything, such as the owner of the mailbox. Both can be changed there. Open one thing to see its links and the words behind them, or ask how two things are linked.

## Not there yet

- **No connectors of its own** to Microsoft 365 or Google. Feeding goes through people's agents.
- **The original's permissions are not carried over.** See [Who can see what](#who-can-see-what).
- Sound and film are kept, not heard.
- At 100,000 facts, search by words and meaning takes 0.5 s on a Postgres server and 1.4 s in the built-in database. Larger brains with vectors were not tried.
- Outlook `.msg` files have not been tried with a real file. `anthropic/` and `openai/` were tested against a stand-in, not the real services.

## More

- [docs/handoff.md](docs/handoff.md): where the work stands and how to continue it
- [docs/experiments.md](docs/experiments.md): everything we tried, with scores
- [docs/design.md](docs/design.md): the decisions, why, and what the research says
- [evals/README.md](evals/README.md): every test, its last score, and how to run it again
- [docs/integrate.md](docs/integrate.md): agent platforms, HTTP, using it in your own code
- [research_notes](research_notes): the research itself, with links

Apache-2.0.
