# Can an agent learn from the whole deal book?

[Findings and limitations](study.md) · [Submitted fund memos](results/funds.json) · [Other manual answers](results/review.json) · [Retrieval results](results/comparisons.json)

This is a local evaluation client. It starts the SDK's HTTP MCP server on loopback, connects with a scoped bearer token, lists its tools and records real `search` and `open` calls. The reader has no SQL or ledger input. Keep the local run directory private. The benchmark author, builder and grader can see the answer key, so use another reader and a new seed for a blind test.

## Run without API keys

From the repo root with Node 22.12+ and `pnpm install`. A new name protects old transcripts. The default is an embedded database. For the large collection set `PORTFOLIO_DB` to a **disposable** PostgreSQL database with pgvector. The fixture loader creates brains, inserts normalized rows and collects statistics. It must never point at a production database.

```bash
export FIRM_RUN="review-$(date +%s)"
unset AGENT_BRAIN_EMBED AGENT_BRAIN_LLM AGENT_BRAIN_LABEL AGENT_DOC_PARSER_URL AGENT_DOC_PARSER_KEY
P=evals/portfolio
node --import tsx "$P/build.ts" smoke   # or full for 10 funds
node --import tsx "$P/export.ts"
node --import tsx "$P/pairs.ts" dev
node --import tsx "$P/run.ts" show scoped0
node --import tsx "$P/inspect.ts" scoped0
```

For the published full dataset, set `FIRM_SEED=4169131ee2e4511a036f30a69afe0bde` in the environment before building. Otherwise the builder draws a new seed. The export checks the SHA-256 of uncompressed JSONL against the build manifest. It writes `corpus.jsonl.gz` in ingestion order and separate `questions.json` under `evals/portfolio/runs/$FIRM_RUN`. Payroll controls are in a separate brain and excluded from the export. The seed permits regeneration of both answers and controls. Do not give it to a blind reader.

### What to answer

Use `show` to hand the reader the question and opened records. The optional `inspect` calculator joins the four **opened** CSV tables by project and company. It rejects missing records and duplicate keys. It understands just these simple unquoted tables. It never reads the generated ledger. The reader must decide which exposures repeat, test the outlier, challenge the blanket ban, count exceptions, state limits, and propose a decision and a way to test it.

Save the answer as JSON in the shape of [the schema](questions.ts). Use one object for each of the eight groups, each with `group`, ordered `values` and `cite` (one-based positions among **opens**). Add a top-level `memo`. Missing information is `"unknown"`. Submit before inspecting scores.

```bash
node --import tsx "$P/run.ts" submit scoped0 Codex < my-answer.json
node --import tsx "$P/run.ts" grade scoped0
node --import tsx "$P/run.ts" coverage one0
node --import tsx "$P/pairs.ts" test
```

Repeat `show`, `inspect` and `submit` for each remaining scoped trial. Smoke has indices 0 and 1. Full uses 0–4 to develop and 5–9 to confirm. Use a new seed after revising the method. The following checks run on the same database.

```bash
node --import tsx "$P/ablation.ts"    # infer scope from two agreeing signed headers
node --import tsx "$P/control.ts"     # two additional non-metadata controls
node --import tsx "$P/privacy.ts"     # private IDs and positive controls
node --import tsx "$P/report.ts" > "$P/runs/$FIRM_RUN/grades.json"
```

`report.ts` expects answers only for the scoped trials. It checks the prompt hash and six-call cap. The grade counts exact fields separately from findings with complete citations. The written memo is for review. A complete citation set can still contain irrelevant extras. Do not treat a grade as independent verification of the argument.

To try a different strategy, submit a JSON array of up to eight calls under a fresh label. Reuse the result IDs in a new request. Record the cumulative cost of exploratory turns separately. The fixed six-call experiments use `pairs.ts`.

```bash
printf '%s' '[{"tool":"search","args":{"subject":"Larkspur","limit":5,"all":true,"metadataOnly":true}}]' |
  node --import tsx "$P/run.ts" read explore 0 interactive
```

Optional `run.ts model LABEL SPEC` uses an explicitly configured organiser to read the same frozen packet. It can incur charges. No provider is needed for the manual path or the comparisons below.

## Compare the suites

Fetch `wix enron orgmem longmem gate group` with [pull.ts](../README.md), one name at a time. Keep the data local. Prepare a data directory with `multi/`, `ever/` and `beir/scifact/` per the [scorecard](../scorecard/README.md#public-data), `hay0.json` through `hay9.json` from [SummHay](../synthesis/README.md), and `enterprise/{pilot,refs,questions}.jsonl` from the [small loader check](../enterprise/README.md#small-loader-check). The original Firm text files are in the repository.

```bash
export FIRM_RUN="comparisons-$(date +%s)"
bash evals/portfolio/all.sh "$DATA"
```

The script reuses the normalized Firm and GroupMemBench/GateMem snapshots in their ignored runs directories. Move those snapshots aside if their inputs change. For one collection, use a fresh label and run only the relevant command, for example

```bash
export FIRM_RUN="handoff-$(date +%s)"
POLICY_DEPTH=5 POLICY_LABEL=check node --import tsx evals/portfolio/measure.ts "$DATA" handoffs handoffs-test
```

Each comparison saves local rankings, request and result hashes, call timings, input fingerprint and scores. The source diagnostics run the People emails and all Stress rounds without claiming the organiser produced a correct graph. Full raw diagnostic responses stay local. Only share aggregate statistics. In particular, do not publish real mail. A changed policy needs a new run. Evaluate each arm on the **same initial response**. Tie ordering can differ between fresh databases.

For the manual audits, the diagnostic brains must still exist. Examples from this run follow.

```bash
node --import tsx evals/portfolio/inventory.ts links-0 links
node --import tsx evals/portfolio/inventory.ts every-0 every-email email
node --import tsx evals/portfolio/inventory.ts every-0 every-document document
node --import tsx evals/portfolio/followup.ts corners-0 Loadwise TMS
node --import tsx evals/portfolio/long-read.ts
node --import tsx evals/portfolio/long-read.ts rest
```

`followup.ts` also accepts `within=SOURCE_ID` for a section listing and `SOURCE_ID#N` to open a section. `long-read.ts` opens the retrieved chat sessions for every fifth question, or the other questions with `rest`. The manually written replies do not regenerate automatically. The first 16 LongMemEval answers and remaining 64 are listed together in question order.

For the companion measurements, run `node --import tsx evals/speed.ts` and `node --import tsx evals/messy/run.ts` after [making the file fixtures](../messy/make.py). Repeat the [Meridian commands](../synthesis/README.md) on both splits with one, plan, scan and full. Use a new output label each time. For the recorded PostgreSQL runs we pointed `AGENT_BRAIN_TEST_DB` at the disposable cluster. The speed test defaults to embedded PostgreSQL.
