# Half a million documents

How well does the brain find things in a whole company's papers, next to other systems? This uses [EnterpriseRAG-Bench](https://github.com/onyx-dot-app/EnterpriseRAG-Bench) (Onyx, MIT): 511,958 made-up chats, emails, tickets, meetings and documents of one company, and 500 questions. Its authors publish every system's answers, so they can be compared question by question.

A question scores the share of its expected facts that the answer holds, or nothing if the answer is wrong.

## Result

We tuned on 150 questions and scored the other 350 on 24 December 2026: once with Claude Sonnet, and later that day once more with Claude Opus.

| 350 held-out questions | Our judge | Published score |
|---|---|---|
| codos.ai | 96.9 | 98.8 |
| **agent-brain, search only, Claude Opus asking** | **90.6** | |
| agent-brain, search only, Claude Sonnet asking | 83.3 | |
| OpenClaw | 68.0 | 68.8 |
| OpenAI File Search | 60.8 | 62.4 |
| The same Claude Sonnet, given the ten documents published for BM25 | 59.3 | |
| BM25 + GPT-5.4 | 45.6 | 49.2 |

**We are not the best.** codos.ai is 6 points ahead (95% range 4 to 9). With Sonnet the lead over the same model without the brain is 24 points (95% range 19 to 29).

The Opus run is a second look at the held-out questions. Nothing was chosen by looking at them: the version was fixed on the tuning questions first. Between the two runs the loaded text was also cleaned up, so the 7 points are not all the model's. On the tuning questions, with the same text, Opus was 7 points ahead of Sonnet too (92.2 and 85.3).

Published scores on the same 350 questions, not marked again by us: Intera 95.9, AJNT 94.6, KT 94.0, PipesHub 92.9, AHOY 91.5, CDL 90.7, Mixedbread 86.3, Toryx 85.8, Syntel 78.8, Minimal RAG 75.7, haiku.rag 71.5, an agent with a shell 51.9, Amazon Q 49.2, Azure AI Search 48.7, RAGFlow 47.7, Vertex AI Search 42.2, AnythingLLM 37.1, vectors + GPT-5.4 36.6, LlamaIndex 28.5, LangChain 25.6.

So it does better than the well-known products and frameworks at their published settings, and several specialised systems do better than it. The leaderboard has more entries than the ones we compared.

| By kind of question | Questions | Brain, Opus | Brain, Sonnet | codos.ai | Sonnet, BM25 results | OpenClaw |
|---|---|---|---|---|---|---|
| Basic | 123 | 97 | 91 | 100 | 75 | 72 |
| Reworded so that few words match | 87 | 93 | 76 | 97 | 34 | 63 |
| Several facts in one document | 28 | 98 | 94 | 98 | 76 | 90 |
| About a project, across documents | 28 | 54 | 54 | 87 | 27 | 20 |
| With conditions | 21 | 95 | 98 | 100 | 61 | 86 |
| Sources that disagree | 14 | 86 | 84 | 98 | 79 | 74 |
| Everything on a subject | 14 | 77 | 63 | 84 | 36 | 54 |
| Odds and ends | 14 | 98 | 98 | 98 | 78 | 76 |
| Not in the documents | 14 | 100 | 100 | 100 | 100 | 100 |
| About the company as a whole | 7 | 61 | 43 | 86 | 38 | 51 |

Questions about a project, whose answer is spread over several documents, are the clear weak spot: a better model did not help at all.

With Opus an answer took 39 seconds, 10 turns and 118,000 tokens on average; with Sonnet 23 seconds, 6.5 turns and 76,000 tokens. The laptop was busy with other work.

## Read this with care

- **The model matters.** The benchmark's own baselines used GPT-5.4 and we used Claude Sonnet; the others used models of their choice. That is why the table has the same Sonnet without the brain. It also got one search and no second try, so its gap to the brain is search and searching again, together.
- **The judge is Claude too**, not the GPT-5.4 of the benchmark. On the three systems we marked again it was 1 to 4 points stricter than the official marks and kept their order. Our score is not an official one.
- **Organising is not tested.** No model has read half a million documents here. This is search and the agent only, with no claims, people or history.
- One run. A second run of the same thing differs by a few points.
- **For the Sonnet run the documents were loaded with their escapes showing**, `\n` instead of a new line, so it read them in a harder form. The Opus run read them clean. Finding documents did not get better from it (76% in the first ten, 81% in 25).
- The company is made up, and the date shown beside each source was the day it was loaded.

## What we changed because of it

| | Before | After |
|---|---|---|
| A needed document is in the first 10 results | 47% | 76% |
| ... in the first 25 | 49% | 83% |

Tuning questions, one search each. "Before" is a simulation of the first release, whose search was too slow to finish at this size. BM25 in the benchmark finds 72% in ten.

1. **Whole documents are ranked, then their best passage.** Before, each passage stood alone, so a question whose words were spread over a document missed it.
2. **Every word is counted.** Before, only the rarest words chose what to look at, which was quick and wrong.
3. **The next 15 originals are shown in a line each**, so an agent sees more ground for little.
4. **Agents are told how to search**: a few telling words, as the original would put them, and to choose when sources disagree. This gained 2 points on the tuning questions, which is within chance.
5. **Meaning counts half as much as words** when an embedding model is set. As equals, a small model pushed good matches out (71% to 64% in the first ten).

Tried and left out: a small embedding model that needs no server. Together with words it found 1 to 3 points more in 25 results, not worth its 130 MB.

Later, on the tuning questions with Opus, none of these made a difference beyond chance (92.2 to 92.9): more thinking, longer guidance for agents, and asking for every detail. Embeddings of each title and opening from a small model (bge-small) found 1.6 points more in the first ten results and 2.8 in 25, next to plain BM25.

Skipping common words, or scoring only 400 candidates, was much faster and much worse (58% in ten). What made search faster without changing its results is in [the design](../../docs/design.md).

Also tried: 300 candidates instead of 2,000 (worse, 71% in ten, and no faster).

What still fails: questions that share no words with their document, and projects spread over several documents that contradict each other.

**Better search alone would not close the gap.** We gave Opus the right documents for the 141 tuning questions that have them, and no search. It scored 92.2, where the brain scores 92.3 on the same questions (four runs) and codos.ai 95.9. On the 12 project questions it scored 62, less than the brain's 71. About 5 of the 7 points we lose are lost with every right document open.

**Some points cannot be won.** One question asks how many sales calls mention data residency and expects 8. The words "data residency" are in 6,045 of the 10,173 meetings.

Changes since then are tried on [three more benchmarks](../more/README.md) too.

## Run it again

For a pinned download and conversion to JSONL, follow the [company-scale evaluation instructions](../scorecard/README.md#run-at-company-scale). The [paired answer comparison](../scorecard/README.md#compare-end-to-end-answers) also works on saved marks.

Needs Docker, about 20 GB of disk and an hour or two of loading. Get the documents and questions from the benchmark's page, and split the documents into files of one JSON object a line (`doc_id`, `source_type`, `title`, `content`).

```bash
docker run -d --rm --name agent-brain-bench -e POSTGRES_PASSWORD=bench -p 127.0.0.1:55992:5432 pgvector/pgvector:pg18
```

```bash
DB=postgres://postgres:bench@127.0.0.1:55992/postgres
pnpm tsx evals/enterprise/load.ts init $DB
pnpm tsx evals/enterprise/load.ts shard $DB documents.1.jsonl   # once per file
pnpm tsx evals/enterprise/load.ts finish $DB
pnpm tsx evals/enterprise/recall.ts $DB questions.jsonl dev      # search alone, no model
```

Then serve that database, set `AGENT_BRAIN_URL` and `AGENT_BRAIN_KEY` as `agent-brain connect` says, and:

```bash
pnpm tsx evals/enterprise/answer.ts questions.jsonl dev mine sonnet
pnpm tsx evals/enterprise/judge.ts questions.jsonl dev evals/enterprise/runs/mine.dev.jsonl
```

Tune on `dev`. Score `test` once, or it stops meaning anything. Scores per question are in [results.json](results.json).

## Small loader check

If a disposable server cannot fit the entire index, [subset.py](subset.py) constructs a diagnostic from the first 4,000 records plus every reference document outside that prefix. The prefix in this release contains only Confluence pages. **Selection uses the answer key.** This tests loading and retrieval plumbing on an easier collection. It cannot measure company-wide search or be compared to published recall. Never mix this database with a full run.

After running prepare.py, use a fresh disposable database and the container name above. Set D to the directory containing the export. Run this in a fresh checkout without an existing local benchmark state file.

```bash
python evals/enterprise/subset.py "$D"
pnpm tsx evals/enterprise/load.ts init "$DB"
pnpm tsx evals/enterprise/load.ts shard "$DB" "$D/pilot.jsonl"
pnpm tsx evals/enterprise/load.ts shard "$DB" "$D/refs.jsonl"
pnpm tsx evals/enterprise/load.ts finish "$DB"
pnpm tsx evals/enterprise/recall.ts "$DB" "$D/questions.jsonl" dev
```
