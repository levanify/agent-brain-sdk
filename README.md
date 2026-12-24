# Agent Brain

A brain your team feeds on purpose, and any AI agent can ask.

People bring it emails, meetings, documents and notes. It keeps every original word for word, works out the people, companies, projects and links in them, notices when something changes, and answers with sources. It works with Claude, Codex, Antigravity and anything else that speaks MCP. You host it yourself.

**A brain is not a memory.** [Agent Memory](https://github.com/levanify/agent-memory-sdk) builds itself, for one person, from their conversations. A brain belongs to a team or a topic, and holds only what someone chose to give it.

## Try it

You need Node 22.12 or newer and pnpm. The database is built in.

```bash
git clone https://github.com/levanify/agent-brain-sdk.git && cd agent-brain-sdk
```

```bash
pnpm install && pnpm build && npm link
```

```bash
agent-brain init emerging-tech --name "Emerging tech" --as "Your Name" --domain your-company.com
```

```bash
AGENT_BRAIN_LLM=claude/haiku agent-brain serve
```

`claude/haiku` uses the Claude Code sign-in on this computer. See [Models](#models) for others. Open http://127.0.0.1:4747 with the key `init` printed, or feed it a folder:

```bash
agent-brain feed evals/corpus
```

A minute after you stop feeding, it starts organising. `agent-brain tend` does it at once.

## Connect an agent

Give each person their own key, so the brain knows who fed and corrected what:

```bash
agent-brain member add "Arjun Rao" --role editor
```

`agent-brain connect` prints the exact command for Claude Code, Codex, Antigravity and the Claude Agent SDK. The [plugin](plugin) adds two skills, `ask-brain` and `feed-brain`.

An agent gets these tools:

| Tool | What it does | Who |
|---|---|---|
| `search` | Claims with sources, matching passages, and who or what is involved. With no query, an overview. | everyone |
| `open` | One page, original, claim with its history, or skill, in full | everyone |
| `related` | What something is linked to, or how two things are connected | everyone |
| `feed` | Gives the brain originals | editors |
| `feeding_plan` | The person's own feeding rules, what is already there, and what the brain could not answer | editors |
| `correct` | Replaces or strikes out a claim, keeping the old one as history | editors |

## Feed it on a schedule

Each person writes rules in plain words, on the Feeding page or here:

```bash
agent-brain rule add "Vendor mail" --do "Emails and meetings about robotics vendors. Leave out invoices."
```

Then they ask their own agent to "feed the brain", or schedule that in Claude, Codex or whatever they use. The agent reads the rules, looks through the mailbox and files that person already connected, skips what is there, and feeds the rest. The brain never holds anyone's mailbox password. An agent only ever sees the rules of the person it works for.

## What it does with what you feed

- **Claims, not summaries.** Each one is a dated sentence with the exact words it rests on. A claim whose quote is not in the source is dropped.
- **Change.** New facts replace old ones by date, and the old ones stay as history. A change that starts next month takes over next month. Old emails are shown with what has changed since.
- **Trust.** What outsiders write is marked as said by an outsider, and can never overrule what the team wrote. That goes to an owner to settle.
- **Names.** "Kestrel" and "Skylark" become one company once a source says it was renamed. Two people called Daniel Wong with different addresses stay two, and an owner is asked.
- **Its own vocabulary.** It starts with common kinds of things and links. When it keeps needing a new one, it asks an owner.
- **Skills.** When at least three sources by two people over a week show the same way of working, it drafts a skill with every step quoted. Agents get it only after an owner approves.

Owners decide on the Review page. Agents cannot approve anything, so an email cannot talk one into it.

## Who can see what

**Everyone in a brain can read all of it.** The brain does not know who could see the original email. If people should see different things, make another brain.

## Models

| `AGENT_BRAIN_LLM` | Uses |
|---|---|
| `claude/haiku`, `claude/sonnet` | the Claude Code sign-in on the server's computer. For your own use. |
| `anthropic/<model>` | `ANTHROPIC_API_KEY` |
| `openai/<model>` | `OPENAI_API_KEY`, and `OPENAI_BASE_URL` for Azure, Ollama, vLLM and others |
| `command:<program>` | any program that reads a prompt and prints JSON |

Without one, everything is searchable but nothing is organised. `AGENT_BRAIN_EMBED=openai/<model>` adds search by meaning. `AGENT_BRAIN_MONTHLY_TOKENS` sets a limit. `AGENT_BRAIN_CALLS_AT_ONCE` (4) says how many calls to the model run together while organising: more is faster, but above that it more often records one thing twice.

## Host it for a team

```bash
echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)" > .env
```

Add `AGENT_BRAIN_LLM`, its key and `AGENT_BRAIN_ORIGIN=https://brain.your-company.com` to `.env`. Then:

```bash
docker compose up -d
```

```bash
docker compose exec server agent-brain init emerging-tech --name "Emerging tech" --as "Your Name" --domain your-company.com
```

It listens on 127.0.0.1 only. Put a proxy with TLS in front. Back up the `db` volume.

## How well does it work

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

## Not there yet

- **No sign-in with OAuth**, only keys. So ChatGPT's custom connectors cannot use it, and a connector on Claude Team or Enterprise would share one key and lose who did what. Claude Code, Codex, Antigravity and agent SDKs are fine.
- **No connectors of its own** to Microsoft 365 or Google. Feeding goes through people's agents.
- **The original's permissions are not carried over.** See [Who can see what](#who-can-see-what).
- Pictures, scanned PDFs and spreadsheets are not read.
- Outlook `.msg` files have not been tried with a real file. `anthropic/` and `openai/` were tested against a stand-in, not the real services.

## More

- [docs/design.md](docs/design.md): the decisions, why, and what the research says
- [docs/integrate.md](docs/integrate.md): agent platforms, HTTP, using it in your own code
- [research_notes](research_notes): the research itself, with links

Apache-2.0.
