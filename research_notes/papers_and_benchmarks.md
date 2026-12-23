# Academic and lab evidence for a shared "brain" (retrieval, graph, entities, ontology, time, pages, benchmarks)

Compiled 2026-12-24. Companion to the agent-memory-sdk notes (`agent-memory-sdk/research_notes/Portable agent memory system/papers_and_benchmarks.md`), which already cover LoCoMo, LongMemEval, BEAM, Mem0/Zep and consolidation decay. Those are not repeated here.

**Source labels.** [independent] = authors compare other people's systems. [author-run] = authors evaluate their own method, so read as an upper bound. [vendor] = a company evaluates its own product or a benchmark it wrote. Most 2026 items are preprints without peer review. "Full text" means I read the tables; "abstract" means I read only the abstract. Scores from different papers use different models and judges and must not be compared across bullets.

## 1. Graph retrieval versus ordinary RAG

**Takeaway.** Graphs help on multi-hop and "connect the dots" questions, by a few points against strong baselines and much more against weak ones. They do not help on lookups, and on enterprise-style text BM25 beat every graph system tested. Community-summary GraphRAG (Microsoft style) is the worst value. The graph form that holds up is an entity index that leads back to raw text (HippoRAG 2 style).

### Closest evidence to our use case
- **BM25 Wins at Scale** [independent; USTC; full text] ([2607.26497](https://arxiv.org/abs/2607.26497), 2026-07). Same 500 questions on EnterpriseRAG-Bench, corpus grown from 1.7M to 601M tokens. Reader Qwen3.6-27B, embedder Qwen3-Embedding-0.6B. Official score (%):

| Method | Build tokens (1,144 docs) | Query tokens | 1,144 docs | 6,980 docs | 131,876 docs | 511,959 docs |
|---|---|---|---|---|---|---|
| BM25 | 0 | 5.8K | 74.7 | 70.1 | 55.2 | 50.5 |
| File-browsing agent | 0 | 226K | 77.4 | 69.9 | 50.9 | 30.7 |
| HippoRAG 2 | 7.5M | 6.5K | 66.2 | 58.6 | 41.0 | not built |
| Dense | embeddings only | 4.9K | 58.1 | 51.0 | 36.0 | 29.9 |
| LightRAG | 34.6M | 8.5K | 48.0 | not built | not built | not built |
| Microsoft GraphRAG | 35.1M | 10.4K | 45.9 | 38.4 | not built | not built |

  - LightRAG's build cost grew super-linearly (exponent 1.36) because it keeps rewriting merged entity descriptions; full-corpus estimate about 102B tokens. Microsoft GraphRAG about 7.9B; HippoRAG 2 about 2.9B.
  - An agent over the graph index raised LightRAG by 22 to 30 points and HippoRAG 2 by -0.6 to 14.5, and changed Microsoft GraphRAG by -6.7 to +0.4.
  - Limits: **no hybrid-plus-rerank arm**, a small embedder, synthetic text whose traps are semantically similar but factually wrong (this favours BM25). When questions were paraphrased, BM25 fell to 63.9 at 1,144 docs, against 73.3 for the file agent and 51.8 for dense.
- **HERB** [benchmark authors at Salesforce; full text] ([2506.23139](https://arxiv.org/abs/2506.23139)): Slack, meetings, docs, PRs. GPT-4o averages: hybrid 20.6, proposition graph 17.3, HippoRAG 2 17.2, vector 16.8, RAPTOR 14.8, GraphRAG 10.3. An agent over hybrid search plus structured lookup tools: 33.0.
- **GroupMemBench** [independent; NeurIPS 2026 E&D; full text] ([2605.14498](https://arxiv.org/abs/2605.14498)): multi-channel workplace chat. BM25 43.2, HippoRAG 39.7, dense 38.0, GraphRAG 20.6; best memory system 46.0. Retrieval failures are 41 to 79% of questions, reasoning failures 7 to 24%.
- **GroupAssistBench** [Tencent Yuanbao, benchmark authors; full text] ([2611.04867](https://arxiv.org/abs/2611.04867)): 80,299 real group-chat messages. Recall: BM25 0.539, dense 0.529, RAPTOR 0.517, GraphRAG 0.504. Build cost: BM25 $0, dense $0.2, RAPTOR $127.6, GraphRAG $264.6 (needs about 14,574 queries to pay back against full context).
- **Counter-evidence, tiny:** 32 cross-meeting questions on the AMI corpus. GraphRAG scored highest (human 1.03 vs 0.66 and 0.59), mostly on aggregation, but its answers averaged 265 words against 84 and 9, and there was no plain RAG arm [author-run; full text] ([2611.41208](https://arxiv.org/abs/2611.41208)).

### Critical re-evaluations
- **Judging bias explains much of the original claim** [independent; full text] ([2506.06331](https://arxiv.org/abs/2506.06331)). Swapping answer order moved win rates by over 30 points; a 25-token length gap on 200-token answers moved them by over 50. LightRAG's 72 vs 28 win over naive RAG vanished once corrected; remaining gains were mostly below 10 points of win rate.
- The original GraphRAG claim was 72 to 83% win rate on *comprehensiveness* for corpus-wide questions, judged by an LLM, on two corpora of about 1M tokens; indexing one took 281 minutes with gpt-4-turbo [vendor: Microsoft; full text] ([2404.16130](https://arxiv.org/abs/2404.16130)). It never claimed better fact lookup.
- **RAG vs GraphRAG** [independent; full text] ([2502.11371 v4](https://arxiv.org/abs/2502.11371)). Llama-3.1-8B. NQ F1: RAG 64.8, HippoRAG 2 61.0, community-local 63.0, community-global 54.5, triples only 34.3. HotpotQA: 60.0 vs 63.0 for HippoRAG 2. MultiHop-RAG accuracy: 67.0 vs 70.3; on its temporal questions 30.7 vs 49.9, on unanswerable ones 96.0 vs 85.7 (global search 19.3). Only about 65.8% of answer entities appeared in the built graph.
- **UnWeaver** [author-run; Samsung; full text] ([2603.29875](https://arxiv.org/abs/2603.29875)). Vector RAG was in the top three on all four datasets; Microsoft GraphRAG was last on all. MuSiQue factual correctness: HippoRAG 2 0.220, vector 0.201, GraphRAG 0.135. On MuSiQue, GraphRAG indexing used 41M prompt plus 27M completion tokens where vector RAG used none.
- **A strong embedder closes most of the gap.** Table in AutoSchemaKG, 70B reader: NV-Embed-v2 vs HippoRAG 2 F1 is 45.7 vs 48.6 (MuSiQue), 75.3 vs 75.5 (HotpotQA), 61.5 vs 71.0 (2Wiki). GraphRAG 38.5 and LightRAG 29.3 on MuSiQue fell below the plain embedder ([2505.23628](https://arxiv.org/abs/2505.23628)).

### Two pro-graph results I would not lean on
- **RAGSearch** ([2604.09666](https://arxiv.org/abs/2604.09666)) reports a +27.2 point average multi-hop gain for GraphRAG (one-shot) and +26.6 under an agent. But its text says dense RAG searches the 2018 Wikipedia dump, while the graph systems use "the context of each question as the document". If so, the graph arms search a far smaller, answer-bearing corpus. Useful parts: build cost per 1M tokens (GPT-4o-mini) of $13.19 GraphRAG, $6.38 RAPTOR, $2.85 HippoRAG 2, $0 LinearRAG.
- **GraphRAG-Bench** ([2506.05690 v3](https://arxiv.org/abs/2506.05690)). The main table is useful: with reranking, RAG matches or beats graphs on fact retrieval (60.9 vs 60.1 for HippoRAG 2 on novels) but loses on complex reasoning (42.9 vs 53.4) and contextual summary (51.3 vs 64.1). On the medical set the gaps shrink to 58.6 vs 62.0 and 65.8 vs 63.1. However, its scaling claim (RAG falls from 58.64 to 43.20 as the *novel* corpus grows) appears to use the *medical* row of Table 2 as the "small" point. The novel row is 42.93, which would mean no fall. This is my reading of Tables 2 and 12, not a published erratum.

### Cost of keeping a graph current
- Deleting 10% of 11,402 passages: 14 s and no LLM calls when every derived record is a pure function of per-passage extractions; LightRAG needed 2,187 LLM calls and 3.7 hours. Accuracy was not significantly different from HippoRAG 2 [author-run; full text] ([2611.11010](https://arxiv.org/abs/2611.11010)).

## 2. Agentic retrieval versus one-shot

**Takeaway.** Giving a capable agent search, open and follow tools is the most consistent gain found, provided the search tool ranks the whole corpus. Letting the agent grep files works on small corpora and collapses on large ones.

- **The cleanest experiment** ([2607.26497](https://arxiv.org/abs/2607.26497), Table 4, 150 matched questions, same model and budget) [independent; full text]:

| | 1,144 docs | 511,959 docs | Calls at full scale | Tokens per question |
|---|---|---|---|---|
| One-shot BM25 | 81.3 | 54.8 | 1 | 5.8K |
| File-browsing agent | 87.1 | 36.9 | 36.1 | 895K |
| Agent with BM25 search and chunk read | 90.1 | **69.4** | 5.8 | 101K |

  The agent beat one-shot BM25 by 14.6 points [9.2, 20.1] at full scale, for about 17x the tokens. The crossover between file browsing and BM25 is near 10M tokens (about 8,000 documents).
- Harness matters as much as retriever: the same model on raw files scored 86.3, 82.3 and 43.9 in three harnesses (same paper, Table 5). With LongMemEval, Opus 4.6 plus grep scored 93.1 in one harness and 76.7 in Claude Code; inline grep beat inline vector in 10 of 10 pairs, but vector won 5 of 10 when results were delivered as files [PwC, own harness; 116 questions; full text] ([2605.15184](https://arxiv.org/abs/2605.15184)).
- HERB: agent 33.0 vs best one-shot 20.6, using the same hybrid retriever. Abstention got no better: GPT-4o agent 23.0% vs 25.3% on unanswerable questions, o4-mini 6.0% ([2506.23139](https://arxiv.org/abs/2506.23139)).
- **Reranking still matters for agents.** BrowseComp-Plus, gpt-oss-20b: BM25 0.572, BM25 plus monoT5-3B reranking the top 50 0.689, with 11% fewer searches; close to GPT-5 with an 8B embedder at 0.701. Agents write keyword-style queries, which suits lexical search [independent; full text] ([2602.21456](https://arxiv.org/abs/2602.21456)). The original benchmark paper found the opposite retriever order for GPT-5: BM25 55.9, Qwen3-Embed-8B 70.1 (abstract, [2508.06600](https://arxiv.org/abs/2508.06600)).
- **Short loops are enough.** On HotpotQA with a 7B model, two retrieval rounds captured 95% of the gain of five; fixed hybrid beat a rule-based router by 1.9 F1; full agent 61.6 vs one-shot dense 54.0 F1 [author-run ablation; abstract] ([2606.21553](https://arxiv.org/abs/2606.21553)).
- Keyword-only agent vs vector RAG with no reranker: 88 to 95% of RAG's scores on average [Amazon; full text] ([2602.23368](https://arxiv.org/abs/2602.23368)).

## 3. Entity resolution with LLMs

**Takeaway.** Pairwise matching is close to solved for frontier models when records carry identifying fields. Clustering is not: LLMs become more willing to merge as a cluster grows, and one wrong merge invites more. Merging needs a high bar, evidence and an undo.

- **Pairwise accuracy.** OpenSanctions Pairs, 3,000 expert-judged pairs: rules 85.8 F1 (recall 99.95, precision 75.2), GPT-4o 97.5, Sonnet 4.5 97.8, GPT-5.2 Pro 98.1 (top three tied), Llama-3.1-8B 76.5, DeepSeek-R1-distil-14B 94.3. An entity-disjoint split cost GPT-4o about 4 points; main error sources were transliteration, conflicting attributes and small date or identifier differences [dataset authors; full text] ([2603.11051](https://arxiv.org/abs/2603.11051)). These records have dates and countries; names in emails usually do not.
- **Over-merging grows with the cluster ("profile accretion")** [independent; QUT; full text] ([2611.22485](https://arxiv.org/abs/2611.22485)). Showing 16 verified members instead of 1 raised the false-match rate on hard negatives from 0.5% to 24.5% (Claude Sonnet 5), 0.0% to 22.0% (Haiku 5.5) and 4.5% to 36.8% (Qwen2.5-32B). Recall rose too (Sonnet 5: 11% to 71%).
  - One false merge raised acceptance of the intruder's next record from 30.8% to 55.1% (Qwen2.5-32B, 4 members).
  - Sceptical prompts and after-the-fact cluster audits did not fix it. A threshold set on labelled data for the required precision did, raising recall 1.3 to 2.1x at no detectable precision loss for five of six models.
  - The effect disappeared on a dataset where one record already identified the entity. Strong identifiers (email address, domain, employee ID) are therefore the real cure.
- **Single-link chaining by name similarity over-merges** numbered names: 1,692 of 95,500 entities on a real catalogue joined different numbers. A rule refusing links when digits differ cut this to 45 and changed benchmark recall by at most 0.1 [author-run; full text] ([2611.11010](https://arxiv.org/abs/2611.11010)).
- **Order matters.** With transitive pruning, comparing each record with one pivot amplifies errors less than 2x and is optimal; the usual most-similar-first order can be the worst [theory plus simulation; abstract] ([2610.25739](https://arxiv.org/abs/2610.25739)).
- **Production practice** [vendor: PayPal; full text] ([CEUR 4348 paper 8](https://ceur-ws.org/Vol-4348/paper8.pdf)): deterministic online matching, LLM only as an offline judge. Of 3,598 suspected over-merges 0.6% led to a direct correction; of 3,600 suspected under-merges 67.4% did, i.e. a precision-first design mostly errs by missing links. Judge accuracy 89.4% on 94 labelled clusters. Fuzzy blocking on email helped more than on address.
- **Does it help retrieval?** Resolving entities and dropping bad triples removed about 40% of the graph while cleaned graphs won or tied every overall comparison listed (50 to 58% win rate in the main table, up to 66% in one ablation; LLM-judged, so weak evidence). Without entity resolution, graph RAG reduces to plain RAG, because all of its benefit comes from connections across documents [author-run; full text] ([2510.14271](https://arxiv.org/abs/2510.14271)).
- **Cost.** Asking the LLM to cluster small sets cut API calls up to 5x vs pairwise (abstract, [2506.02509](https://arxiv.org/abs/2506.02509)); contracting obvious duplicates first cut API cost a further 1.6 to 16x (abstract, [2612.06806](https://arxiv.org/abs/2612.06806)). Both author-run on public record benchmarks.

## 4. Ontology and schema induction

**Takeaway.** Models can induce reasonable types. Evidence that an ontology improves answers is thin and modest (about 2 to 4 points). A small seed schema that can grow is the best-supported compromise. Triples without source text are a proven mistake.

- **Schema guidance helps a little.** Youtu-GraphRAG seeds a schema and lets agents extend it; removing it cost 4.1 (HotpotQA), 4.2 (2Wiki), 1.9 (MuSiQue) and 3.0 (GraphRAG-Bench) points. Removing its *agent* cost more: 5.9, 19.8, 7.5 and 5.0 [author-run; full text] ([2508.19855](https://arxiv.org/abs/2508.19855)).
- **Fully automatic induction.** AutoSchemaKG claims 92% semantic alignment with human schemas (95% in v1) and triple precision above 95%. Yet adding induced concepts on top of entities and events moved HippoRAG 2 F1 by 0.0 to 1.3, and the result still trailed the original HippoRAG 2 on MuSiQue (47.3 vs 48.6) [author-run; ACL 2026; full text] ([2505.23628](https://arxiv.org/abs/2505.23628)). So the ontology is good for organising and hardly affects answers.
- **Two-step beats one-shot.** SCOPE, 24 sources: extract first, then name, merge and filter with evidence limits. Downstream extraction F1: released human schema 0.563, extract-then-aggregate 0.652, evidence-linked pipeline 0.680. One-prompt GPT-5.2 was already strong (continuous F1 0.855 vs 0.891) [author-run; full text] ([2607.21610](https://arxiv.org/abs/2607.21610)). AutoOntic: over 90% of induced types aligned with reference, about half exactly; most differences were granularity [author-run; abstract] ([2611.15467](https://arxiv.org/abs/2611.15467)).
- **A wrong schema is worse than none.** On statistical tables, a mismatched schema pushed fact coverage below the unconstrained baseline on 4 of 6 datasets. Normal retrieval scores hid this (1 point or less), so construction must be tested directly [abstract] ([2605.21974](https://arxiv.org/abs/2605.21974)).
- **Keep the text on the graph.** Ontology-guided graph with source chunks 18/20 correct, same as GraphRAG; vector RAG 12/20; without chunks 3/20 and 4/20 [independent but only 20 questions; full text] ([2511.05991](https://arxiv.org/abs/2511.05991)).
- **Where typed records win outright.** "List all", "is there none" and "what replaced what": 0.98 to 1.00 vs 0.06 to 0.27 for a vector memory tool over 835 typed records, while ordinary relevance and token cost were about equal [vendor-like, proprietary engine; full text] ([2608.13662](https://arxiv.org/abs/2608.13662)). A SQL filter over typed records would probably do the same; that was not tested.

## 5. Time, supersession, contradiction

**Takeaway.** Explicit "replaced by" links plus dates have ablation support. The value of full bi-temporal storage (event time and record time) is still not isolated by anyone. Automatic contradiction detection is only good enough to flag for a person.

- **Best ablation found.** MemoryLACE, BEAM-100K, Qwen3.5-9B: overall 51.9. Without following supersession and contradiction links 46.7 (knowledge update 51.9 to 35.0, temporal 26.3 to 13.8). Without temporal awareness 46.9 (contradiction handling 40.3 to 26.6). Without rerankers 50.7. It uses only merge, supersede and contradict links, not a general graph [author-run; full text] ([2609.03201](https://arxiv.org/abs/2609.03201)).
- **Time-aware reranking of versioned documents:** nDCG@10 gains up to 28.6% relative, but small on the "company" set (0.226 to 0.227 with BM25, 0.197 to 0.230 with a strong embedder). Absolute scores stay below 0.25, so choosing the version valid on a date is unsolved [author-run; full text] ([2609.11572](https://arxiv.org/abs/2609.11572)).
- **Chat updates remain poor:** no system passed 28% on knowledge updates in GroupMemBench; Mem0 scored 4.7 because it appends new statements beside old ones ([2605.14498](https://arxiv.org/abs/2605.14498)). EverMemBench concludes that timestamps alone fail without explicit version meaning; multi-hop was 26% even with the right evidence supplied (abstract, [2602.01313](https://arxiv.org/abs/2602.01313)).
- **Contradiction detection.** On real Wikipedia contradictions the best system reached AUROC 75.1%. At least 3.3% of English Wikipedia facts contradict another fact. Entity confusion is a listed failure mode [author-run, EMNLP 2025; full text] ([2509.23233](https://arxiv.org/abs/2509.23233)). PaperQA2 found 2.34 contradictions per biology paper, 70% confirmed by experts (abstract, [2409.13740](https://arxiv.org/abs/2409.13740)).

## 6. Chunks, context, fusion, reranking, lexical search

**Takeaway.** In order of return: a good embedder, a reranker, natural-boundary chunks with a free context prefix, tuned fusion. An LLM call per chunk is worth it mainly when search is lexical only.

- **"Upgrade the retriever first"** [independent author, plan published in advance; full text] ([2603.23533 v4](https://arxiv.org/abs/2603.23533)). Two corpora:
  - LLM enrichment vs a free "section path" prefix: +8.7 recall points under BM25 (Qasper), +5.5 under untuned hybrid, but only +0.4 to +1.5 with a strong embedder or a reranker.
  - Enrichment and Anthropic-style contextual retrieval were equivalent; the latter used 5.8 to 8.7x more input tokens.
  - Free prefix plus reranker beat LLM enrichment under plain hybrid by 6.3 and 3.4 points.
  - Untuned RRF (k=60) scored *below* its own dense half on Qasper. Late chunking lost 11.4 points there.
  - Limits: retrieval within one paper or a small docs corpus, not a large mixed one.
- **Contextual retrieval, original claim** [vendor: Anthropic; search extract] ([post](https://www.anthropic.com/engineering/contextual-retrieval)): top-20 failures 5.7% to 3.7% with contextual embeddings, 2.9% with contextual BM25, 1.9% with a reranker. Part of the gain is simply hybrid search and reranking.
- **Hybrid plus rerank measured on 23,088 financial queries** [independent; full text] ([2604.01733](https://arxiv.org/abs/2604.01733)). Recall@5: dense 0.587, BM25 0.644, hybrid RRF 0.695, contextual hybrid 0.717, hybrid plus Cohere rerank 0.816. HyDE (0.544) hurt; multi-query (0.640) did not help.
- **Fusion.** A weighted sum of normalised scores beat RRF in and out of domain and needs few labelled examples; RRF is sensitive to its settings [independent; abstract] ([2210.11934](https://arxiv.org/abs/2210.11934)).
- **Chunking method.** For search across a corpus, simple structure-based chunks beat LLM-guided ones; late chunking helped across a corpus and hurt within a document; size correlated only weakly [independent reproduction; abstract] ([2602.16974](https://arxiv.org/abs/2602.16974)).
- **Chunk size.** Recall@5 on Natural Questions rose from 0.43 (64 tokens) to 0.80 (512) and 0.77 (1,024) with one embedder; 0.39, 0.81 and 0.90 with another [full text] ([2505.21700](https://arxiv.org/abs/2505.21700)). Larger chunks contain more by construction, so this overstates the benefit at a fixed token budget.
- **Lexical search on work data.** EnronQA, 103,638 real emails: BM25 recall@5 87.5 vs ColBERTv2 54.1, though questions were written to identify one email, which favours keywords ([2505.00263](https://arxiv.org/abs/2505.00263)). EnterpriseRAG-Bench correctness: BM25 68.8, OpenAI large embeddings 51.4, shell agent 60.6; even on low-overlap "semantic" questions BM25 won, 44.8 vs 32.8 [vendor: Onyx, baselines only; full text] ([2605.05253](https://arxiv.org/abs/2605.05253)).
- **Conflict.** This is the reverse of chat memory, where BM25 trailed dense (59.2 vs 77.9; see the companion notes). Work text is full of names, codes and tickets; personal chat is paraphrased. Ship both and measure.

## 7. Synthesised pages and hierarchical summaries

**Takeaway.** Compiled pages do not make answers more accurate overall. They cut query tokens by about half, help on cross-topic questions, lose details, and are expensive to maintain naively. Treat them as a readable map over raw evidence.

- **Best study: compiled wiki vs raw files** [Amazon, no own product tested; full text; three days old] ([2612.35420](https://arxiv.org/abs/2612.35420)). EnterpriseRAG-Bench subsets, same agent on both:
  - 6 of 8 single-hop comparisons showed no significant difference. Sonnet 4.6 was 3.0 points *worse* on the wiki at 600 docs; Qwen3-32B was 18.8 points better on it at 150.
  - 62 multi-hop questions: recall 0.798 wiki vs 0.827 raw (not significant); 65.9K vs 139.5K query tokens.
  - Facts lost in compilation: 3.0 to 4.0% (Sonnet 4.6, single-hop), 7.6% (multi-hop), 17% rising to 53% (Qwen3-32B with a 16K input limit).
  - Billed compile input for 600 docs was 200.9M tokens and grew as size^1.67; 92% was re-reading the index and existing pages. Capping tokens read per document should make it linear (their argument, untested).
- **Blind compilation can fail badly** [author-run; abstract and intro] ([2605.07068](https://arxiv.org/abs/2605.07068)): 2.14 to 2.32 out of 5 vs 3.46 for raw text, with 53 to 60% catastrophic failures. Testing the wiki with probe questions and putting dropped facts back recovered 80% of the loss in one or two rounds.
- **Positive evidence.** Tencent's LLM-Wiki beat LightRAG by 2.0 to 8.1 F1 on 500-question multi-hop sets [author-run, larger tool budget than baselines; full text] ([2605.25480](https://arxiv.org/abs/2605.25480)). Ablation: no page structure -6.1 to -7.0; no multi-step traversal -11.7 to -13.8; no error log and repair -3.4 to -4.0. On single-document questions it lost to HippoRAG 2 (76.0 vs 78.3). A course wiki won cross-topic questions 9.96 vs 9.49 and lost single-topic 9.73 vs 9.93, because summaries drop details [author-run; RAG arm embedded only the head of each chunk] ([2612.02851](https://arxiv.org/abs/2612.02851)).
- **Catalogue plus one-line summaries** instead of one big index cut cost at equal quality on a real 709-page wiki; human and model graders agreed poorly [pre-registered, single author; abstract] ([2607.04576](https://arxiv.org/abs/2607.04576)).
- **Synthesis can be accurate when each statement is cited from source.** WikiCrow: 13.5% of statements cited but unsupported vs 24.9% for human Wikipedia; precision 86.1 vs 71.2%, about $4.48 per article [author-run, blinded experts; full text] ([2409.13740](https://arxiv.org/abs/2409.13740)). Roughly one statement in seven was still not supported by its citation.
- **Multi-document summaries hallucinate more:** up to 75% of content on average in five 2024-era models, worst near the end; GPT-4o still wrote a summary 44% of the time when the topic was absent [independent; abstract] ([2410.13961](https://arxiv.org/abs/2410.13961)). Older models and a strict measure, so do not carry the number over.
- **Summary of summary.** Merging can amplify errors. Putting source text back in at merge time raised AlignScore from 76.3 to 85.8 (8B model, legal), but lowered overlap with reference summaries [author-run; full text] ([2502.00977](https://arxiv.org/abs/2502.00977)). Repeated LLM rewriting accumulates distortion (translation chains; abstract, [2502.20258](https://arxiv.org/abs/2502.20258)). No study was found that measures factual decay per level or per refresh of a team wiki.

## 8. Benchmarks

| Benchmark | What it holds | Size | Licence (checked 2026-12-24) | Verdict |
|---|---|---|---|---|
| [EnterpriseRAG-Bench](https://huggingface.co/datasets/onyx-dot-app/EnterpriseRAG-Bench) | Slack, Gmail, meetings, Drive, Confluence, Jira, CRM; conflicts, absent answers, completeness | 512K docs, 500 questions, 722 gold docs, 1.4 GB | MIT (code and data) | **Main test, on a subset.** Synthetic; vendor-written, but the vendor stays off the leaderboard |
| [GroupMemBench](https://huggingface.co/datasets/kimperyang/GroupMemBench) | Multi-channel work chat; speaker, updates, ambiguity, abstention | 4 domains of 30,000 messages | Data CC BY 4.0, code MIT | **Second test, one domain** |
| [EverMemBench-Dynamic](https://huggingface.co/datasets/EverMind-AI/EverMemBench-Dynamic) | Multi-party project chat over 1M tokens, 2,400 QA | 83 MB | Apache-2.0 (the Static set is CC BY-NC-SA) | Optional; written by a memory vendor |
| [MuSiQue](https://github.com/StonyBrookNLP/musique) | 2 to 4 hop Wikipedia questions | sample 200 to 500 | CC BY 4.0 | Graph regression test only; not realistic |
| [MultiHop-RAG](https://huggingface.co/datasets/yixuantt/MultiHopRAG) | News; comparison, temporal, unanswerable | 12 MB | ODC-BY | Cheap extra for temporal and abstention |
| [GraphRAG-Bench](https://github.com/GraphRAG-Bench/GraphRAG-Benchmark) | Novels and medical text | about 6 MB of corpora | Code MIT; data card states none | Skip: wrong domain, see section 1 |
| [HERB](https://huggingface.co/datasets/Salesforce/HERB) | Slack, meetings, docs, PRs, people search | 29 MB, 39K artefacts, 815 answerable questions | **CC BY-NC 4.0** | Best size and content; needs a licence decision |
| [EnronQA](https://huggingface.co/datasets/MichaelR207/enron_qa_0922) | Real emails, one inbox at a time | 104K emails, 528K QA, 666 MB | No licence on data card | Use one inbox for email parsing and people resolution; lookups only |
| [ECT-QA](https://huggingface.co/datasets/austinmyc/ECT-QA) | Time-sensitive questions with incremental corpus updates | small | MIT | Optional for time |
| [GroupAssistBench](https://huggingface.co/datasets/tencent/GroupAssistBench) | Real group chats (Chinese) | 80K messages | CC BY-NC 4.0 | Skip |
| [WinSyn](https://arxiv.org/abs/2609.12171) | Email projects, briefings, status reports | 4 teams, about 127 to 181 emails each | Paper CC BY; no dataset found | Copy the question types (briefings, handoffs, action items) |

- EnterpriseRAG-Bench question mix, counted from the released file: 243 of 500 use only Gmail, meetings, Drive, Confluence or Slack; 78 touch Gmail or meetings; 93 need more than one document; 20 have conflicting sources; 20 have no answer.
- No public benchmark tests entity merging, page faithfulness or permissioned sharing on email plus meeting data. No realistic English email-and-meetings set from a real team with an open licence was found.
- Spend evaluation budget on more questions, not repeats: at equal tokens, more questions cut standard error 33% vs five answer reads per question (abstract, [2610.05034](https://arxiv.org/abs/2610.05034)).

## What this means for our design

Inferences from the evidence above, with confidence.

1. **Raw documents are the source of truth; everything else is derived and rebuildable (high).** Entities, links, ontology and pages must point to exact raw passages, and answers must cite raw passages, not pages.
2. **Default search is hybrid with a reranker (high that BM25 must be included; medium that the full stack wins on our data, because no enterprise study tested it against graphs).** Chunk at natural boundaries (message, speaker-turn group, heading) at roughly 500 tokens. Prefix each chunk for free with source, date, people, thread or meeting title and section path. Fuse BM25 and embeddings with tunable weights, rerank the top 50, return about 10 with neighbours. Add LLM-written chunk context only for installs without embeddings or a reranker.
3. **The brain's MCP tools are for an agent to drive (high).** `search` (whole-corpus ranked), `open` (raw source with neighbours), `related` (follow entity links), `list` (exhaustive typed filter by person, project, type and date), `history` (what replaced what). Aim for loops of 2 to 6 calls. Do not rely on file grep beyond about 8,000 documents.
4. **The graph is an index to text, not an answer source (medium-high).** Extract entities and relations once per document, store links with passage IDs, and use them as an extra candidate list and as navigation. No community summaries, and no merged LLM-written entity descriptions in the write path. Keep it only if it beats item 2 on multi-hop questions at equal token budget.
5. **Entity merging is conservative and reversible (high).** Match on strong identifiers first (email address, domain, calendar ID). Use blocking plus an LLM for the rest, with a "same / different / unsure" answer, a threshold set on labelled pairs, a fixed small number of members shown, and refusal when digits differ. Store merges as links with evidence. Send "unsure" to a review list. Expect missed links rather than false ones.
6. **Small seed ontology, growth by proposal (medium).** Start with about 8 to 12 types (person, organisation, project, document, meeting, decision, action, event, topic). Allow a free-text type at extraction, periodically group the leftovers and propose new types with example passages. Never drop a fact because it does not fit.
7. **Time (medium-high).** Every claim carries event time, source time and ingest time. Use `supersedes` and `contradicts` links; show both sides of an open conflict. Contradiction detection only flags.
8. **Pages are for people and for orientation (medium-high).** Build each page from raw claims, never from its previous text or other pages. Cite per sentence, check each sentence against its citation, and probe for dropped facts. Rebuild only pages whose sources changed, with a cap on tokens read per document. Keep a catalogue with one-line summaries. If page and raw text disagree, raw wins.
9. **Deletion must propagate (high as a requirement).** Because derived records depend only on per-document extractions, removing a document can remove its effects without LLM calls, except for rebuilding its pages.

### Evaluation to run locally overnight
- **Corpus A:** EnterpriseRAG-Bench subset of about 7,000 documents (about 8.5M tokens): the 722 gold documents, BM25-mined and embedding-mined near misses, and random filler, with a fixed seed. Development tier of about 1,150 documents (about 1.7M tokens). The published study used the same idea; I did not confirm that its trap list is released, so scores will not be directly comparable.
- **Corpus B:** GroupMemBench, one domain (30,000 messages). **Corpus C:** 200 MuSiQue questions, only to test links.
- **Corpus D, our own (about 100 labelled items):** ambiguous people and organisation pairs, facts that were superseded, a page-faithfulness sample, and delete-then-ask checks. Nothing public covers these.
- **Arms:** BM25; hybrid; hybrid plus rerank; that plus entity links; each one-shot and agent-driven; pages plus raw; and a file-browsing agent. Same reader, same evidence token budget. Run graph and page building on the development tier first, since those dominate cost.
- **Report:** gold-document recall, correctness and completeness by question type, wrong answers on unanswerable questions, stale-answer rate, merge precision and recall, unsupported sentences per page, build tokens per 1,000 documents, query tokens and p95 latency. Use fixed facts-based grading, not pairwise preference; paired bootstrap intervals; hand-check about 50 verdicts.
- **Decision rule set in advance:** keep the graph only if it improves multi-document questions by at least 5 points over agent-driven hybrid plus rerank without lowering lookups. With 93 multi-document questions, smaller differences will not be reliable.

### Not verified
- Numbers marked "abstract" were not checked against tables. Anthropic's figures came from a search extract.
- No enterprise-style study was found that compares graph retrieval with a full hybrid-plus-rerank stack at equal budget. This is the biggest gap, and our own test would fill it.
- No independent isolation of bi-temporal storage; no long-run study of wiki drift; no email-and-meeting entity-resolution accuracy with LLMs.
- The two concerns about RAGSearch and GraphRAG-Bench are my reading of the papers, not confirmed by their authors.
- Licence entries come from repository files and dataset cards, not legal review.
