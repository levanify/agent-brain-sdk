# Working on agent-brain-sdk

Read [docs/design.md](docs/design.md) first: it says what was decided and why.

- `src/types.ts` is the contract. `src/core/brain.ts` is the only way in, and the only place roles are checked. `src/server` and `src/cli.ts` hold no rules.
- The model proposes, code decides. A new kind of model output needs a check in code and a test that feeds it something wrong.
- Everything a model or agent reads from the brain goes through `wrap()`. Approving is never an MCP tool.
- Work inside a brain goes through `db.inBrain`, never `db.admin`.
- Embedded Postgres keeps no statistics, so look rows up by key instead of joining large tables. After changing a query, run `pnpm tsx evals/speed.ts`.
- `web/` is plain JavaScript with no build step. Use `h()`, never `innerHTML`.

```bash
pnpm typecheck && pnpm test
```

```bash
AGENT_BRAIN_TEST_DB=postgres://postgres:check@127.0.0.1:5432/postgres pnpm test
```

The second line runs the same tests on a real server with pgvector. It makes a database per test file and leaves it there.

`evals/ask.ts` spends real model tokens. Run it after changing search, the organiser's prompt or the tools.
