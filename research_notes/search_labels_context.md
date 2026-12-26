# Search, labels, context lines and graphs: what others found (December 2026)

Read on 25 and 26 December 2026, to decide between facts, labels and plain search. What we measured ourselves is in [../docs/experiments.md](../docs/experiments.md).

**How far to trust a line.** [Read]: we had the text of the paper or the code, though not every page was read. [Snippet]: arxiv.org was blocked and we saw only what a search said about it. **Check a [Snippet] before you build on it.** Scores of different papers cannot be compared.

## Short answers

| Question | Answer |
|---|---|
| Is contextual retrieval still worth it? | A little, and least for us: we already cut at headings. Left out |
| Labels as text or as a filter? | Both help in papers. Text is safer: a wrong filter hides the answer |
| A graph for search? | Not worth its cost for us |
| Vectors? | Optional. With an agent, words are often as good |
| What helps most that we have not tried? | Reranking |
| What should an agent get? | Few tools: search, open around a hit, whole section |

## Context lines on each piece

Anthropic's idea of September 2024: a model writes 50 to 100 words before each piece, saying where it belongs in the document.

- [Anthropic](https://www.anthropic.com/news/contextual-retrieval) [Read]: missed results fall from 5.7% to 3.7% with context in the embeddings, 2.9% with word search as well, 1.9% with reranking on top. About $1 per million tokens of documents. Below 200,000 tokens it says to put everything in the prompt.
- [2604.01733](https://arxiv.org/abs/2604.01733), 23,088 questions on financial papers [Read]: 2.8 points more for vectors, 2.2 for both together. **Reranking took the same test from 0.695 to 0.816.** Word search (0.644) beat vectors (0.587).
- [2610.10170](https://arxiv.org/abs/2610.10170), with a placebo [Read]: cutting at headings beats context lines on fixed windows, on both sets of documents. When space is short the lines do harm, since they push out evidence. All effects are small.
- [2504.19754](https://arxiv.org/abs/2504.19754) [Read]: keeps meaning better than late chunking, and costs more.
- [2602.16974](https://arxiv.org/abs/2602.16974) [Snippet]: hurts search inside one document.
- [Voyage](https://www.mongodb.com/company/blog/product-release-announcements/voyage-context-3-focused-chunk-level-details-global-document-context) says its embedding model beats context lines by 6.8% without a model call for each piece [Snippet, the seller's own test].

## Labels and other metadata

- [2601.11863](https://arxiv.org/abs/2601.11863) [Read]: metadata put before the text, or fused into the embedding, beats plain text on company filings, where many pages read alike.
- [2512.05411](https://arxiv.org/abs/2512.05411) [Read, abstract]: metadata made by a model gave 82.5% precision against 73.3%. The truth in that test came from a reranker, so take it lightly.
- [2510.24402](https://arxiv.org/abs/2510.24402) [Snippet]: the largest gain came from metadata in the text of the piece.
- [2406.13213](https://arxiv.org/abs/2406.13213) [Read in part]: a model takes source and date out of the question and filters by them. Helps where the question names them.
- [2603.09704](https://arxiv.org/abs/2603.09704) [Snippet]: filters written by a model work when the wish can be said in the fields there are, and fail beyond that.
- [LongMemEval](https://arxiv.org/abs/2410.10813) [Snippet]: adding facts taken from a chat to the text that is searched raised answers by 5.4%.
- Nobody we found measured how often an agent goes wrong because a label was wrong or missing.

## Agents that search

- [AgenticRAG](https://arxiv.org/abs/2605.05538), Microsoft [Snippet]: search, find and open on top of ordinary company search. The right one came first 49.6% of the time, against 27.8% for the best search by vectors alone. The closest to our design.
- [A-RAG](https://arxiv.org/abs/2602.03442) [Read]: three tools, words, meaning and reading a piece, beat fixed pipelines and graph methods with as many tokens or fewer.
- [GRASP](https://arxiv.org/abs/2607.10463) [Read, abstract]: the same tools; a trained agent learns to use words for names and meaning for a broad look, then reads a paragraph to check.
- [2605.15184](https://arxiv.org/abs/2605.15184), "Is Grep All You Need?" [Snippet]: with an agent, word search often matches vectors. The program around the model matters more.
- [2610.05750](https://arxiv.org/abs/2610.05750) [Read, abstract]: an agent adds 8.7 points of nDCG, and takes 107 seconds a question instead of 0.7.
- [EnterpriseRAG-Bench](https://arxiv.org/abs/2605.05253) [Read]: half a million company papers. We ran it, see [../evals/enterprise](../evals/enterprise/README.md).
- Anthropic on [tools for agents](https://www.anthropic.com/engineering/writing-tools-for-agents) [Read]: few tools, names instead of ids, pages, and errors that say what to do next.

## Graphs

- [2506.05690](https://arxiv.org/abs/2506.05690) [Read, abstract]: graph search is often behind plain search on real tasks.
- [2502.11371](https://arxiv.org/abs/2502.11371) [Snippet]: plain search is better for one-step questions, graphs for reasoning over several.
- [2506.06331](https://arxiv.org/abs/2506.06331) [Snippet]: some wins of graphs came from the test. LightRAG beat plain search 72 to 28, until the order of the answers was corrected for. Then plain search was slightly ahead.
- Onyx, an open company search, has a graph tool whose description says ["Never call this tool"](https://github.com/onyx-dot-app/onyx/blob/b384c53/backend/onyx/tools/tool_implementations/knowledge_graph/knowledge_graph_tool.py) [Read, commit `b384c53`].

## How others show results

- **Onyx** [Read, code]: a small model decides for each hit whether to show nothing, the section, its neighbours or the whole document.
- **GBrain** [Read, code]: see [gbrain_study.md](gbrain_study.md).

## Ideas not tried yet

1. Reranking.
2. A filter that lifts results instead of shutting the others out. Microsoft's search does this [Snippet].
3. A model that only picks from fixed choices, for topics and yes or no. GBrain and Onyx both support one. It cannot find new names, and it sends text to another company.
