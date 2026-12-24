# Half a million documents

How well does the brain find things in a whole company's papers, next to other systems? This uses [EnterpriseRAG-Bench](https://github.com/onyx-dot-app/EnterpriseRAG-Bench) (Onyx, MIT): 511,958 made-up chats, emails, tickets, meetings and documents of one company, and 500 questions. Its authors publish every system's answers, so they can be compared question by question.

A question scores the share of its expected facts that the answer holds, or nothing if the answer is wrong.

## Result

We tuned on 150 questions and scored the other 350 once, at the end, on 24 December 2026.

| 350 held-out questions | Our judge | Published score |
|---|---|---|
| **agent-brain, search only, Claude Sonnet asking** | **83.3** | |
| OpenClaw | 68.0 | 68.8 |
| OpenAI File Search | 60.8 | 62.4 |
| The same Claude Sonnet, given the ten documents published for BM25 | 59.3 | |
| BM25 + GPT-5.4 | 45.6 | 49.2 |

The lead over the same model without the brain is 24 points (95% range 19 to 29).

Published scores on the same 350 questions, not marked again by us: codos.ai 98.8, Intera 95.9, AJNT 94.6, KT 94.0, PipesHub 92.9, AHOY 91.5, CDL 90.7, Mixedbread 86.3, Toryx 85.8, Syntel 78.8, Minimal RAG 75.7, haiku.rag 71.5, an agent with a shell 51.9, Amazon Q 49.2, Azure AI Search 48.7, RAGFlow 47.7, Vertex AI Search 42.2, AnythingLLM 37.1, vectors + GPT-5.4 36.6, LlamaIndex 28.5, LangChain 25.6.

So it does better than the well-known products and frameworks at their published settings, and at least nine specialised systems do better than it. The leaderboard has more entries than the ones we compared.

| By kind of question | Questions | Brain | Same model, BM25 results | OpenClaw |
|---|---|---|---|---|
| Basic | 123 | 91 | 75 | 72 |
| Reworded so that few words match | 87 | 76 | 34 | 63 |
| Several facts in one document | 28 | 94 | 76 | 90 |
| About a project, across documents | 28 | 54 | 27 | 20 |
| With conditions | 21 | 98 | 61 | 86 |
| Sources that disagree | 14 | 84 | 79 | 74 |
| Everything on a subject | 14 | 63 | 36 | 54 |
| Odds and ends | 14 | 98 | 78 | 76 |
| Not in the documents | 14 | 100 | 100 | 100 |
| About the company as a whole | 7 | 43 | 38 | 51 |

An answer took 23 seconds, 6.5 turns and 76,000 tokens on average. One search took 1.5 to 3 seconds on a busy laptop.

## Read this with care

- **The model matters.** The benchmark's own baselines used GPT-5.4 and we used Claude Sonnet; the others used models of their choice. That is why the table has the same Sonnet without the brain. It also got one search and no second try, so its gap to the brain is search and searching again, together.
- **The judge is Claude too**, not the GPT-5.4 of the benchmark. On the three systems we marked again it was 1 to 4 points stricter than the official marks and kept their order. Our score is not an official one.
- **Organising is not tested.** No model has read half a million documents here. This is search and the agent only, with no claims, people or history.
- One run. A second run of the same thing differs by a few points.
- **The documents were loaded with their escapes showing**, `\n` instead of a new line, so agents read them in a harder form. The loader is fixed. Finding documents did not get better from it (76% in the first ten, 81% in 25), and the answers have not been scored again.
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

Also tried: 300 candidates instead of 2,000 (worse, 71% in ten, and no faster).

What still fails: questions that share no words with their document, "how many" questions, and projects where several documents contradict each other.

## Run it again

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

Then serve that database, put its address and key (in `brain.local.json`) in `AGENT_BRAIN_URL` and `AGENT_BRAIN_KEY`, and:

```bash
pnpm tsx evals/enterprise/answer.ts questions.jsonl dev mine sonnet
pnpm tsx evals/enterprise/judge.ts questions.jsonl dev evals/enterprise/runs/mine.dev.jsonl
```

Tune on `dev`. Score `test` once, or it stops meaning anything. Scores per question are in [results.json](results.json).
