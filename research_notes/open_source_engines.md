# Open-source "brain" engines: what the code really does (December 2026)

**Scope.** Source-level reading of open-source engines for a deliberately fed team/organisation/topic brain. Already covered in the sibling project and not repeated: engine feature table, LoCoMo disputes, wiki ingest cost, Mem0 junk audit ([open_source_engines.md](https://github.com/levanify/agent-memory-sdk/blob/main/research_notes/Portable%20agent%20memory%20system/open_source_engines.md), [file_and_log_memory.md](https://github.com/levanify/agent-memory-sdk/blob/main/research_notes/Portable%20agent%20memory%20system/file_and_log_memory.md)).

**Labels.** [Src] read in source at the linked commit. [Docs] project's own docs. [Self] the project's own benchmark. [Issue] user or maintainer report. [Paper] paper, read through a summarising fetcher. [Ours] measured here. [Inf] my inference. Stars and issue counts: GitHub API, 24 Dec 2026. No third-party code was run.

---

## 0. Short answers

| Question | Answer | Confidence |
|---|---|---|
| 1. Graph database? | No. Postgres tables + bounded BFS + pgvector are enough. Hubs and path enumeration break it, not row count: capped 3-hop walks stayed under about 25 ms at 1M entities / 5M edges in our test | High for 1-3 hops; low for whole-graph algorithms |
| 2. Entity resolution? | Deterministic ids, then exact/alias, then type-constrained trigram + vector blocking, one batched small-model call for the grey zone, human review band. Reversible links, not merges | High on shape, medium on thresholds |
| 3. Ontology? | A few fixed primitives, versioned packs on top, unknown types stored as candidates and promoted by count plus review | Medium: well argued, barely measured |
| 4. Cheapest good ingestion? | Keep raw text searchable; one combined extraction call per document window; append dated claims; compile pages lazily | Medium-high; best evidence is one synthetic, author-run study |
| 5. What to borrow? | Section 8 | - |

---

## 1. Comparison

Calls are for one ~2,500-token document (two chunks), from code. "+E" = plus calls that scale with extracted facts.

| Project | Licence, stars | Store | LLM calls per document | Entity resolution | Time / contradictions | Types | Permissions |
|---|---|---|---|---|---|---|---|
| **Graphiti** | Apache-2.0, 33.9k | Neo4j, FalkorDB, Neptune or embedded; no Postgres | ~3 +E (up to 2 small calls per new fact) | ids, exact, MinHash, then one batched LLM call | Bi-temporal edges, never deleted; over-invalidates (#1728) | Pydantic types + edge signatures | `group_id` only |
| **Cognee** | Apache-2.0, 34.2k | Ladybug + LanceDB + SQLite; Postgres graph is a demo, production one is paid | 2 per chunk (graph, summary); 1 with `from_extraction` | Id from name; batch cosine ≥0.85 job, no LLM | `FactConflict` nodes a user resolves | OWL/RDF file, fuzzy match | Tenants, roles, ACL per dataset |
| **GraphRAG** | MIT, 37.2k | Parquet + vectors | 1-2 per chunk + summaries + one per community | Exact upper-case name **and** type | None | 4 default types, prompt-only | None |
| **LightRAG** | MIT, 41.3k | Any; plain Postgres tables supported | 1-2 per chunk + merge summaries | Exact name only | None | Prompt list, majority vote | Workspace |
| **HippoRAG 2** | MIT, 4.2k | igraph in memory + vectors | 2 per passage | Never merges; synonym edges at cosine ≥0.8 | None | None (open triples) | None |
| **GBrain** | MIT, 34.6k | Postgres/PGLite + pgvector, about 150 tables | 0 for links; optional facts/takes | Human decides; strict evidence rules | Dated facts, judged at query time, never auto-applied | Schema packs | Per source, folder, page; derived pages inherit |
| **Hindsight** | MIT, 76.0k | Postgres only | 1 per 3,000 characters + background consolidation | Trigram + co-occurrence + recency, no LLM | Observations with evidence counts | Entity labels, light | Per bank, no team ACL |
| **OpenAnkole** | Apache-2.0, 235 | Postgres + pgvector | 1 per window + nightly jobs | Known aliases put in the prompt; merge suggestions | Claims with validity, holder, confidence; triage table | Schema packs | Audience on every claim and chunk |
| **neo4j-labs agent-memory** | Apache-2.0, 634 | Neo4j | 0-1 (local GLiNER possible) | Best documented: score into three bands | Partial | 5 base types, versioned | Not found |
| **Mem0 OSS v3** | Apache-2.0, 70.9k | Vector store | See sibling notes | Exact, else cosine ≥0.95 | See sibling notes | None | user/agent ids |
| **Basic Memory** | **AGPL-3.0**, 5.1k | Markdown + SQLite/Postgres | 0 (the agent writes) | Title/permalink | None built in | `note_type` | Project |
| **llm-wiki-compiler** | MIT, 2.3k, TypeScript | Files | 1 extraction + 1 per affected page | Concept title/slug | Withdraws unsupported claims | `profile.json` types, relations, gates | None |
| **Supermemory company-brain** | Apache-2.0 shell, 1.2k | Cloudflare D1/DO + **hosted Supermemory API** | Hosted | Hosted | Hosted | None seen | Slack channel/private/DM scope |
| **Scout** (Agno) | Apache-2.0, 761 | Live sources + small Postgres | 0 at ingest | None | None | Tables on demand | Per source tool |

Letta and Supermemory core are in the sibling notes: Letta is an agent runtime with git-tracked memory files, not an ingest engine; Supermemory's server is closed. Neither gives us a graph design to study.

---

## 2. Do we need a graph database?

**Who runs a graph on plain SQL**
- **GBrain**: `links` table walked by a recursive, visit-once BFS, with access rules applied at every hop ([links.ts:667](https://github.com/garrytan/gbrain/blob/8fca33937cf8/src/core/engine-sql/links.ts#L667)) [Src].
- **LightRAG**: two plain tables with JSONB properties and a frontier-capped BFS ([pgtable_impl.py:1](https://github.com/HKUDS/LightRAG/blob/b0ca8a0e2af9/lightrag/kg/pgtable_impl.py#L1)) [Src]. It **deprecated Apache AGE** for this, partly because RDS, Cloud SQL, Supabase and Neon do not offer AGE ([LightRAG-API-Server.md:1099](https://github.com/HKUDS/LightRAG/blob/b0ca8a0e2af9/docs/LightRAG-API-Server.md#L1099)) [Docs]. AGE users had reported 3-5 minutes per query at 3,500 nodes / 4,500 edges ([#1277](https://github.com/HKUDS/LightRAG/issues/1277), later fixed by query rewrites) [Issue].
- **Hindsight**: link tables, one-step expansion in SQL ([models.py:132](https://github.com/hindsightai/hindsight/blob/78034bcaeda7/hindsight-api-slim/hindsight_api/models.py#L132)) [Src]. **Basic Memory**: `WITH RECURSIVE` ([context_service.py:619](https://github.com/basicmachines-co/basic-memory/blob/27d302dff188/src/basic_memory/services/context_service.py#L619)) [Src]. **OpenAnkole**: Postgres only ([20260829000500_create_brain_v3.exs:564](https://github.com/AgentBull/open-ankole/blob/0c9f6bc37af8/app/control_plane/priv/repo/migrations/20260829000500_create_brain_v3.exs#L564)) [Src].

**Evidence the other way**
- Graphiti requires a graph store and closed a Postgres driver proposal in Sept 2026: "not planning to add new backends" ([#1781](https://github.com/getzep/graphiti/issues/1781)) [Issue]. That is a maintenance choice, not a performance finding.
- Cognee labels its open Postgres graph a demo ([__init__.py:1](https://github.com/topoteretes/cognee/blob/ca35e580c182/cognee/infrastructure/databases/graph/postgres_demo/__init__.py#L1)) [Src]; it also sells the production version, and the demo misses methods ([#7044](https://github.com/topoteretes/cognee/issues/7044)) [Issue].
- LightRAG's maintainer advised Neo4j "for large-scale deployments" (#1277, Apr 2025), before the plain-table backend existed [Issue].

**What breaks, and when**
- GBrain's old path-enumerating walk took 22 s on a 12-page clique at depth 5. Visit-once BFS cut the same case from 44-91 ms to 4-9 ms, with a 20,000-page cap ([RETRIEVAL.md:470](https://github.com/garrytan/gbrain/blob/8fca33937cf8/docs/architecture/RETRIEVAL.md#L470)) [Self].
- A blog test at 336k nodes: full-tree CTE ~870 ms; a depth-5 walk on a 50k-node random graph ~158 ms; shortest path on a 100k chain over 2 minutes ([dev.to](https://dev.to/ineron/your-postgresql-already-has-a-graph-engine-you-just-have-to-build-it-2ng7)). Hardware not given.
- I found no independent Postgres-against-Neo4j benchmark at our shape and scale, so I measured Postgres alone.

**Our measurement** [Ours]. Postgres 17.7, Apple M4 24 GB, 2 GB shared buffers, warm cache, synthetic skewed graph, average degree 10, caller allowed 10 of 20 scopes, scope checked on every hop, counting only (no text fetched). "Ordinary" = 15 random seeds; "hub" = the 3 biggest nodes. Cells are median / worst, in ms.

| Walk | 100k nodes, 500k edges | 1M, 5M | 3M, 15M |
|---|---|---|---|
| Biggest node's degree (one direction) | 10,687 | 50,118 | 103,948 |
| Edge table with indexes | 55 MB | 550 MB | 1.6 GB |
| Path-enumerating CTE, ordinary, 3 hops | 1.5 / 742 | 3.2 / **4,133** | 6.5 / 216 |
| `UNION` CTE, ordinary, 3 hops | 1.0 / 356 | 2.2 / 373 | 0.4 / 9 |
| Capped BFS, ordinary, 3 hops | 1.2 / 208 | 1.1 / 21 | 1.0 / 2 |
| Path-enumerating CTE, hub, 2 hops | 174 / 283 | 339 / 565 | 906 / **8,222** |
| `UNION` CTE, hub, 3 hops | 419 / 1,681 | 589 / 3,136 | 6,166 / 10,335 |
| Capped BFS, hub, 3 hops | 11 / 53 | 6 / 13 | 62 / 145 |

- Ordinary walks do not care about table size; reaching a hub does. Even capped, the hub walk at 3M nodes rose to 62 ms, and uncapped it took 6-10 s. An uncapped 3-hop walk from a hub touched 349k of 1M nodes, which is useless as an answer anyway.
- "Capped BFS" = one layer at a time, 50 neighbours per node per direction, 5,000 new nodes per layer. The cap silently drops neighbours, so **rank before capping** (recency, evidence count, relation type) and tell the caller it was truncated.
- Limits: single client, no concurrent writes, uniform random other end, small samples, first runs include cache warm-up (the 208 ms). It shows order of magnitude, not capacity.

**Where a graph engine would earn its place** [Inf]: unbounded shortest paths, pattern matching over many hops, or community detection and PageRank over the whole graph. HippoRAG and GraphRAG do those in memory or in batch jobs, not in a graph database, so a worker reading the edge table covers it. Scale check: a 5,000-person firm feeding chosen documents is unlikely to pass a few million edges.

**How much does the graph help at all?** GBrain's relational retrieval switch moved mean R@5 from 0.663 to 0.724 (45 of 435 questions better, none worse), but its reranker undid it on relational questions (hit@1 21/39 to 3/39) until graph rows were pinned ([RETRIEVAL.md:440](https://github.com/garrytan/gbrain/blob/8fca33937cf8/docs/architecture/RETRIEVAL.md#L440)) [Self]. An older "+31.4 points" claim was retracted. EffiRAG, which uses the graph only to locate source passages and answers from raw text, was preferred to LightRAG on 93 of 120 questions (7 lost) at 57% lower cost ([2609.18099](https://arxiv.org/abs/2609.18099), abstract only) [Paper]. **The graph should point at evidence, not replace it.**

---

## 3. Entity resolution

**What each does, exactly**
- **Graphiti** ([dedup_helpers.py:1](https://github.com/getzep/graphiti/blob/2019b9229f3a/graphiti_core/utils/maintenance/dedup_helpers.py#L1)) [Src]: candidates = declared identity property + exact name + cosine ≥0.6, top 15. One exact normalised match merges; several go to the model. Short or low-information names skip fuzzy matching. 3-gram MinHash with Jaccard ≥0.9 merges. Everything left goes into **one** batched model call.
- **Hindsight** ([entity_resolver.py:1180](https://github.com/hindsightai/hindsight/blob/78034bcaeda7/hindsight-api-slim/hindsight_api/engine/memories/pg/entity_resolver.py#L1180)) [Src]: trigram candidates (floor 0.3), numbers must match, score = 0.5 name + 0.3 co-occurring entities + 0.2 recency, merge at ≥0.6. No model. Users still hit fragmentation (one bank with 110,994 entities) and there is no merge or alias API ([#3216](https://github.com/hindsightai/hindsight/issues/3216)) [Issue].
- **neo4j-labs** ([ontology.py:1](https://github.com/neo4j-labs/agent-memory/blob/d41556f1036d/src/neo4j_agent_memory/resolution/ontology.py#L1)) [Src]: block by type; score 0.45 fuzzy + 0.40 embedding + 0.15 context; ≥0.90 merges, 0.85-0.90 creates a pending `SAME_AS` edge ([settings.py:483](https://github.com/neo4j-labs/agent-memory/blob/d41556f1036d/src/neo4j_agent_memory/config/settings.py#L483)), below that is new. Aliases and acronyms short-circuit. A bare prefix ("Apple" / "Apple Bank") can never exceed the review band. It warns that name embeddings mislead: "Acme Bank" / "Acme Corp" scores 0.76, above the true pair "Northwind" / "Northwind Logistics" at 0.73.
- **GBrain** ([entity-identity.ts:1](https://github.com/garrytan/gbrain/blob/8fca33937cf8/src/core/entity-identity.ts#L1)) [Src]: a person decides; companies auto-link only on a shared exclusive id; people need an exclusive id or two independent kinds of evidence with agreeing names. "Different" decisions are stored so a pair is never asked again; every action can be undone. Keyless eval: 77 of 77 merges right, 0 of 676 false, but recall only 19.2% for people and 13.7% for companies ([report](https://github.com/garrytan/gbrain-evals/blob/e0ae7a37dbcc5a10d411f4f5399367119d0b3900/docs/benchmarks/2026-12-01-dedupe-auto-apply-v060793.md)) [Self].
- **OpenAnkole** ([BrainV3.md:236](https://github.com/AgentBull/open-ankole/blob/0c9f6bc37af8/docs/design-docs/BrainV3.md#L236)) [Docs]: before extraction, exact alias matching finds pages the text already names and lists them **in the extraction prompt** with a rule to reuse their slugs. Deduplicates at write time with no extra call. Leftovers become merge suggestions, one row per pair, never automatic.
- **Cognee** ([consolidate_entities.py:1](https://github.com/topoteretes/cognee/blob/ca35e580c182/cognee/tasks/memify/consolidate_entities.py#L1)) [Src]: separate job, same type, cosine ≥0.85, union-find. Transitive chains can over-merge [Inf]; it does have a dry run and a `merged_from` record.
- **HippoRAG** ([HippoRAG.py:1278](https://github.com/OSU-NLP-Group/HippoRAG/blob/d5c8329422e0/src/hipporag/HippoRAG.py#L1278)) [Src]: no merge; synonym edges at cosine ≥0.8 let retrieval cross name variants.
- **LightRAG** ([operate.py:3079](https://github.com/HKUDS/LightRAG/blob/b0ca8a0e2af9/lightrag/operate.py#L3079)) and **GraphRAG** ([extract_graph.py:1](https://github.com/microsoft/graphrag/blob/9f837908c0ca/packages/graphrag/graphrag/index/operations/extract_graph/extract_graph.py#L1)) [Src]: exact name. The most requested fix in both: LightRAG [#1323](https://github.com/HKUDS/LightRAG/issues/1323) (open since April 2025, 37 comments), GraphRAG [#847](https://github.com/microsoft/graphrag/issues/847), [#1718](https://github.com/microsoft/graphrag/issues/1718) (same name, two types, two nodes) [Issue].

**Quality for cost, independent evidence**
- OpenSanctions Pairs (755k expert-labelled pairs; 3,000-pair test) ([2603.11051](https://arxiv.org/html/2603.11051)) [Paper]: production rule matcher F1 85.8 with near-perfect recall but low precision; GPT-5 Nano 89.6 at ~$0.71 per 1,000 pairs; GPT-4o 97.5 at ~$2.71; Claude Opus 4.5 97.8 at ~$8.60; the top three are statistically level. The authors say pairwise matching is near its ceiling and effort belongs in blocking, clustering and review. An 8B open model (76.5) was **worse than the rules**.
- Batching several records per prompt: up to 5x fewer calls with better clustering ([2506.02509](https://arxiv.org/abs/2506.02509)) [Paper].
- Trigram blocking, top 15, one lookup [Ours]: at 1M names 121 ms median at similarity 0.3, 27 ms at 0.5 (worst 749 / 523 ms). At 3M names, 0.3 hit our 20 s limit and 0.5 took 285 ms (worst 1,161). Fine in a background job if blocked by type at 0.5. Synthetic names share many words, so real names should do better.

**Verdict.** Names alone cannot be both safe and complete. Emails and meetings hand us the best keys free: addresses, attendees, domains. Use those first, spend one small batched call on the grey zone, and never auto-merge people on a name. A wrong merge leaks and corrupts; a missed merge is a review item.

---

## 4. Time, contradictions and deletion

- **Graphiti's model is the reference**: `valid_at`, `invalid_at`, `created_at`, `expired_at` and a list of source episodes on every edge ([nodes.py:79](https://github.com/getzep/graphiti/blob/2019b9229f3a/graphiti_core/nodes.py#L79)); old facts are closed, not deleted ([edge_operations.py:771](https://github.com/getzep/graphiti/blob/2019b9229f3a/graphiti_core/utils/maintenance/edge_operations.py#L771)) [Src].
- **Its automatic invalidation is the main known quality problem.** In [#1728](https://github.com/getzep/graphiti/issues/1728) (open) 1,616 of ~3,950 facts were retired; the reporter checked four and three were wrong (an extra duty retired a job title). A second user saw 143 of 887, 49% in one partition. The proposed cure: supersede only when subject and property match **and** the relation holds one value; otherwise mark contested [Issue]. A user who applied a similar guard elsewhere went from 63 to 65 of 71, fixing 4 misses and causing 3 (same thread).
- **GBrain** samples conflicting pairs at query time, caches a model verdict at ≥0.7 confidence, proposes a command and never applies it ([contradictions.md:1](https://github.com/garrytan/gbrain/blob/8fca33937cf8/docs/contradictions.md#L1)) [Docs].
- **Cognee** stores the conflict as an object with the human choice, which survives later reviews and reopens when its evidence disappears ([memory-internals.md:68](https://github.com/topoteretes/cognee/blob/ca35e580c182/docs/memory-internals.md#L68)) [Docs].
- **LightRAG and GraphRAG** have no notion of time. LightRAG also caps an entity at 200 source ids and keeps the oldest by default, so new evidence is dropped ([constants.py:88](https://github.com/HKUDS/LightRAG/blob/b0ca8a0e2af9/lightrag/constants.py#L88)) [Src].
- **Deletion is where provenance pays.** Graphiti removes only facts no other episode supports ([graphiti.py:2337](https://github.com/getzep/graphiti/blob/2019b9229f3a/graphiti_core/graphiti.py#L2337)) [Src]. GraphRAG's update keeps removed documents retrievable ([#2590](https://github.com/microsoft/graphrag/issues/2590)). GBrain can lose a fact two notes state when the older note goes ([#13291](https://github.com/garrytan/gbrain/issues/13291)), and re-extracting an edited page adds reworded copies at cosine 0.86-0.93, under its 0.95 cut-off ([#6333](https://github.com/garrytan/gbrain/issues/6333)) [Issue]. **Claim-to-evidence must be many-to-many from day one.**

---

## 5. Ontology that can grow

- **GBrain schema packs** ([schema-packs.md:1](https://github.com/garrytan/gbrain/blob/8fca33937cf8/docs/architecture/schema-packs.md#L1)) [Docs]: every type maps to one of a few built-in *primitives* (entity, temporal, annotation, concept...), so behaviour hangs on the primitive, not the type name. Unknown types are stored with a warning. `detect` is plain SQL (≥5 pages), `suggest` proposes add, alias or rename, a person promotes. The model-driven suggest step is still a stub [Src]. The base pack went **down** from 24 types to 15.
- **OpenAnkole** copies this shape into tables: packs, types (with primitive), link types (with inverse) ([20260829000500_create_brain_v3.exs:49](https://github.com/AgentBull/open-ankole/blob/0c9f6bc37af8/app/control_plane/priv/repo/migrations/20260829000500_create_brain_v3.exs#L49)) [Src].
- **Graphiti**: allowed relations declared per (source type, target type); violations are renamed to a generic relation, or dropped in strict mode ([edge_operations.py:727](https://github.com/getzep/graphiti/blob/2019b9229f3a/graphiti_core/utils/maintenance/edge_operations.py#L727)) [Src]. It extracts with top-level types first and picks the subtype later, which keeps the prompt small.
- **EDC** ([2404.03868](https://arxiv.org/html/2404.03868v2)) [Paper]: extract openly, write a definition for each new relation, match definitions by embedding, let a model accept or refuse the match, add only if refused. Relation names fell from 529 to 200, 667 to 225 and 204 to 106 on three datasets. Redundancy fell only from about 0.90 to 0.83, so automatic canonicalising slows sprawl without ending it.
- **OAK+MEND** ([2605.29168](https://arxiv.org/html/2605.29168)) [Paper]: keep the ontology out of the prompt, map types afterwards by embedding, call the model only on ties, then repair violations found by rules. Valid triples rose from 63-68% to 97-98%, at 59-79% of the token cost of a per-triple method. Tested only on a Wikidata fragment.
- **Cognee** grounds against an OWL file with string similarity 0.8 ([matching_strategies.py:1](https://github.com/topoteretes/cognee/blob/ca35e580c182/cognee/modules/ontology/matching_strategies.py#L1)) [Src]: useful for importing a company vocabulary, not for growing one.
- **OKF v0.3** requires only `type`, has no central registry and says unknown types must be accepted ([spec repo](https://github.com/open-knowledge-format/open-knowledge-format)) [Docs]. Links are untyped, so typed relations need an extension.

**Verdict.** Sprawl comes from letting extraction mint types. Let it only *propose*: store `raw_type` next to the canonical type, map by definition, promote on count plus review, keep aliases forever, version the pack. I found no project that measured sprawl over months.

---

## 6. Ingestion cost

- **Graphiti**: extract nodes, resolve nodes, extract edges, then per edge a duplicate/contradiction call and a timestamp call if none was set ([edge_operations.py:842](https://github.com/getzep/graphiti/blob/2019b9229f3a/graphiti_core/utils/maintenance/edge_operations.py#L842)) [Src]. Bulk mode now defaults to **one combined node-and-edge call** ([graphiti.py:1044](https://github.com/getzep/graphiti/blob/2019b9229f3a/graphiti_core/graphiti.py#L1044)) [Src]. Users ingesting emails and meetings call the fan-out "very expensive" at scale and ask to bring their own single call ([#1193](https://github.com/getzep/graphiti/issues/1193)) [Issue].
- **GraphRAG**: 1-2 calls per 1,200-token chunk, description summaries, then a report per community ([defaults.py:137](https://github.com/microsoft/graphrag/blob/9f837908c0ca/packages/graphrag/graphrag/config/defaults.py#L137)) [Src]. "Fast" mode uses noun phrases and pays only for reports ([factory.py:1](https://github.com/microsoft/graphrag/blob/9f837908c0ca/packages/graphrag/graphrag/index/workflows/factory.py#L1)) [Src]. **LazyGraphRAG** (indexing at vector-RAG cost, 0.1% of GraphRAG, per [Microsoft](https://www.microsoft.com/en-us/research/blog/lazygraphrag-setting-a-new-standard-for-quality-and-cost/)) is **not in the open-source repo**; the request was closed with "no ETA" ([#1512](https://github.com/microsoft/graphrag/issues/1512)).
- **GBrain**: links from wikilinks, frontmatter and patterns, no model. Extracting opinions from 28,256 pages gave 100,720 takes for $361 (~$0.013 a page), rated 6.8/10, with wrong attribution the main fault ([takes-vs-facts.md:1](https://github.com/garrytan/gbrain/blob/8fca33937cf8/docs/takes-vs-facts.md#L1)) [Self]. **Attribution (who said it, about whom) matters most for email and meetings.**
- **llm-wiki-compiler**: hashes sources, recompiles only affected pages, reuses unchanged extraction snapshots, stages results for review ([ARCHITECTURE.md:1](https://github.com/atomicstrata/llm-wiki-compiler/blob/00652d7f76b7/ARCHITECTURE.md#L1)) [Docs].
- **Scout** and **Klear-Team-Brain** do no ingest-time modelling: live search, or `git grep` over pooled sessions ([README.md:1](https://github.com/Asklear/Klear-Team-Brain/blob/082b3257caf7/README.md#L1)) [Docs]. This is the baseline to beat.

**The most useful experiment found**: GBrain's "bitter lesson" study ([report](https://github.com/garrytan/gbrain-evals/blob/e0ae7a37dbcc5a10d411f4f5399367119d0b3900/docs/benchmarks/2026-12-02-bitter-lesson-memory.md)) [Self]. 24 synthetic company worlds, 300 sessions each (Slack, email, meetings, docs, CRM), four strong readers.

| Setup | All | Renamed entities | Facts that changed |
|---|---|---|---|
| Keyword search over raw text | 83.5% | 56.0% | - |
| Keyword + vectors + reranker | 83.6% | 55.5% | 53.6% |
| **Compact index (entities, aliases, dated claims, ~5% of raw size) + raw** | **86.5%** | **67.4%** | **75.5%** |
| GBrain with fact extraction | 79.3% | 35.7% | 29.7% |

- Vectors added 2.2 points on paraphrases, judged equivalent to none. An index **without** raw text lost detail badly; restoring raw pointers gave +63 points on verbatim questions.
- Haiku 5.5 gained 18.2 points from an index written by Opus, but 1.9 from its own (different world sets, exploratory). A strong model should write the index even if a small one reads it.
- Three of four readers gave the superseded value on 88-96% of changed questions with GBrain's own extraction: a value stated once and repeated in routine notes outweighed one later correction. **Track changes explicitly; do not count mentions.**
- Limits: one author, synthetic data, the author's own product among the arms (it lost, which helps credibility).

---

## 7. Permissions, retrieval and maturity

- Only GBrain and OpenAnkole treat access as part of the data model. GBrain: scope enforced in SQL, `readable_by` per page, pages derived from restricted pages hidden from remote callers, a shared agent limited to what its audience may all see, widening held for approval while narrowing is immediate ([company-brain.md:1](https://github.com/garrytan/gbrain/blob/8fca33937cf8/docs/tutorials/company-brain.md#L1)) [Docs]. OpenAnkole: `audience_scope` on every claim and chunk [Src].
- Graphiti, LightRAG, HippoRAG, Hindsight and Cognee stop at a partition or dataset. That forces one graph per audience and breaks cross-team entities.
- Retrieval has converged: keyword + vector + graph neighbours, rank fusion, reranker, token budget. Differences are small next to extraction and time handling [Inf].
- **Complexity warning.** GBrain has about 150 tables, 2,017 open issues after nine months, long-running red nightly tests ([#6040](https://github.com/garrytan/gbrain/issues/6040)) and a job table that slows at 107k rows ([#12222](https://github.com/garrytan/gbrain/issues/12222)). Open issues elsewhere: Graphiti 614, Cognee 622, LightRAG 329, Hindsight 227, GraphRAG 80, HippoRAG 10.
- **"Company brain" projects seen but not read closely**: TencentDB-Agent-Memory (31.6k stars, wiki + code graph + chat + skills with team/user/agent access), Potpie, Jonex, AIOS team-brain and Lively (both AGPL), Zilobase, Kombo's template. Several are templates or shells over a hosted memory.

---

## 8. What this means for our design

**Store: Postgres only.** pgvector and pg_trgm, no AGE, no graph database. PGLite is a reasonable zero-setup mode; GBrain reports its vector-index build stops around 300K chunks at 1,024 dimensions ([ENGINES.md:55](https://github.com/garrytan/gbrain/blob/8fca33937cf8/docs/ENGINES.md#L55)).

**Core tables (about 12, not 150)**
1. `source` and `document` (immutable raw, content hash, author, audience, occurred_at), `chunk` (offsets, tsvector, embedding).
2. `entity` (canonical name, type_id, raw_type, status), `entity_key` (email, domain, URL, CRM id; unique per kind), `entity_alias`.
3. `identity_decision` (pair, same/different, who, evidence, undone_at). `entity` rows are never deleted; a resolved view maps members to a canonical id.
4. `claim` (subject, relation_type, object entity or value, text, holder, valid_from, valid_to, recorded_at, status active/superseded/contested/withdrawn, superseded_by). A relationship **is** a claim with an entity object, so there is one time model.
5. `claim_evidence` (claim, document, character range, stance). Many-to-many. Deleting a document withdraws only claims with no evidence left.
6. `type_def` and `relation_def` (primitive, definition, allowed ends, **functional or multi-valued**, aliases, pack version, status candidate/active/retired).
7. `page` (compiled markdown, citations, input hash, stale flag), `job`.

**Rules**
- **Traversal**: layered BFS, visited set, at most 3 hops, ranked neighbours then capped, access filter inside every hop, truncation reported.
- **Resolution, in order**: exclusive key; one exact alias of the same type; trigram ≥0.5 or vector blocking within type, top 15; one batched small-model call per document; two thresholds giving merge / review / new. People need a key or two kinds of evidence. Remember "different".
- **Prompt-side dedupe** (OpenAnkole's idea): list the known entities the text already names, with ids, in the extraction prompt.
- **Superseding**: automatic only for the same subject and a *functional* relation with a later `valid_from`. Unknown cardinality becomes contested. Never decide by number of mentions.
- **Access on derived data**: a claim is visible if the caller can read at least one supporting document, its wording comes from one they can read, and only those citations are shown; a page is compiled per audience, or claim by claim, never from mixed audiences.
- **Ontology**: 5-6 primitives in code, a starter pack of 12-15 types, everything else proposed, reviewed and aliased.

**Ingestion, cheapest good path**
1. Store raw and index it. No model. The brain is already useful.
2. Take keys from headers, attendees and links. No model.
3. One combined call per document or thread window (up to several thousand tokens) returning entities, dated claims, holder and quote. Batch API halves the price. At Haiku 5.5's $0.10/$0.50 per million tokens, 3,000 in and 1,000 out is ~$0.0008, or ~$0.80 per 1,000 documents before resolution and pages [Inf, from sibling-note prices]. The Opus-written-index result says to test a stronger model here first.
4. One small call for grey-zone resolution, only when needed.
5. Compile pages when read or on a schedule, from claims, once enough has changed. Never on every document.

**Ideas worth borrowing, in order of value** (ideas only, no code copied)

| Idea | From | Licence |
|---|---|---|
| Bi-temporal claims with a source list; remove by lost evidence | Graphiti | Apache-2.0 |
| Raw text always reachable; compact entity + dated-claim index beside it | GBrain evals | MIT |
| Stored same/different decisions, strict evidence, undo | GBrain | MIT |
| Known entities listed in the extraction prompt; audience on every claim | OpenAnkole | Apache-2.0 |
| Three-band resolution; prefix cap; low-information name guard | neo4j-labs, Graphiti | Apache-2.0 |
| Primitives + versioned packs, count-then-review promotion | GBrain, OpenAnkole | MIT, Apache-2.0 |
| Conflict as a stored, reopenable object | Cognee | Apache-2.0 (its Postgres graph is commercial) |
| Definition-based matching of types and relations; repair by rule | EDC, OAK+MEND | papers |
| Line-range citations, review queue, incremental recompile | llm-wiki-compiler | MIT |
| Export and import as OKF, with our own extension for typed relations | OKF | Apache-2.0 |
| Pin graph hits past the reranker | GBrain | MIT |

Avoid reading-then-reimplementing closely from **AGPL/GPL** projects: Basic Memory, Lively, AIOS team-brain, nashsu/llm_wiki, inkeep/openknowledge.

**Test before trusting this**: (a) raw hybrid search alone against raw + claims on our own fed documents, since that baseline is strong; (b) false-merge rate on people sharing names; (c) wrong-supersede rate on additive facts; (d) types added per 1,000 documents; (e) walk latency with real skew and concurrent writes.

---

## 9. Not verified

- No engine was run; quality numbers are the projects' own or from papers read through a fetcher. OpenSanctions, EDC and OAK+MEND figures were not checked against the PDFs.
- LLM call counts come from reading code paths, not from traces.
- No Postgres-against-graph-database comparison on equal data. Ours is Postgres only, synthetic and single-client.
- No multi-month evidence on type sprawl in any project.
- GBrain and OpenAnkole permission behaviour was read in docs and schema, not tested.
- TencentDB, Potpie, Jonex, Zilobase and Kombo were not read beyond their README or search listing.
