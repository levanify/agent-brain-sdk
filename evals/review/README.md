# Reviewing a new investment book through MCP

Use this for reader quality, alongside the [larger portfolio study](../portfolio/README.md) for scale and [Handoffs](../scorecard/README.md) for linked records. No API key or hosted judge is used. The controller, votes, deals and companies are fictional. A seed randomizes deals, aliases, row order, forecasts, cheques and proceeds. The messages, note styles, exception categories and traps come from a fixed generator.

The builder writes a private key file in the ignored run directory. Hand a reader only the question, response format and MCP client. For independent blind testing, use a different reader with no filesystem access to the builder. The reader for the included run also wrote the generator and saw the prior portfolio experiment, so treat this as a development result.

## Reproduce

From the repository root using a fresh run label. Use the default embedded database or set PORTFOLIO_DB to a disposable PostgreSQL database with pgvector. Each invocation must use the same directory and database. Keep runs private.

```bash
export FIRM_RUN="review-$(date +%s)"
review() { node --import tsx evals/review/run.ts "$@"; }
review new
review search '{"query":"your terms"}'
review open s_ID
review submit ./answer.json
review grade
review control
review coverage
node --import tsx evals/review/links.ts
```

The reader uses only the normal search and open tools over the loopback MCP server. Calls are recorded in order. Search accepts one or more JSON argument objects. Open accepts one or more original IDs. Use up to 16 calls. Submit once before grading. Submission saves a copy of the calls seen at that point, closes the search and open commands, and leaves the control in a separate transcript. Use the harness serially with only one reader per run. It does not protect against an evaluator with direct filesystem access. A fresh run randomizes the data. The saved [transcript](results/transcript.json) and [response](results/answer.json) let you audit the exact included experiment without regenerating it.

### Response format

Use one row per investment, USD millions. Supply `code`, `capital`, `plan`, `cash` (null when unknown), `state` (closed, disputed or open), `exception` and `cite` (array of opened source IDs). Report the sum of positive misses, losses below invested capital on loss-making positions, and the signed sum of plan less receipts. Include only resolved cash outcomes in those calculations. Rank the waived categories by total positive misses. Give all tied leaders. Repeat after removing one largest miss, breaking ties by ascending code.

```json
{
  "cases": [
    { "code": "Example", "capital": 10, "plan": 20, "cash": 8, "state": "closed",
      "exception": "retention", "cite": ["s_ID"] }
  ],
  "shortfall": 12, "capitalLoss": 2, "netMiss": 12,
  "leader": ["retention"], "excludingLargest": [],
  "memo": "Give a recommendation, a counterexample, uncertainties and a way to check it."
}
```

The grader checks each value, whether cited documents were opened and cover all required sources, and five aggregate results. It rejects invented cases and duplicates. It cannot judge the recommendation or whether a reader understood the evidence. The control takes the original question and opens up to eight unique top-ranked results. It measures the availability of complete evidence, without scoring a hypothetical answer. The linked-record experiment uses a separate SDK callback. Its name and code patterns are heuristics specific to the test.

## Run the scale comparison

Build a full [portfolio database](../portfolio/README.md) first. Pass a path to a trusted earlier SDK entry module from a separate checkout and the number of samples. The runner opens the same migrated database for both, alternates execution order and fails on changed ordered IDs or totals. It measures SDK latency after a warm-up. It excludes client startup and costs of generation. Use a separate machine and more samples for capacity planning.

```bash
node --import tsx evals/portfolio/scale.ts /path/to/previous/src/index.ts 12
node --import tsx evals/portfolio/scale.ts /path/to/previous/src/index.ts 100 keyword
node --import tsx evals/portfolio/pairs.ts dev
node --import tsx evals/portfolio/pairs.ts test
node --import tsx evals/portfolio/ablation.ts
node --import tsx evals/portfolio/privacy.ts
```

To audit a historical reader without new model calls, set FIRM_SEED to the prior seed **before** building and use a fresh FIRM_RUN. Run the pair collection and then `node --import tsx evals/portfolio/replay.ts PRIOR_LABEL`. It checks the old submission hash, fixture fingerprint, question and every opened text in order after normalizing local source IDs. It refuses to transfer an answer to changed evidence. Run `node --import tsx evals/portfolio/report.ts` for the combined results. This is a replay, never a new model answer.

## Compare a new search build

Use the [suite instructions](../portfolio/README.md#compare-the-suites) to run the adapted comparisons. Compare the aggregate to a fixed reference. Both files need matching input fingerprints, question counts, document counts and suite depths. This checks the direct search prior to any optional reader policy.

```bash
node --import tsx evals/review/compare.ts evals/review/results/suites.json \
  "evals/portfolio/runs/$FIRM_RUN/results.json" --fail-on-drop
```

A drop in a displayed percentage returns code 1 with this flag. Omit it for exploratory runs. Investigate each decrease with the paired question data under the private run directory. A single changed position at a tie can move a small suite. This check cannot establish significance or assess generated advice. The new portfolio generator uses different evidence with each seed, so its scores belong in a separate review.
