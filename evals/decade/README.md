# Brain Intelligence Benchmark v3

[Measured batch reads, firmwide coverage and independent memo review](../institution/RESEARCH.md)

[Results](REPORT.md) · [Evaluation plan](PROTOCOL.md) · [Portable research guide](../../plugin/skills/brain-research/SKILL.md)

Aster Bridge is a self-contained synthetic archive. Five private credit mandates each consider six investments a year for ten years. Every year has a vote, a delivery log, independent estimates, a depositary schedule, final amendments, a staff directory, an operations sign-off and a dispatch transcript. Some schedules arrive as CSV attachments. Each mandate-year has exactly 200 originals including operational mail, chats, competing drafts, lookalikes, notes and meetings. No consumer API keys or real investment data are needed.

Thirty task templates vary over five books. The 150 questions include reconciliations, personnel changes, time boundaries, rates, mistakes, counterexamples, amendments, disputed outcomes, forecasting errors, outlier sensitivity and cross-book comparisons. The brief defines dates, dollar units, exclusions and ties. Every case has a machine-checkable set of fields and required original IDs. Some cases also request judgment. Score that independently with the memo rubric. Running every task with a purpose-built calculator measures access to the right evidence and the correctness of the plumbing. It gives no estimate of general model intelligence.

## Reproduce locally

Run from the SDK root with Node 24 and the project's pnpm. Install dependencies using `pnpm install`. Keep any provider environment variables unset. The benchmark uses a private, local directory by default. For a server, point `DECADE_DB` at an existing disposable PostgreSQL database with pgvector enabled or available. Use the same setting for every command. The scale command has a different setting below.

```sh
node --import tsx evals/decade/init.ts pilot dev
node --import tsx evals/decade/run.ts pilot comparison
node --import tsx evals/decade/init.ts confirmation test
node --import tsx evals/decade/run.ts confirmation frozen
```

Initialization generates a new random firm. Set `DECADE_SEED` to replay an existing archive in a fresh run. Document keys are opaque and stable for the same seed. The brain assigns fresh source IDs, so compare variants on the same loaded fixture. The fingerprints cover material, instructions and prompts. Run and session names must be new. Use one process at a time on an embedded run directory.

The operator owns `evals/decade/runs/LABEL/`. It contains the normalized corpus, the seed and key in `operator.json`, public `questions.json`, possibly the embedded database and each run subdirectory. Never give this directory or the generator to a blind reader. The standard feed path loads all primary originals and attachment parents. The normalized bulk loader from the portfolio suite loads the rest. The suite checks the count, resolvability of every required ID and absence of read gaps.

## Bring an agent

Give an isolated reader just the JSONL stream and optionally the published guide. Pick an ID from `questions.json`. Keep the database and grader under operator control. A process with shell access to the operator's disk is not independently blinded. For example, to pick the first retrospective and start the operator-side bridge, run

```sh
Q=$(node -p "require('./evals/decade/runs/confirmation/questions.json').prompts.find(q=>q.fields.includes('priority')).id")
node --import tsx evals/decade/desk.ts confirmation session "$Q" reader01
```

The first output line gives the brief, one question and the checkpoint budgets. Each input line is a JSON object. The command relays reads through the actual loopback HTTP MCP client. It accepts `search`, `open` and a local `submit`. There is no write tool. Tool arguments follow the SDK. Example messages follow. Substitute real source IDs and the question's fields.

```jsonl
{"tool":"search","args":{"all":true,"metadataOnly":true,"internal":true,"to":"board@aster.example","subject":"Bayfield FY","limit":50}}
{"tool":"open","args":{"id":"s_0123456789abcdef"}}
{"tool":"open","args":{"ids":["s_1000000000000000","s_2000000000000000"]}}
{"tool":"submit","answer":{"values":{},"cite":[],"memo":"Only one year checked. The ranking remains open."}}
```

Submit at or before each of 3, 10, 30 and 100 cumulative reads. The bridge locks each checkpoint before more reads. Repeated submissions without extra reads describe early stopping. Dispatched errors consume budget. Invalid local envelopes are rejected before dispatch. The program saves the transcript, elapsed tool times, sizes, digests and answer after each checkpoint. It closes after the fourth. Grade only after all answers are locked.

```sh
node --import tsx evals/decade/desk.ts confirmation grade "$Q" reader01
```

Use exact field labels, numeric JSON values, booleans and explicit nulls. Omit unverified fields. Multiple copies of a citation are rejected. Attachments need their own IDs. Grade reports separate coverage, fields, exactness, strict citation support, unknowns, invalid IDs and calls. The grade requires opening the designated records. Alternative evidence and prose quality need manual assessment. The bridge is an experiment tool on a trusted operator host. The files are not tamper-proof attestations.

## Compare policies

`run.ts` runs three reproducible, fixture-specific readers over the same prompts. All use the same document interpreter, follow attachments and wait for complete evidence before calculating. The baseline opens board records newest first. Triage reads the same inventory and opens only the relevant issuers. Focus also filters for those senders during enumeration. The issuer mapping is learned from the pilot and specific to this archive. Each trial uses a fresh logical context. Identical requests on the same immutable brain reuse a single real MCP response within the run. Each replay is charged again at the observed cost. There is no cross-question sharing of decisions or answers.

A run writes per-policy trials, a request cache, per-budget paired reports and `summary.json`. Review the matched losses and family deltas before adopting changes. Costs are logical calls, returned text characters and sums of the original request times. Concurrent load and replay make these times unsuitable for latency claims. All three readers are evaluation instruments. None is shipped as an SDK search loop.

## Probe scale

```sh
node --import tsx evals/decade/scale.ts 10000
AGENT_BRAIN_TEST_DB="$DISPOSABLE_PG_URL" node --import tsx evals/decade/scale.ts 1000000 > scale.jsonl
```

The larger sizes require a disposable PostgreSQL server with permission to create a new database. The helper creates one random database, which stays on the server until discarded. Select 10,000, 100,000 or 1,000,000 using the digits only. The program measures each milestone through the requested maximum. It checks exact email counts, chronological order across chat and email, and known keyword hits. It reports database bytes and incremental normalized loading throughput. This fixture is separate from the analytical archive. Results exclude model inference and network round trips to remote services.

## Audit or transfer a run

```sh
node --import tsx evals/decade/audit.ts confirmation frozen > audit.json
node --import tsx evals/decade/review.ts confirmation frozen > working.json
node --import tsx evals/decade/export.ts confirmation
```

The audit checks the corpus fingerprint, replays every saved request offline and compares the resulting trials and per-case grades with the recorded ones. It also packs adjacent opens on the completed focused paths under several hypothetical per-call limits. No deployed tool behavior changes. The working paper reconstructs all five books from captured open replies for the prior-warning prompts. It requires complete coverage on those paths. The export writes a separate `answer-key.json` with required opaque archive keys and a mapping from this run's evidence IDs. It regenerates and verifies the labels before exporting.

The downloadable archive has a public folder and a separate operator folder. The latter includes both completed runs, receipts and checkpoints. To replay a bundled run offline, copy the contents of its public and operator directories into the same new `evals/decade/runs/LABEL/` folder and use the recorded run name (`probe` or `frozen`). There is no live database in the bundle. Generate a fresh fixture for a new online study. To reproduce the same economic events, use the operator seed with `init.ts`. The static confirmation set is now a regression set. Keep the next confirmation firm private until the comparison is frozen.
