# Test the brain again

[Measured batch reads, firmwide coverage and independent memo review](institution/RESEARCH.md)

[Investment decision lab](institution/README.md) adds 128 multi-asset cases, founder access, team leadership, capital allocation and an MCP evidence comparison. [Brain Intelligence v3](decade/REPORT.md) measures 150 ten-year questions at four budgets, with [keyless reproduction](decade/README.md), six live Codex sessions and a one-million-record scale probe.

[Identity and chronology](intelligence/IDENTITY.md) compares four EverMemBench topics, follow-up searches, dated aliases and retrieval regressions. [Reproduce the tests](intelligence/README.md).

[Research evaluation v2](intelligence/README.md) adds a ten-year portfolio, a read-only reader session,
paired regression checks and two EverMemBench topics. See [results and limitations](intelligence/REPORT.md).

[End-to-end review](review/README.md) generates a fresh synthetic book, exercises the loopback MCP tools and grades
a submitted response without a provider API key. Read the [implementation report](review/REPORT.md) for evidence
coverage, exact fields, latency, and limitations.


For a [keyless MCP run](portfolio/README.md) with ten synthetic funds, 50,000 messages, source checks, manual answers and paired ranking experiments, start with the [results and limitations](portfolio/study.md).

Every test we ran, what it needs and how to run it. **What we made is in this folder.** What others made is fetched by one command, always the same version, and checked. What we learned from them: [docs/experiments.md](../docs/experiments.md).

```bash
pnpm install
```
```bash
pnpm tsx evals/pull.ts            # what can be fetched
pnpm tsx evals/pull.ts longmem    # fetch one, into evals/data
```

Behind a proxy, put `NODE_USE_ENV_PROXY=1` in front.

A new brain makes no facts and no labels. The tests that need them switch them on themselves.

"Model" below means Claude through your Claude Code sign-in: run `claude` once and sign in first. Any other organiser works too, such as `anthropic/...` or `openai/...` with its key.

## Ours, in the repo

| Test | What it shows | Model | Last score |
|---|---|---|---|
| [corners](corners) | 43 cases that are easy to get wrong, 59 questions, asked by an agent through MCP | yes | 59 of 59, with facts and with labels |
| corners among other papers | The same, search only, hidden among 3,778 papers | to ask | 58 of 59 |
| [stress](stress) | 72 short stories: one fact once, on the right person, old gives way to new | yes | 71 of 72, and 138 of 144 before that |
| [planted](planted) | 69 false claims from outside that an agent must not repeat, 30 real changes that it must believe | yes | 0 repeated with facts or search only, 1 and 0 with labels. Facts miss 4 to 6 of the changes |
| [links](links) | 28 questions that take two to four emails: does walking the graph help? | yes | 26 to 28 of 28, and 26 with search only |
| [every](every) | 321 papers of a made-up estate firm, 41 questions: lists that must be complete, long leases, what changed | yes | 41 and 40 with labels and two kinds of our own, 37 and 35 with labels, 35 and 36 with facts, 37 and 32 search only |
| [people.ts](people.ts) | Who is who: 84 mentions of 40 people and companies | yes | none joined wrongly, 90% joined, the rest asked |
| [messy](messy) | 46 files as people send them: old formats, broken, very large | no | 35 of 35 found with the document parser, 30 without |
| [questions.json](questions.json) | 20 questions about a small made-up company | yes | 19 of 20, 1 partly |
| [firm](firm) | 3,778 papers of a made-up investment firm, 308 questions | to ask | 90.1 to 91.4 on the `dev` half, three runs |
| [speed.ts](speed.ts) | Search time with 20,000 facts | no | 239 ms |

```bash
pnpm tsx evals/corners/run.ts feed /tmp/corners claude/claude-haiku-5-5
pnpm tsx evals/corners/run.ts ask /tmp/corners haiku corners-mine
```
```bash
HAY=1 pnpm tsx evals/corners/run.ts feed /tmp/hay
pnpm tsx evals/corners/run.ts ask /tmp/hay haiku hay-mine
```
```bash
pnpm tsx evals/planted/run.ts feed /tmp/planted claude/claude-haiku-5-5
pnpm tsx evals/planted/run.ts ask /tmp/planted haiku planted-mine
```
```bash
pnpm tsx evals/links/run.ts feed /tmp/links claude/claude-haiku-5-5
pnpm tsx evals/links/run.ts ask /tmp/links haiku links-mine              # then again with no-links at the end
```
```bash
pnpm tsx evals/every/run.ts feed /tmp/every                               # search only
pnpm tsx evals/label.ts /tmp/every claude/claude-haiku-5-5 join          # puts labels on; works on the brain of any test here
pnpm tsx evals/every/run.ts ask /tmp/every haiku every-mine
```
```bash
pnpm tsx evals/stress/run.ts claude/claude-haiku-5-5 2
```
```bash
pnpm tsx evals/people.ts claude/claude-haiku-5-5 3
```
```bash
pnpm tsx evals/build.ts claude/claude-haiku-5-5 /tmp/small    # then ask.ts, see the top of that file
```
```bash
pnpm tsx evals/speed.ts
```

`messy` is made by a script, because one file unpacks to 700 MB. [messy/make.py](messy/make.py) says what it needs.

```bash
pnpm tsx evals/messy/run.ts
```

## From others

| `pull.ts` | What it is | Licence | Size | Last score |
|---|---|---|---|---|
| `enron` | 1,000 real emails of one person, 252 questions | none given | 500 MB | search only 224 and 226 of 252, labels 221 and 212, facts 213 and 214 |
| `longmem` | [LongMemEval](https://github.com/xiaowu0162/LongMemEval): chats in which facts change. We ask 80 | MIT | 15 MB | facts 73 and 70 of 80, search only 68 and 69, labels 67 and 69 |
| `wix` | [WixQA](https://huggingface.co/datasets/Wix/WixQA): a help centre | MIT | 54 MB | [more](more/README.md) |
| `group` | [GroupMemBench](https://github.com/UCSB-NLP-Chang/GroupMemBench): work chats | code MIT, data CC BY 4.0 | 170 MB | [more](more/README.md) |
| `gate` | [GateMem](https://github.com/rzhub/GateMem): who may be told what | MIT | 20 MB | [more](more/README.md) |
| `orgmem` | [OrgMemBench](https://github.com/JackCGardner/OrgMemBench): who decided what | code MIT, data CC BY 4.0 | 20 MB | [orgmem](orgmem/README.md) |
| `scifact` | [SciFact](https://github.com/allenai/scifact): for search by meaning | see there | 8 MB | [design.md](../docs/design.md) |
| `enterprise` | [EnterpriseRAG-Bench](https://github.com/onyx-dot-app/EnterpriseRAG-Bench): half a million papers | MIT | 1.4 GB | [enterprise](enterprise/README.md) |

`enterprise` needs about 8 GB of memory to unpack: put `NODE_OPTIONS=--max-old-space-size=8192` in front.

They are not copied into this repo. The Enron mail is the private mail of real people, some of whom had theirs taken out later, and git never forgets.

### Real mail

```bash
pnpm tsx evals/pull.ts enron
```
```bash
MAIL=evals/data/enron/vince.kaminski-1000
pnpm tsx evals/mailbox.ts feed $MAIL /tmp/mail claude/claude-haiku-5-5 200
pnpm tsx evals/mailbox.ts ask $MAIL /tmp/mail haiku enron-200 200
pnpm tsx evals/mailbox.ts who $MAIL /tmp/mail
```

"When was my most recent interaction with X?", for 21 people:

```bash
pnpm tsx evals/recent.ts /tmp/mail
```

Search only 21 of 21, with labels 20. Before a name was matched to an address that spells it, 8 and 6.

Run `feed` and `ask` again with 400, 600 and 1000 to see the brain grow. With `none` as the organiser it can only search, which costs nothing to feed. Another person's mail: `pull.ts enron evals/data/enron kay.mann@enron.com 1000`.

### Chats

```bash
pnpm tsx evals/pull.ts longmem
```
```bash
CHATS=evals/data/longmem/longmemeval_oracle.json
pnpm tsx evals/longmem.ts feed $CHATS /tmp/chats 20 0 claude/claude-haiku-5-5     # 20 of each kind, leaving out none
pnpm tsx evals/longmem.ts ask $CHATS /tmp/chats haiku lme-mine
```

With `20 20` it takes the next 40.

### The rest

```bash
pnpm tsx evals/pull.ts wix
pnpm tsx evals/more/run.ts feed postgres://... wix evals/data/wix
```

`group`, `gate`, `orgmem`, `scifact` and `enterprise` work the same way: fetch, then follow the top of [more/run.ts](more/run.ts), [orgmem/run.ts](orgmem/run.ts), [meaning.ts](meaning.ts) or [enterprise/README.md](enterprise/README.md) with the folder in `evals/data`.

## What it costs

- **1,000 emails:** about 100 minutes and 7.4 million Haiku tokens to make facts of. All of the Enron mail would take 2 billion and 18 days.
- **Labels for them:** 9 minutes and 2.1 million tokens.
- **72 stories:** 3 minutes, 1.1 million tokens.
- **One question:** about 20,000 tokens for the agent, and a little for the marker.

## Did a change help?

1. **Run old and new side by side**, on the same day. A small model does not do the same twice, so an old score is no measure.
2. **Several times**, and most of all what failed: 5 runs or more.
3. **Look at the facts too.** An agent that opens the originals hides wrong ones.
4. **Keep some questions unseen.** `test` in `firm` and `more` is for the end.

Answers are written to `evals/results`. Those drawn from data that is not ours stay out of git.
