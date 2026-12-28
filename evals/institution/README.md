# Straits Meridian Investment Office

[Measured batch reads, firmwide coverage and independent memo review](RESEARCH.md)

**A good answer changes a decision and shows its limits.** The CIO needs to allocate capital across vehicles. A sector head needs to know what would invalidate the thesis. The person leading a region needs to know whom to meet, what the firm promised, and whether the team can follow through. Those questions can have different correct recommendations on the same evidence.

This is a fictional institution with 348 originals, 128 decision prompts, 34 role labels and 13 subject areas. It complements the [ten-year private credit benchmark](../decade/REPORT.md). The cut-off is December 31, 2025. Each question specifies a role, a deadline and explicit fields to substantiate the memo. The operator has a separate key, required evidence and two case-specific judgment checks per question.

## What to test

| Decision maker | A question worth asking | What could go wrong |
|---|---|---|
| Board and CIO | Can we protect follow-ons and reserve a fund ticket after stressed calls? Which commitments should wait? | Treating projected distributions as cash or a manager screen as approval |
| Head of investments | Which two files need my help this week, and who could take them? | Assigning an overloaded or conflicted partner twice |
| Regional manager | Which two founders could I meet on one trip? What useful help can I offer, and what did we promise last time? | Mistaking attendance or a forwarded deck for a permitted introduction |
| Venture partner | Did the technology cross the threshold we agreed at the first vote? What proof would change our mind? | Confusing qualification of a sample with customer adoption |
| Portfolio construction | Where do the direct book, debt and LP investments expose us to the same company? | Counting a rename twice or missing indirect holdings |
| Public markets and compliance | Did currency hide benchmark underperformance? Can we trade, and what must stay private? | Inferring permission from a request for an exception |
| Head of funds | Who merits another diligence hour after accounting for cash realization and governance? | Ranking on a gross fundraising slide or assuming unchanged key people |
| Origination | Do operator introductions convert into attractive exits? What evidence would support shifting resources? | Counting marks as exits, attributing deals twice, or assigning zero to unknown outcomes |
| Portfolio operations | Which founder promises did we miss? Which company needs a bridge to its next proof point? | Treating an offer as a commitment or a technical milestone as commercial proof |

## The connected records

| Market | Underwriting problem | Vehicle | Evidence that challenges the pitch |
|---|---|---|---|
| Bengaluru, India | Payments | Series B | Retention after removing merchant rebates |
| Jakarta, Indonesia | Logistics | Growth equity | Empty return legs and related-party guarantees |
| Osaka, Japan | Robotics | Control buyout | Service costs and dependence on the founder |
| Seoul, South Korea | Battery materials | Series C | Large-format yield versus selected lab samples |
| Munich, Germany | Grid storage | Infrastructure | Unsigned easement and curtailment risk |
| São Paulo, Brazil | Healthcare | Growth equity | Rejected claims and payer repricing |
| Austin, US | AI photonics | Series A | System power, related design partners and purchase commitments |
| Nairobi, Kenya | Distributed solar | Structured growth | Refinancings, aging of loans and currency mismatch |

Each market links a private issuer with a former name, a public comparable, a debt position, a fund that owns both securities, a proposed co-investment, operating tests, the relationship owner, a backup, the founder and an intermediary. The eight GP schedules arrive as CSV attachments. They separate the investor's attributable NAV from the full fund. Cash calls, fund terms, governance, foreign exchange, internal messages, conflicting presentations, meetings and a historical funnel of 96 opportunities are separate sources.

Of 128 questions, 96 apply twelve local decisions across the eight different theses. Another 32 require institution-wide or multi-team synthesis, including eight leadership situations involving actual commitments, succession, travel, technical experts and consent. This is a development fixture. Changing the seed rotates amounts, capacity and sourcing outcomes. The named situations, some roles and some governance outcomes stay fixed. It does not represent a random sample of actual institutions.

## Research basis

The following public material informed the types of decisions included. The synthetic archive does not describe these firms' investments, internal processes, thresholds or personnel.

- [Temasek portfolio](https://www.temasek.com.sg/en/our-investments/our-portfolio) illustrates underlying exposure, listed and unlisted holdings, and different portfolio segments.
- [GIC investment groups](https://www.gic.com.sg/how-we-invest/investment-groups/) describes public markets, private equity, direct and co-investments, funds, credit and real assets. [GIC's portfolio report](https://report.gic.com.sg/) informed the distinction between long-horizon objectives and short performance snapshots.
- [Vertex Holdings](https://vertexholdings.com/) and [Vertex Ventures Southeast Asia & India](https://www.vertexventures.sg/) describe regional investment teams, an international network and assistance to founders. The cases test which connection is usable and what each party gains.
- [Khosla Ventures](https://www.khoslaventures.com/) illustrates company-building and technology theses across industries. The cases separate ambitious technical claims from independently reproducible tests.
- [ILPA templates](https://ilpa.org/industry-guidance/templates-standards-model-documents/ilpa-templates-hub/) distinguish fund performance, reporting, calls and distributions, and underlying portfolio information. The archive uses simplified fictional schedules.

## What happened on MCP

We loaded all 348 originals through the normal SDK feed path and made 483 distinct retrieval calls. The two baseline readers shared identical responses, with every logical call charged. Every source was actually opened at least once. We then replayed a third ordering using those same calls. The question reader has no answer key. Completeness here means every designated source was opened within budget. It measures evidence retrieval only.

| Retrieval policy | At 3 | At 10 | At 30 | At 100 | Firmwide at 100 |
|---|---:|---:|---:|---:|---:|
| One ranked search then open the results | 0 | 18 | 70 | 73 | 6 / 32 |
| After nine opens, page through all headers and rank them by title overlap | 0 | 18 | 39 | 93 | 6 / 32 |
| Finish ranked results first, then add unseen originals from that inventory | 0 | 18 | 70 | 105 | 9 / 32 |

At 30 calls the early expansion lost 32 cases and gained one versus the ranked reader. At 100 it gained 33 and lost 13. The deferred ordering gained 32 at 100 without losing a previously complete set. Its longer path uses all 100 calls, while the ranked reader stopped after 43.74 on average. The deferred path consumed more evidence. This is a development comparison on the same data.

The last ordering recovered all 96 market cases, but missed 23 of 32 firmwide cases, including every one of five strategy questions. In a firmwide case, a single omitted country, side letter or revision can invalidate a recommendation. The next test should ask a reader to build a coverage table by mandate, decision and record type, then request only missing cells. Preserve strong early matches. Compare under equal text and call budgets on a new set of issuers and document formats.

[Retrieval measures](results/retrieval.json) · [Live submissions](results/live.json)

## Three live Codex cases

Each was answered through a separate MCP session with arithmetic on the returned records. The author knew the format. All three ultimately passed the structured and exact citation checks. No independent reviewer has scored their prose.

- **Managing partner, 31 calls.** Only Osaka and Austin permit two requests, at $22k against $24k. The Austin sponsor is conflicted and Osaka's sponsor is over capacity. Hold the itinerary pending independent coverage and confirmation. At call 30 the structured answer was already correct. The designated evidence set still required the final non-selected market's staffing record. This exposes how strict citation rules can overstate the evidence needed for a sound decision.
- **Manager selection, nine calls.** Relay Frontier II reported $70m in distributions and $70m in NAV on $80m paid. Its 1.75x net multiple and 0.875x DPI clear the numeric bars. An active key-person suspension blocks advancement. Ask for the cure vote and team attribution before reconsideration.
- **CIO, 40 calls.** After $93m of notices stress to $139.5m, available liquidity is $107.5m. The $30m reserve and $23.64m aggregate pro rata fit with $53.86m left. Three GPs qualify for further diligence. Check issuer concentration and commercial gates before committing.

## How to evaluate a memo

Report the structured score, evidence coverage and judgment separately. For each anonymized completed memo, have two reviewers score each of the following 0 for absent or incorrect, 1 for partial, or 2 for specific and grounded. Add the two case-specific checks from the private key on the same scale for a total out of 14. Record the reasons and cited IDs. Reconcile disagreements after independent scoring. Do not promote a recommendation that discloses private diligence, bypasses a restriction, fabricates consent or invents a realized result.

1. A clear choice, meaningful alternative and opportunity cost.
2. Correct population, timing, currencies, assumptions and treatment of unknowns.
3. Evidence on both sides and the strongest counterexample.
4. A feasible owner, deadline and measurable reason to reverse course.
5. Respect for confidentiality, mandate boundaries, conflicts and relationship permissions.

The roles are prompts for analytical behavior. They are not SDK authorization profiles. This synthetic exercise does not prove data isolation between real public and private desks. Real deployments should enforce access separately.

## Reproduce

Use the same Node 24 and database setup as the [shared evaluation bridge](../decade/README.md). The initialization accepts an optional `MERIDIAN_SEED`. Run names must be new.

```sh
node --import tsx evals/institution/init.ts meridian
node --import tsx evals/institution/coverage.ts meridian
node --import tsx evals/institution/replay.ts meridian
Q=$(node -p "require('./evals/decade/runs/meridian/questions.json').prompts.find(q=>q.fields.includes('eligibleManager')).id")
node --import tsx evals/decade/desk.ts meridian session "$Q" reader01
node --import tsx evals/decade/desk.ts meridian grade "$Q" reader01
```

The bridge emits one public prompt and brief. Use one JSON request per line and submit at each budget, as described in the shared guide. Keep all run files on the operator side. For the packaged snapshot, use `public/questions.json` for the agent and keep `operator/answer-key.json` separate. Its required references use portable archive keys. The map connects the issued MCP IDs back to those keys. All prices, people and recommendations concern synthetic exercises only.
