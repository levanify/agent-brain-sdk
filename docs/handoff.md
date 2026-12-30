# Start here to continue the work

## Local continuation on brain/scoped-analysis

The local branch extends c2ef8fb. See [the multi-asset casebook](../evals/institution/README.md)
and [ten-year benchmark](../evals/decade/REPORT.md). Guide 1.4 describes coverage across teams and permissions.
The existing MCP open tool accepts up to four original IDs. The SDK has an optional caller-side
[research workspace](analysis.md#research-across-teams). No database migration is required.
Read the [controlled comparison](../evals/institution/RESEARCH.md) and use the
[reader bridge](../evals/decade/README.md) for keyless sessions. The firmwide reader is tuned to
the development directory. Next, vary the archive layout and test alternate valid evidence.
Collect [independent decision reviews](../evals/institution/REVIEW.md) before drawing conclusions
about memo quality. Check the cost of keyword search at a million messages separately.

See the [identity and chronology study](../evals/intelligence/IDENTITY.md) for the retrieval changes.
Search supports exact author and speaker labels, and inventories can run oldest first.
The new index builds on startup. Budget for the write lock and check the [usage guide](analysis.md#follow-a-person-into-later-records).
Keep automatic joins and event classification out of the server. Research guidance lives in the packaged skill.

Earlier work added the portable brain-research guide, a ten-year
retrospective and paired regression checks. See [the v2 report](../evals/intelligence/REPORT.md) for the
EverMemBench diagnosis and [the reproduction guide](../evals/intelligence/README.md) for running a separate reader.
There is no automatic search loop in the server. Keep the general ranker unchanged. Read [the implementation and evaluation report](../evals/review/REPORT.md)
and [the SDK guide](analysis.md) for the current behavior. The earlier branch notes below describe the
starting point. Database startup adds metadata, read warnings, version lookup and an indexed sender mailbox.
Plan the sender column rewrite before deploying to a large database. OCR and linked searches are opt-in.
The agent skill and MCP instructions now distinguish lookups, linked evidence and population reviews.
Run `pnpm check`. See [the keyless protocols](../evals/review/README.md)
to generate a new case and repeat development comparisons. Keep the generator and key away from an independent reader.

## Earlier handoff

For the next agent or person. State on 26 December 2026.

| Read | For |
|---|---|
| this page | where things stand, what is undecided, what to do next, what went wrong before |
| [experiments.md](experiments.md) | every experiment: the question, the numbers, what we concluded |
| [design.md](design.md) | what was decided and why |
| [requirements.md](requirements.md) | what was asked for, ticked when a test shows it |
| [../evals/README.md](../evals/README.md) | how to run each test again |
| [../research_notes](../research_notes) | what others found. Newest: [search and labels](../research_notes/search_labels_context.md), [GBrain](../research_notes/gbrain_study.md) |

## Where things stand

- The work is on the branch `claude/brain-robust-facts`. `main` is as it was. There is no pull request: the owner has not asked for one.
- Three ways to prepare what is fed, each on top of the one before or alone:

| | On when | Model | Tokens for 1,000 emails |
|---|---|---|---|
| **Search** | always on | none | 0 |
| **Labels**: whom and what each part is about | an owner defines a kind or switches them on | small | 2.1 million, 9 minutes |
| **Facts**: dated claims, history, map | an owner switches them on | small | 7.4 million, 99 minutes |

- Files with layout, scans and pictures go to a service of its own, [agent-doc-parser-sdk](https://github.com/levanify/agent-doc-parser-sdk). It is on its `main`.

**What the tests say, in one line:** search alone is as good as labels or facts on almost everything, now that it shows up to three parts of a document. Labels win only with kinds an owner defined. Facts may win a little on long chats. They lose on short mail.

## What is on by default

Decided by the owner on 26 December 2026, and built ([why](design.md#only-search-by-default)):

- Search only.
- Labels start when an owner defines a kind of thing, or switches them on.
- Facts only when switched on. The code and the facts people already have stay.
- An empty people page or map says why it is empty, and offers the switch.

The switches are two columns of `brains`. `Brain.turn` sets them, `Brain.tend` and `due` in `src/server/worker.ts` keep to them.

## What to do next

In this order:

1. **A month of a real team's mail.** Every test so far is made up, public, or one mailbox from 2000. This would teach more than any other step.
2. **Reranking**: a second model that sorts the results again. In [one paper](https://arxiv.org/abs/2604.01733) it helped far more than context lines did. We have not tried it.
3. **Where labels may help with people**, which we have not measured: nicknames, people who are only named in the text, one person with two addresses.
4. **Search by meaning on the final code.** The last full comparison used words only. Earlier runs with vectors were level with words.
5. **A decision model for fixed choices**, such as topics or yes and no. Cheaper, but it sends text to another company, so it has to stay optional.

## Known and not fixed

- Days are counted in UTC. A mail of 2 March 07:00 in Singapore is stored as 1 March 23:00, and `after: 2026-03-02` does not find it. The day where the sender was is not kept.
- An outsider's mail can still replace the mail of another outsider with the same Message-ID, because a corrected copy has to make a new version.
- A small model sometimes words one fact twice (stories F05, F22, L01 in `evals/stress`), or keeps "together with Chloe" after Chloe left (M06).
- Facts miss 4 to 6 of 30 real changes in `evals/planted`.
- Once two people with one name are undecided, each new mention without an address makes another entry. On 1,000 emails there were 33 such extra entries, holding 0.9% of the links.
- Surnames that differ by one letter are not put to an owner.
- Mail quoted in the style of Lotus Notes ("Forwarded by ...") is not split from the reply.
- An address that does not spell the name (`rt42@`) leads to nobody unless the name stands beside it somewhere.
- Rare: the test "credits are held before the model is asked" ran out of time once on a busy machine. Alone it passed.
- `linkedTo` loads all attachments of a brain. Not measured on a large one.

## What went wrong before, so it need not again

**Measuring**

- **One run proves nothing.** The same brain asked twice differs by up to 9 of 252 on mail, 5 of 80 on chats, 5 of 16 on lists. Run old and new side by side, on one day, twice or more.
- **Test what you did not work on.** A better tool for lists took the firm's questions from 92 to 87. Only running every benchmark again showed it.
- **Say what you tuned on.** We worked on the wording of the search tool with `evals/every` and `evals/firm` (`dev`), and chose the two owner kinds knowing the questions. The `test` half of `firm` has not been answered by an agent since 24 December. Keep it for the end.
- **Look at what the agent did**, not only the score. `calls` in `evals/results` shows each search.
- **Check that a run was valid.** Two were thrown away: one asked brains whose labels had not been indexed, one lost its embedding server.
- **Read a result before you report it.**

**Running**

- An embedded database folder opens in one process only. Copy the folder for each run in parallel.
- More than three or four evals at once overload four cores, and then agents time out.
- Behind a proxy, add to `NO_PROXY`, never replace it, or `claude -p` cannot reach its model. Node needs `NODE_USE_ENV_PROXY=1` to use a proxy at all.
- The dashboard reads its web files at the start. Restart it to see a change.
- A question to an owner such as "are these the same?" must be answered as an owner would. Approving all of them joined the wrong firms and spoilt a test brain.

**Building**

- A small agent uses every new setting everywhere and trusts every filter. Make overuse harmless instead of forbidding it ([why](design.md#what-a-small-agent-does-with-a-new-tool)).
- "The Tenant", "the Company" and "Front Desk" are nobody's name. Each of them once flooded the owner with questions.
- Embedded Postgres picks a wrong index easily. Run `evals/speed.ts` after changing a query: a page once went from 140 ms to 2,700.

## What the owner wants kept to

- Simple over clever. Give the agent the date and let it judge, instead of a rule for each case.
- Never join two people by a guess. This matters more than any score.
- Everything a person fed can be seen, and removed with all that hangs on it.
- The test on the whole of Enron's mail was dropped: 2 billion tokens and 18 days. 1,000 emails are enough.
- Private mail stays out of the repo, also the answers drawn from it and the names in it. Use invented names in tests and examples.
- Explain in plain, short words, and with a picture or an example where one helps.
