# Working on agent-brain-sdk

Read [docs/design.md](docs/design.md) first: it says what was decided and why.

To continue the work, start at [docs/handoff.md](docs/handoff.md): where it stands, what is undecided, what to do next. What was tried already, with the scores, is in [docs/experiments.md](docs/experiments.md). Add yours there, also when it did not help.

```bash
pnpm typecheck && pnpm lint && pnpm test
```

All three must pass. When one fails, its message says what to do. Do not silence it.

## Where things go

| To add | Go to |
|---|---|
| something someone can do in a brain | a method in `src/core/brain.ts`: check the role, call a module, note it. Then a route, tool or command. |
| a table | a new migration at the end of `src/core/schema.ts`, never a change to a released one |
| a kind of id | `src/ids.ts` |
| something an owner decides | an entry in `KINDS` in `src/core/review.ts` |
| a setting | `src/config.ts`, passed in as an argument |
| a model provider | `src/core/models.ts`, with a zod schema for its reply |
| a file format | `src/core/read.ts` |
| something a label can say | nothing in code: an owner adds a kind. What the model may answer is in `src/core/labeller.ts` |

## Rules a check cannot see

- `src/types.ts` is the contract. Who may open a brain is decided by `callerOf` in `src/core/access.ts` only, and roles are checked in `src/core/brain.ts` only. `src/server` and `src/cli.ts` hold no rules.
- A principal is compared, never read or put together, except for the owner of a new brain. Accounts, groups and invitations belong in `@agent-access/client`, which is in `vendor/` until it is published.
- The model proposes, code decides. A new kind of model output needs a check in code and a test that feeds it something wrong.
- Everything a model or agent reads from the brain goes through `wrap()`.
- Never ask a model or an embedding server for anything inside a transaction.
- A bug gets a failing test first.
- Embedded Postgres keeps no statistics, so look rows up by key instead of joining large tables. After changing a query, run `pnpm tsx evals/speed.ts`.
- `web/` is plain JavaScript with no build step.

## More checks

```bash
AGENT_BRAIN_TEST_DB=postgres://postgres:check@127.0.0.1:5432/postgres pnpm test
```

Runs the same tests on a real server with pgvector. It makes a database per test file and leaves it there.

`AGENT_BRAIN_TEST_S3=s3://<bucket>/<folder>` with `AGENT_BRAIN_TEST_S3_ENDPOINT` runs `tests/files.test.ts` on a real blob store too.

These spend real model tokens. How to run each and what it scored last: [evals/README.md](evals/README.md).

- `evals/ask.ts`: after changing search, the organiser's prompt or the tools.
- `evals/corners/run.ts`: after changing how files are read, the organiser's prompt or the tools. Hard cases with known answers, asked by a small model through the MCP server. Look at the claims too: an agent that opens the originals hides wrong ones.
- `evals/mailbox.ts` and `evals/longmem.ts`: after larger changes to the organiser. A real mailbox that grows, and chats in which facts change. Their data is not ours, so neither it nor the answers are kept here.
- `evals/stress/run.ts <model> [runs]`: after changing how facts are kept, joined or replaced. 72 short stories, checked by code.
- `evals/people.ts <model> [runs]`: after changing `src/core/entities.ts` or what the prompt says about people. No joined pair may be wrong.
