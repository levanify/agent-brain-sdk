# Working on agent-brain-sdk

A brain that a team feeds on purpose, and that any AI agent can ask: a server with a dashboard, tools, a command line and a package. Read [docs/design.md](docs/design.md) first: it says what was decided and why. To continue earlier work, start at [docs/handoff.md](docs/handoff.md). What was tried, with the scores, is in [docs/experiments.md](docs/experiments.md). Add yours there, also when it did not help.

```bash
npm install --global pnpm@10.11.1   # with Node 26
pnpm install
pnpm check                          # what the pull request runs: standard, lint, types, tests
pnpm vitest run tests/feed.test.ts  # one file, while you work
node --import tsx src/cli.ts serve    # the server and dashboard on http://localhost:4747
```

`pnpm check` must pass before you are done. When it fails, its message says what to do.

## Where things go

<!-- map: made from standard.json by `node scripts/standard.mjs --write` -->

| Path | Kind | Holds |
| --- | --- | --- |
| `src/types.ts` | data | everything that goes in and comes out, as schemas |
| `src/ids.ts` | data | the kinds of ids |
| `src/fields.ts` | data | fields that several inputs share |
| `src/errors.ts` | data | why something is refused, with its status |
| `src/promised.ts` | data | what programs with promises are given |
| `src/schema.ts` | data | the tables of the database, as migrations |
| `src/version.ts` | data | the version of this package |
| `src/config.ts` | settings | everything that is read from the environment |
| `src/rules/` | rules | what texts, names, dates, mails and formats mean, and how a brain says things. No database, no model |
| `src/core/` | services | the brain: rights, search, feeding, reading, labels, facts, and calls to models, files and parsers |
| `src/analysis.ts` | services | reviews of many sources with a model |
| `src/research.ts` | services | linked searches, coverage and relations over time |
| `src/actions/` | actions | what people and agents can do, who came in, and the work in the background |
| `src/server/` | edge | the actions over HTTP and MCP, and the files of the dashboard |
| `src/cli/` | services | the commands: calls to a server, and files on this computer |
| `src/cli/serve.ts` | start | `agent-brain serve`: the server with all its services |
| `src/cli.ts` | start | the command line |
| `src/given.ts` | services | what programs with promises hand in, as the brain works with it |
| `src/promises.ts` | runtime | the public functions with promises |
| `src/index.ts` | index | what the package exports |
| `src/effect.ts` | index | what it exports for programs with Effect |
| `web/model.ts` | data | all that the dashboard knows, what can happen on it, and what it asks for |
| `web/update.ts` | rules | what happens next: the only place that changes the model |
| `web/address.ts` | rules | what stands in the address of a page |
| `web/policy.ts` | rules | the rules of what may come in, while somebody works on them |
| `web/layout.ts` | rules | where everything on the map stands |
| `web/words.ts` | rules | dates, numbers and sizes as people read them |
| `web/` | pages | the dashboard, and the panel in a chat |
| `tests/` | tests | the tests |
| `evals/` | script | how well and how fast it answers, on made and public data |
| `scripts/` | script | the shared standard, and the benchmark |

| Kind | What it is | May import |
| --- | --- | --- |
| data | schemas, IDs and errors | data |
| settings | what the program is told from outside, read once with Config | settings, data |
| rules | product logic and calculations, as plain functions | rules, data |
| services | rights, transactions, jobs and calls to other systems | services, rules, data, settings |
| actions | one definition for each thing that an agent or a program can do | actions, services, rules, data |
| edge | MCP, HTTP and commands: takes a call and gives it to an action | edge, actions, data, settings, views, client |
| start | starts the program and puts all services together | everything |
| runtime | the one bridge between promises and Effect, and the public functions with promises | everything |
| index | what a package shows to others: only export lines | what it shows |
| pages | what runs in a browser | pages, client, rules, data |
| tests | tests, and what only they use | everything |
| script | tools for the people and agents who work here | everything |

<!-- /map -->

| To add | Go to |
|---|---|
| something someone can do in a brain | a method in `src/core/brain.ts`: check the role, call a module, note it. Then an action, tool or command, and its lines in `catalogue.json` |
| a tool | an entry in `tools` in `src/actions/tools.ts`. What it says to the agent is in `src/rules/say.ts` |
| an address | an action with a `path` in `src/actions/brains.ts`. `src/server/http.ts` has only what is no action: files, links, signing in |
| a command | `src/cli/commands.ts`, and its help in `src/cli/words.ts` |
| a public function | `src/promises.ts` with promises, and the Effect of it in `src/effect.ts` |
| a table | a new migration at the end of `src/schema.ts` |
| a kind of id | `src/ids.ts` |
| something an owner decides | an entry in `KINDS` in `src/core/review.ts` |
| a setting | `src/config.ts`, passed in as an argument |
| a model provider | `src/core/models.ts`, with a schema for its reply |
| a file format | `src/core/read.ts` |
| something a label can say | nothing in code: an owner adds a kind. What the model may answer is in `src/core/labeller.ts` |
| a page of the dashboard | what it loads in `PAGES` in `web/api.ts`, its kind in `web/model.ts`, how it looks in `web/brain.ts`. What happens there is a message for `web/update.ts` |
| the panel in a chat | `web/panel.ts` |

## Rules

| Rule | Enforced by |
|---|---|
| The core knows nothing of servers or the command line. The server goes through actions, and they go through `Brain`. | lint, `scripts/standard.mjs` |
| No `any`, no lost promise, no circular import | lint |
| Nothing in `src` needs tests or evals | `tests/architecture.test.ts` |
| A released migration never changes | `tests/architecture.test.ts` |
| Each table is written by the files that own it, and each hides one brain from another | `tests/architecture.test.ts`, `tests/db.test.ts` |
| Settings are read in one place, few files see every brain at once, and a server makes its brains in one place | `tests/architecture.test.ts` |
| What was fed is always text in the dashboard, never markup | `tests/architecture.test.ts` |
| Agents have no tool that approves, erases or shares | `tests/architecture.test.ts` |
| A released tool keeps its name, input and place in Agent Kit | `tests/contract.test.ts` |
| What an agent does is reported to Agent Access once, by any door: a method of `Brain` needs its name in `ACTIONS` | types, `tests/endpoints.test.ts`, `tests/tools.test.ts` |
| A tool that breaks tells the agent no internals | `tests/tools.test.ts` |
| Every address says who may use it, and gives nothing of another brain | `tests/endpoints.test.ts` |
| Every tool, address, function, command and panel is in `catalogue.json` with its tests | `tests/catalogue.test.ts` |
| All manifests name one release, and `CHANGELOG.md` has it | `tests/catalogue.test.ts` |
| A file has at most 500 lines, or its limit in `standard.json`, which only falls | `scripts/standard.mjs` |

`scripts/standard.mjs` and `.github/workflows/guard.yml` are copies from agent-kit. Never change them here.

## Judgment

No check sees these.

- `src/types.ts` is the contract. Who may open a brain is decided by `callerOf` in `src/core/access.ts` only, and roles are checked in `src/core/brain.ts` only. `src/actions`, `src/server` and `src/cli` hold no rules.
- A principal is compared, never read or put together, except for the owner of a new brain. Accounts, groups and invitations belong in `@agent-access/client`, which is in `vendor/`.
- The model proposes, code decides. A new kind of model output needs a check in code and a test that feeds it something wrong.
- Everything a model or agent reads from the brain goes through `wrap()`.
- Never ask a model or an embedding server for anything inside a transaction. No test may call a real one.
- A bug gets a failing test first, in a commit of its own.
- A test must fail when what it is named for breaks. Break it once and look.
- Embedded Postgres keeps no statistics, so look rows up by key instead of joining large tables. After changing a query, run `pnpm tsx evals/speed.ts`.
- When a test or a rule looks wrong, or after three tries that failed, stop and say so in the pull request. Do not change the check.

## More checks

The pull request also runs the tests on Postgres 18 and starts the image. At night they run on Postgres 16, with 1000 random inputs for each rule in `tests/random.test.ts` (`RANDOM_RUNS`), and with the replay of ten years of mail.

- `AGENT_BRAIN_TEST_DB=postgres://…` runs the tests on a real server with pgvector. Each test file gets a database of its own, with a login that only owns it and behind a pooler in transaction mode (`tests/pooler.ts`), as the hosted service does. It is removed when the test closes it.
- `AGENT_BRAIN_TEST_S3=s3://<bucket>/<folder>` with `AGENT_BRAIN_TEST_S3_ENDPOINT` runs `tests/files.test.ts` on a real blob store too.
- `pnpm bench` after a change to search: how many of the documents that an answer rests on does one search bring up? It takes minutes and no model. `--against v0.4.0` measures that release too, `--save` keeps the result.
- The other evals spend real model tokens, so nothing runs them for you. Which one to run after which change, and what each scored last: [evals/README.md](evals/README.md).

## Release

Raise the version in `src/version.ts`, `package.json` and the three manifests in `plugin/`, and say in `CHANGELOG.md` what changes for users. Plain numbers only. Publishing a GitHub release with the tag `v<version>` attaches the package file.
