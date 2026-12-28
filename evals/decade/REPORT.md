# Brain Intelligence Benchmark v3

[Measured batch reads, firmwide coverage and independent memo review](../institution/RESEARCH.md)

**Use the inventory to select original records before opening them.** In the new firm, this raised the number of fully supported structured answers at 30 calls from 71 to 105 out of 150. Filtering on verified senders cut the average returned text a further 46% at that budget. It did not improve the answer count at 30 calls. Keep these choices in the [portable research guide](../../plugin/skills/brain-research/SKILL.md).

The next experiment should test opening several named originals together. At the 30-call checkpoint, even the best reader could not verify 45 questions because each required at least 30 originals plus discovery. Test a small batch with provenance, a text limit and per-item errors before considering more ranking changes.

[Read the investment committee memo](MEMO.md) · [Protocol](PROTOCOL.md) · [Reproduce](README.md)

## What the numbers measure

Two separately seeded Aster Bridge archives each contain 10,000 synthetic originals from 2015–24. The pilot established how the records were routed. The second firm used new events, amounts, dates, noise and opaque IDs. It uses the same templates. A run is 150 questions, 30 templates across five books. Four cumulative checkpoints show what extra calls bought. There are six kinds of question, ranging from a single approval to a two-book, 80-original investigation.

Two separate exercises used the SDK's actual HTTP MCP server. A purpose-built calculator took three retrieval strategies through every question. Separately, Codex conducted six live investigations using the public brief, MCP reads and arithmetic on returned evidence. I wrote the fixture and knew its format. Neither exercise is an independent estimate of general agent reasoning. There were no paid provider calls.

A structured pass requires every requested field correct and all and only the designated originals opened and cited. An attachment holding the data must itself be opened. Missing fields, an invented value for an unknown or a plausible number supported by an unread document fail. This is intentionally strict. Prose, alternative explanations and investment judgment require separate review. A structured pass can accompany a poor memo.

## Retrieval experiment

Each reader starts from the same scoped internal board inventory and uses the same interpreter for the signed records. Date order opens the newest records first. Header selection skips unrelated issuers. Sender filtering also narrows the inventory to the verified mailboxes from the pilot. All follow attachments and withhold structured conclusions until the records needed for that question are complete.

| Calls available | Date order | Header selection | Sender filter | Best possible with one discovery call | Evidence found with sender filter |
|---:|---:|---:|---:|---:|---:|
| 3 | 0 | 20 | 20 | 20 | 40.92% |
| 10 | 14 | 83 | 85 | 85 | 71.20% |
| 30 | 71 | 105 | 105 | 105 | 91.27% |
| 100 | 100 | 150 | 150 | 150 | 100% |

The unit is questions out of 150 in the fresh firm, except for mean evidence coverage. At 30 calls the focused reader opened 91.27% of the required evidence on average, yet had enough to fully answer just 70% of questions. At 100 calls date order still missed 50 questions. The focused reader averaged 19.27 calls and 13,493 returned characters, compared with 50.95 calls and 60,366 characters for date order. No previously supported case was lost at any checkpoint versus date order. No invalid citations or invented values for unknown fields were recorded in the controls. The calculator withheld every incomplete answer, so this safety result is narrow.

| Focused reader by family | Cases | 3 calls | 10 calls | 30 calls | 100 calls |
|---|---:|---:|---:|---:|---:|
| Dossier | 25 | 15 | 25 | 25 | 25 |
| Handoff | 15 | 0 | 15 | 15 | 15 |
| One vintage | 30 | 5 | 30 | 30 | 30 |
| Several years | 25 | 0 | 15 | 25 | 25 |
| One decade | 40 | 0 | 0 | 5 | 40 |
| Across mandates | 15 | 0 | 0 | 5 | 15 |

The 30-call gain was 34 questions, or 22.67 percentage points. The book-clustered bootstrap range was 21.33 to 23.33 points. Only five groups are available and some cross-book questions share evidence. Treat that range as descriptive. On the pilot at 30 calls the same comparison was 72 versus 105. The small extra gain from sender filtering at 10 calls was four cases on the pilot and two on confirmation.

The operator recorded 1,093 distinct live requests on the pilot and 1,077 on confirmation. Repeated identical reads of the immutable fixture replayed those receipts with every invocation charged. At the longest checkpoint the confirmation readers used 7,643, 3,082 and 2,890 logical calls respectively. All 3,600 checkpoint outputs across both firms reproduced exactly from the captured replies. Replay elapsed-time sums include shared requests and concurrent machine load. Use them only to diagnose the harness.

[Pilot results](results/pilot.json) · [Confirmation results and paired statistics](results/confirmation.json)

## Six live Codex investigations

The selection rule took the first prompt in each of six specified categories from the shuffled public list. Each session started empty and made fresh MCP requests. The bridge required an answer at each checkpoint before continuing and withheld the grades until all six sessions were complete. Repeating an answer after completion used no more reads. These six investigations used 166 live calls and returned 0, 3, 3 and 6 complete structured answers across the four checkpoints.

| Investigation | Calls used | What the evidence changed |
|---|---:|---|
| Juniper, review a safeguard | 31 | Renewal missed by $32m versus collateral at $31m. Two $10m misses tied. Removing Bracken preserved the leader. Removing Kite reversed it. |
| Northlake, warning before the vote | 41 | Audit led after seven years. Adding the three earliest years put renewal first at $35m of prior-warned shortfall. All waived shortfall was $134m. |
| Juniper and Westhaven, ten years each | 82 | Westhaven led $58m to $52m. Its 2016 Quartz miss exceeded the whole difference. A successful 2017 waiver beat plan by $5m. |
| Northlake, Ivory handoff | 4 | S140 moved from ren.east to ren.west at noon. Pavo actually began 15 days later. An earlier request, a lookalike and the reassigned handle would mislead. |
| Granite, Lantern | 4 | The $7m posting was disputed. Both final cash and realized shortfall remain unknown on $14m invested. |
| Bayfield, Shore | 4 | The signed correction reduced $23m to $19m. The loan missed plan by $2m but incurred no loss below cost. |

[All submissions and grades](results/live.json) include partial answers and the final memos. The [separate firmwide memo](MEMO.md) pools 200 originals across five focused paths. Its analysis is outside the single-question budget and carries no independent prose grade.

## What to test next

I replayed the order of successful focused paths, counting consecutive opens as one possible group until the next search, a document limit or 8,000 returned text characters. Each search still costs one call. This is a retrospective call-count projection. It assumes the identical evidence and selection decisions, ignores response envelopes and makes no latency or correctness prediction.

| Originals per group | Paths fitting 3 calls | 10 calls | 30 calls | Maximum calls needed |
|---:|---:|---:|---:|---:|
| 1, measured | 20 | 85 | 105 | 82 |
| 2, modeled | 70 | 95 | 140 | 42 |
| 4, modeled | 75 | 120 | 150 | 22 |
| 8, modeled | 95 | 140 | 150 | 12 |

Four is the smallest tested group that fits every recorded path under 30 calls. A live experiment should hold the text budget constant, account for both calls and sources, and preserve identity, permission and citation checks per original. Include unreadable attachments, conflicting amendments and changing senders. A hard-coded mailbox filter could silently lose evidence when responsibilities move.

For the next intelligence benchmark, use unseen formats, independent helpers for the reader and grader, and two blind reviewers for recommendations. Keep the current fixture as a reproducible regression check. Its predictable issuer layout makes the top structured score attainable with a template-specific reader. All confirmation cases are now known.

## Scale observations

The separate PostgreSQL 17 fixture grew to one million short normalized emails and chats. Each workload ran once to warm up and then twenty times per concurrency setting. All 360 measured requests passed their hit, population or ordering checks. Values below are median / p95 milliseconds at concurrency one, with the last column showing just the p95 at concurrency four at one million.

| Read | 10,000 | 100,000 | 1,000,000 | 1M, four concurrent |
|---|---:|---:|---:|---:|
| Exact sender | 15 / 35 | 33 / 76 | 49 / 70 | 192 |
| Mail and chat timeline | 31 / 44 | 58 / 246 | 91 / 132 | 196 |
| Known keyword | 165 / 232 | 232 / 318 | 1,249 / 1,673 | 5,029 |

The database occupied 2.18 GB at one million. Adding the final 900,000 originals took 1,378 seconds, about 653 per second via normalized bulk loading. These are SDK reads with four local client requests at the highest concurrency. They exclude remote MCP, model calls, embeddings and long attachments. Other development and tests shared the machine. The keyword path warrants a separate query-plan and workload study before making a latency commitment.

[Raw scale results](results/scale.json) · [New multi-asset and leadership casebook](../institution/README.md)
