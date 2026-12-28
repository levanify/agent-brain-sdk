# Research evaluation

[Identity and chronology](IDENTITY.md) · [Earlier results](REPORT.md) · [Research skill](../../plugin/skills/brain-research/SKILL.md) · [Previous evaluation](../review/REPORT.md)

## Use with any compatible harness

The server offers a Markdown guide. The client decides whether to load it and how to reason. No workflow engine, extra tool, model API, embeddings or write privilege is necessary.

| Client feature | How to get the same packaged guide |
|---|---|
| MCP Skills or resources | Read `skill://brain-research/SKILL.md` |
| MCP prompts | List prompts and get `brain-research` with no arguments |
| Tools only | Call `open` with `{"id":"skill://brain-research/SKILL.md"}` |
| Plugin or local skills | Install the [plugin](../../plugin/README.md) or use its [Markdown file](../../plugin/skills/brain-research/SKILL.md) |

Choose a brain when several are available, for example `{"brain":"Investments","id":"skill://brain-research/SKILL.md"}`. The resource and prompt contain no brain data. The special URI is fixed in server code. Approved team skills retain their own IDs. With multiple brains, proprietary team skills remain scoped to the chosen brain. The server never builds this guide from emails or search results. A client can ignore guidance, so access decisions and evidence checks stay in code. Verify client behavior before assuming automatic discovery.

## Reproduce locally

Use Node 22.12 or newer. Run from the repository root with `pnpm install --frozen-lockfile` and leave `AGENT_BRAIN_EMBED` unset. The following check uses a fresh embedded database, synthetic data and a loopback HTTP MCP server.

```bash
node --import tsx evals/intelligence/replay.ts
```

This command is in CI. It rebuilds a fixed **public development example**, verifies the original text of all 18 opened records after normalizing local IDs, remaps citations and checks the submitted answers and calculations. It checks that a previous investigation is still supportable. It cannot establish that a fresh agent would do as well.

### Run a new portfolio review

Choose a fresh label. The default seed is random. Set `REVIEW_SEED` on creation only to reproduce a benchmark across builds. Use distinct seeds by split. The fixture covers 2015–2024 in one fictional fund, with changing names, a CSV attachment, annual votes, drafts, chats, custody statements, risk distribution dates, two analysts and a subsequent correction. The generator varies the names, terms, exceptions, cash values and warning times. Its structure and number of cases are fixed.

```bash
node --import tsx evals/intelligence/run.ts my-trial new dev
node --import tsx evals/intelligence/run.ts my-trial session
```

For a blind review an operator runs the above commands and relays **only** the JSON-lines pipe and the instructions below to an independent reader. Use `new test` on a fresh label for a frozen candidate. Give the reader no shell, filesystem, operator commands, previous transcripts, seed or answer key. The interface limits the verbs on the pipe. It cannot isolate a reader that also owns the host. Use one serial session per run and keep `runs/` private. The operator can instead run `read guide`, `read '{"query":"..."}'`, `read s_ID` and `submit ./answer.json` to work interactively.

The session returns the question and a budget of 32 successful calls including the guide. Send one object per line. Searches support the same conditions as the regular tool. Opens accept one original ID at a time. Tool outputs contain untrusted data. Submission saves the transcript with the response and ends the session.

```json
{"tool":"open","args":{"id":"skill://brain-research/SKILL.md"}}
{"tool":"search","args":{"all":true,"metadataOnly":true,"limit":50}}
{"tool":"open","args":{"id":"s_SOURCE_ID"}}
```

### Reader instructions

Account for all opportunities including declines. Supply one row per alias. Use USD millions. Valid states are `closed`, `passed`, `open` and `disputed`. Use null for unknown receipts and all non-applicable fields, including the five other fields on a declined case. Use `none` for an investment with no waiver. Set `prior` to whether the documented concern first reached the committee before the vote. Cite just the opened source IDs establishing the roster, vote, applicable risk log, applicable statement and any correction for that case. Omit unrelated documents and duplicates. Use whole-document IDs without passage suffixes.

Compute aggregates over settled cases alone. Sum positive approved-plan shortfalls, capital losses on loss-making positions and positive shortfalls on cases with prior notice separately. Rank waived categories by summed positive shortfall. Report all tied leaders, then repeat after removing one largest miss across all settled cases, breaking ties by ascending alias. Compare both analysts by total absolute error, with `tie` allowed. Include a counterexample, uncertainties and a falsifiable recommendation in an 80–5,000 character memo. The following illustrates the format only.

```json
{"tool":"submit","answer":{"cases":[{"code":"Example","state":"closed","capital":5,"plan":10,"cash":4,"waiver":"renewal","prior":true,"cite":["s_EXAMPLE"]}],"settled":1,"shortfall":6,"capitalLoss":1,"priorShortfall":6,"leaders":["renewal"],"excludingLargest":[],"bestForecast":"Lin","memo":"Explain which records support a change, what contradicts it, and what you would measure."}}
```

After submission only the operator runs the comparison. The control searches the entire original question and opens the highest ranked distinct originals within the reader's actual call count. It checks available evidence. No model answer is imputed.

```bash
node --import tsx evals/intelligence/run.ts my-trial control
node --import tsx evals/intelligence/run.ts my-trial grade
d=evals/intelligence/runs/my-trial
node --import tsx evals/intelligence/compare.ts "$d/direct.json" "$d/evidence.json" available
```

Compare two readers or two builds on the same fixture by passing their `answers.json` files to `compare.ts` with `supported exact cited available`. Also compare the seven checks and actual tool costs in `grades.json`. Grade narrative quality separately, preferably by two reviewers who do not know which system produced the answer. Give zero, one or two points each for decision-time evidence, competing explanations, a counterexample, sensitivity and a practical follow-up. Use zero for missing or wrong, one for partial and two for specific, supported reasoning. Resolve disagreements before unblinding. Do not convert an ungraded memo into a pass.

## Check identity and later events

The [identity study](IDENTITY.md) extends the two original topics. Run from the repository root. Use fresh labels and a new download directory. The fetch script checks hashes of the four pinned topics. Leave model and embedding services unset. For PostgreSQL, set `AGENT_BRAIN_TEST_DB` to a disposable server where this account can create databases. With no setting the runner uses embedded Postgres.

```bash
bash evals/scorecard/fetch.sh ever /path/to/ever
bash evals/intelligence/regression.sh /path/to/ever dev local-01
# After freezing the policy
for n in 2 3 4; do
  bash evals/intelligence/regression.sh /path/to/ever test "local-0$n" "$n"
done
node --import tsx evals/intelligence/continuity.ts
OUT=evals/intelligence/runs/local-01/people-fixture.json node --import tsx evals/people.ts fixtures
node --import tsx evals/intelligence/people.ts evals/intelligence/runs/local-01/people-fixture.json
```

Each chat run reports the change against the previous policy on the same queries and the change against the frozen build. The first two topics also have historical direct and guarded baselines. The last two have frozen targeted follow-up scores from this study. These topics are now public development checks. Select new topics for the next independent confirmation.

- `ever.ts` uses loopback MCP. Its optional reader selects a tentative speaker from up to three opened originals. It reads up to eight pages of dated headers for that label, starting two weeks before the strongest turn. A missing lead, tied candidates, incomplete pagination or lack of a qualifying later stretch preserves the previous list. Gaps in the fixture inventory invalidate the run.
- `first` tries the first later stretch after the inferred end. `trace` tries the first one lasting at least three active conversation days. Both keep the top ten and the prior list length. `targeted` replays the same responses with an additional test for language about starting or taking on work. Otherwise it keeps the guarded baseline. The benchmark issues the broader set of requests to measure every variant. A reader using just the targeted policy can skip unnecessary requests. The current and prospective dates are candidates for inspection. These policies live only in the benchmark.
- `audit.ts` reconstructs the protected baseline. `bounds.ts` reopens selected originals on a fresh copy, checks the proposed end and preceding active date, then checks the proposed start and following active date for language from that speaker. Missing cues leave the original guesses unchanged. This is a separate cost and does not change retrieval.
- `events.ts` reads the references after ranking, measures paired changes and checks dates against the annotated group-days. For the indirect questions the date diagnostic requires two English month-day-year dates in the reference answer, both present in the reference list. Inspect `measurable`. The pass/fail gate applies to retrieval. The date estimates and English-language diagnostics are exploratory. Run `compare.ts` directly to compare any two matched policies.
- Keep `private.json`, `bounds.json` and the downloaded data local. Published reports contain aggregates, hashes and normalized per-question scores. Use `bash evals/portfolio/all.sh` with the [portfolio setup](../portfolio/README.md) for the larger regression suite.

## Repeat the original EverMemBench comparison

Use the [data instructions and attribution](../scorecard/README.md#public-data). Download the public corpus outside the repository. The commands above also repeat the original direct and neighboring-day comparisons. To rerun just the two original topics with fresh labels, use the same runner.

```bash
bash evals/intelligence/regression.sh /path/to/ever dev first-build
# For a frozen candidate only
bash evals/intelligence/regression.sh /path/to/ever test confirmation
```

Inspect `runs/LABEL/audit.json`, `direct-change.json` and `guarded-change.json`. The audit compares iteration policies on one build. The change reports compare the same policies across builds. See `private.json` locally to investigate a failed question. The published rows contain hashed question IDs and scores. Hash the question ID as JSON with the scorecard's `hash()` to look up a regression. Keep the raw data and transcripts private.

For manual analysis use `node --import tsx evals/intelligence/explore.ts /path/to/ever dev` and enter a search argument object, a returned ID or `quit`. This console exposes just the search and open tools. The [worked example](REPORT.md#following-the-person) illustrates a follow-up.

## Decide whether to keep a change

1. Specify a primary metric, budget and permitted scope before modifying a reader. Hold the model, data and permissions fixed. Keep raw paired outputs. Use a new label for each trial.
2. Compare complete input fingerprints, protocols, splits, case IDs and scoring fields. Reject invalid input. The paired check resamples groups 2,000 times. The portfolio uses decision years and the chat pilot uses individual questions. Estimates from one fund or one topic are conditional on that fixture.
3. `compare.ts` exits with an error on any reported decline in the primary or explicitly protected metrics, overall or in any slice. Inspect the individual losses, latency, calls, response length and safety tests. A flat result or a lower interval bound of zero or less is inconclusive. A successful command alone means no detected regression. Promotion requires a meaningful gain, confirmation and acceptable cost.
4. Keep a confirmation set out of development. Both published EverMemBench topics have now been examined. Use an untouched topic or independently generated portfolio for future claims. Keep difficult cases as regression tests and record unsuccessful changes in [the experiment log](../../docs/experiments.md).
