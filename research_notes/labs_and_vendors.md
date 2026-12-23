# Shared and organisational knowledge: how the labs and leading vendors do it (December 2026)

**Labels.** [Doc] vendor docs or spec. [Src] read in the public repo. [Vendor claim] marketing or a self-reported number. [Secondary] press or third party. [Inferred] my reading.
**Dates.** The date after each link is publication or last update; "acc." means undated, accessed 24 Dec 2026. Most HTML pages were read through a summarising fetcher, so wording is paraphrased; Microsoft Learn, the AWS user guides, the Claude Tag docs, OKF, GraphRAG, Lore and GBrain were read as source text (some truncated).
**Not repeated here.** Personal memory (ChatGPT dreaming, claude.ai memory, Codex, Managed Agents stores and dreams, GitHub Copilot Memory) is in `agent-memory-sdk/research_notes/Portable agent memory system/first_party_memory.md`.

---

## 0. The short version

1. There are three families. **Federated or indexed search** that builds nothing (OpenAI company knowledge, Claude enterprise search, Foundry IQ). **A graph over existing systems** (Microsoft Fabric IQ, Google Knowledge Catalog, AWS Context, Glean, Atlassian, Palantir). **Curated pages or notes** (Claude Tag, Notion Lore, OKF, GBrain, Almanac).
2. The closest vendor match to our brain is **AWS Context** (GA 1 Dec 2026). It has ontology-guided extraction, one reviewed gate for all changes, provenance, MCP tools, and skills derived from agent traces. It is AWS-only and leans towards structured data.
3. The closest open format is **OKF v0.3** (started by Google, now in its own GitHub org): markdown plus YAML with sources, trust tier, status and staleness. It deliberately leaves out typed relationships and validity windows, which we need.
4. The hard unsolved problem is **permissions on merged knowledge**. AWS documents that when two documents with different ACLs describe one entity, the second document's facts about it are silently dropped.
5. The best published evidence (Anthropic, Notion) says curation and structure matter more than access or volume, and that quality decays within weeks without upkeep.

---

## 1. OpenAI

**Company knowledge**
- Search across connected apps (Slack, SharePoint, Drive, GitHub), with several searches per question, date filters, and ranking by recency and quality. Answers cite source snippets. Uses each user's existing permissions. The page describes no index, graph or derived layer. [Doc] https://openai.com/index/introducing-company-knowledge/ (23 Oct 2025)
- At launch it had to be switched on per conversation and could not be combined with web search or charts. Same page. I did not confirm whether that still holds.
- Conflicts are handled at answer time only: it runs more searches and can lay out differing views. Same page.

**ChatGPT Space, Pages and Teams (2026)**
- Space (formerly Library) holds pages, slides and files that people and agents edit together. [Doc] https://learn.chatgpt.com/docs/enterprise/chatgpt-space (acc.)
- Teams (29 Sep 2026) share Pages, whole Spaces, plugins and recurring tasks. Membership does not share chats or app connections. Team tasks run through a service account. [Doc] https://help.openai.com/en/articles/10128477-chatgpt-enterprise-edu-release-notes (29 Sep 2026); https://learn.chatgpt.com/docs/enterprise/teams (acc.)
- **Permission rule worth noting:** linked files keep their own permissions, but anything copied or summarised onto a page is visible to everyone who can see the page. Disconnecting an app does not delete saved content. https://learn.chatgpt.com/docs/enterprise/chatgpt-space (acc.)
- Shared projects pool chats, files and instructions among members; project-only memory seals the project. [Doc, via search summary] https://help.openai.com/en/articles/10169521 (acc.)
- Dots can transcribe meetings into notes and action items stored in Space (22 Dec 2026). Release notes, as above. A dot is personal: only its owner directs it. https://learn.chatgpt.com/docs/enterprise/dots-security (acc.)

**Gap.** I found no OpenAI product that builds a shared entity graph, ontology or self-maintaining wiki. Pages are authored on request. [Inferred from absence]

## 2. Anthropic

**Enterprise search ("Ask Your Org")**
- A shared project that searches live over MCP connectors and cites sources. Anthropic states it does not index connected-service data to serve queries. Users authenticate individually; a custom connector with a shared credential shows everyone what that credential sees. [Doc] https://support.claude.com/en/articles/12489464-use-enterprise-search (acc.)
- Known limits on the page: large sources slow it down, and failed connectors are skipped with a notice.

**Claude Tag: shared memory by place, not person** [Doc] https://claude.com/docs/claude-tag/users/memory.md (acc.)
- Two note levels, channel and workspace. Write rules follow visibility:

| Working in | Reads | Writes |
|---|---|---|
| Public channel | channel + workspace notes | either |
| Private channel | channel + workspace (read-only) | channel only |
| Group DM | its own notes | its own notes |

- Anyone in the channel can read and correct memory. Owners can edit the files. Advice is to keep stable facts, not a log; put long playbooks in a repo; prune weekly with a routine.
- Known leaks: notes saved while a channel was public stay shared after it goes private, and visibility changes apply only after Slack's event is processed.
- In channels Claude acts as its own service account, with access set per channel. https://claude.com/docs/claude-tag/concepts/how-it-works.md (acc.)

**Skills as organisational knowledge**
- Owners provision skills, or members publish to an org library under Open, Requires review, or Off. Reviewers approve an exact version, and later edits need re-approval. Group sharing on Enterprise. [Doc] https://support.claude.com/en/articles/13119606-provision-and-manage-skills-for-your-organization (acc.)

**Best evidence in this whole report: Anthropic's internal analytics agent** [first-party, self-reported] https://claude.com/blog/how-anthropic-enables-self-service-data-analytics-with-claude (3 Jun 2026)
- Accuracy was at most 21% without skills and above 95% in aggregate with them.
- Giving the agent grep over thousands of past queries moved accuracy by **less than one point**. In about 80% of wrong answers the right answer was already in the corpus. The bottleneck was structure, not access.
- Auto-generated metric definitions did **worse** than a smaller human-curated set, because they encoded the ambiguity.
- Without upkeep, accuracy fell from about 95% to about 65% **in one month**. The fix was keeping skills beside the models they describe, with CI flagging changes that skip the skill.
- A scheduled agent reads channels for correction language and opens PRs that owners review.
- Every answer carries a footer: source tier, confidence tier, review status, freshness, owner. It does not raise accuracy; it helps readers judge.
- Three rounds of doc growth in a row were net-negative.
- Caveat: this is warehouse analytics, not email and meeting knowledge.

**Dreams** (covered in the sibling notes) consolidate a store into a new one without touching the input. Useful as a pattern: the output can be reviewed or thrown away. [Doc] https://platform.claude.com/docs/en/managed-agents/dreams

## 3. Google

**Gemini Enterprise knowledge graph** [Doc] https://docs.cloud.google.com/gemini/enterprise/docs/use-knowledge-graph-search?hl=en (acc.)
- Narrow: a property graph whose documented entity is **Person**, with manager and dotted-line relations. A separate Cloud Knowledge Graph supplies public entities. Used mainly to interpret queries. ACL checks apply per entity. Batch syncs can leave it out of date.

**Workspace Intelligence** grounds Gemini in Gmail, Chat, Calendar and Drive under existing permissions, with admin source controls. https://workspaceupdates.googleblog.com/2026/04/introducing-workspace-intelligence-with-admin-controls.html (Apr 2026) [Doc, via search summary]

**Knowledge Catalog** (Dataplex Universal Catalog renamed 10 Apr 2026: https://docs.cloud.google.com/knowledge-catalog/docs/upgrade-dataplex-universal-catalog?hl=en)
- Entries plus typed metadata ("aspects"), a glossary, and a context graph joining schemas, terms, relationships, usage and trust signals. `LookupContext` returns joins, terms and verified queries. [Doc] https://docs.cloud.google.com/knowledge-catalog/docs/about-context (acc.)
- AI drafts descriptions, joins and queries from schemas and query logs. Stewards accept and certify. Agent-drafted overviews require human diff review before publishing. Same page.
- Entity extraction from unstructured files, automated curation and verified queries were Preview at launch; semantic search was GA. https://cloud.google.com/blog/products/data-analytics/introducing-the-google-cloud-knowledge-catalog (23 Apr 2026). No accuracy figures were given.
- Hosted MCP server at `dataplex.googleapis.com/mcp`. https://docs.cloud.google.com/dataplex/docs/mcp-overview?hl=en (acc.) [via search summary]

**Open Knowledge Format (OKF)** [Src] https://github.com/open-knowledge-format/open-knowledge-format/blob/main/SPEC.md (v0.3, 18 Nov 2026; Apache-2.0)
- A directory of markdown files with YAML frontmatter. Only `type` is required. `index.md` gives progressive disclosure, `log.md` holds history. Git is the recommended carrier.
- `sources[]` with author, usage and last-modified signals; body claims cite sources by footnote. It stores signals, **not a credibility score**, because scores are subjective and go stale.
- `generated {by, at}` is kept apart from `verified [{by, at}]`. Trust tier (unverified, machine-confirmed, human-reviewed) is computed. **v0.3 rule: an agent rewrite after a human review drops the page back out of human-reviewed.**
- `status` draft, stable or deprecated; `superseded_by`; `stale_after` as an absolute time.
- Links are untyped. Typed relationships, validity windows, drift signals and a "refuted" event are explicitly deferred (section 12.2). Trust tiers are "not access control".
- It moved twice in 2026 (a Google repo, then a second Google repo, then its own org created 7 Oct 2026), and v0.3 had two breaking changes. Treat it as young. Its example bundles are mostly about data assets, not people and meetings.

## 4. Microsoft

**Work IQ** (Microsoft 365 context layer)
- Three layers: data (Graph, Dataverse, connectors), context (memory, activity signals, semantic index), and skills and tools. [Doc] https://learn.microsoft.com/microsoft-365/copilot/extensibility/work-iq (acc.)
- The semantic index is a lexical plus vector index, at tenant level and user level, trimmed by access. It is not an ontology. SharePoint additions are indexed daily; updates to indexed documents immediately. [Doc] https://learn.microsoft.com/en-us/microsoftsearch/semantic-index-for-copilot (18 Aug 2026)
- **MCP design:** about a dozen generic tools: `fetch`, `create_entity`, `ask`, `retrieve`, `search_paths`, `get_schema` and others. Principles: "fewer tools, more paths", schemas fetched at run time, and policy over scopes. [Doc] https://learn.microsoft.com/microsoft-365/copilot/extensibility/work-iq/mcp/overview (acc.)
- `retrieve` (preview) returns cited markdown and metadata without an answer; `ask` returns a finished answer. Writes are blocked by default by tenant policy. Email, invites and Word text are sanitised against prompt injection and annotated. [Doc] https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/tool-reference (20 Nov 2026)

**Fabric IQ ontology** (preview) [Doc] https://learn.microsoft.com/en-us/fabric/iq/ontology/overview (16 Oct 2026)
- Entity types, properties, relationships, natural-language rules, metrics, namespaces, inheritance, and **bindings** to live tables. The ontology is a virtual layer; a materialised graph is optional and off by default.
- Imports RDF, Turtle and OWL; exports RDF and Turtle. Named versions are created by hand.
- The first design is being retired on 31 Jan 2027, and the new one relaxed it: keyless entities, no dedicated join tables, no automatic instance graph. [Inferred] strict keys and always-on graphs were too rigid.
- The ontology agent (preview): discover, draft, validate, apply. Plan mode is the default and changes need Act mode. Patches keep stable IDs and show each change with its reason. No per-operation undo, and querying a parent type does not return child types. [Doc] https://learn.microsoft.com/en-us/fabric/iq/ontology/how-to-use-ontology-agent (17 Nov 2026)
- The Fabric IQ MCP server does not yet serve ontologies; a separate ontology MCP does. [Doc] https://learn.microsoft.com/fabric/iq/connectors/fabric-iq-mcp (acc.)

**Foundry IQ** (Azure AI Search renamed)
- A knowledge base is a set of sources plus retrieval settings, shared by many agents, each with an MCP endpoint. An LLM plans subqueries, picks sources and returns extracts with citations. ACLs are synced and enforced at query time under the caller's identity. No entity graph of its own; it can call a Fabric ontology. [Doc] https://learn.microsoft.com/azure/foundry/agents/concepts/what-is-foundry-iq (acc.)
- [Vendor claim] about 36% better answers than searching all sources at once https://techcommunity.microsoft.com/blog/azure-ai-foundry-blog/foundry-iq-boost-response-relevance-by-36-with-agentic-retrieval/4470720 (Nov 2025); up to 54% better evidence recall https://techcommunity.microsoft.com/blog/azure-ai-foundry-blog/foundry-iq-improve-recall-by-up-to-54-with-knowledge-bases/4524852 (Jun 2026).
- Permissions copied at ingestion go stale until re-ingested. [Microsoft engineering blog, via search summary] https://devblogs.microsoft.com/ise/sharepoint-doc-level-access/ (30 Apr 2026)

**GraphRAG and LazyGraphRAG**
- GraphRAG's README now says it is **largely in maintenance mode**, accepts no new PRs or features, and explains that frontier models have "changed dramatically" since 2024. Latest release v3.3.0, 8 Oct 2026. [Src] https://github.com/microsoft/graphrag
- LazyGraphRAG builds a noun-phrase co-occurrence graph with no LLM at index time, at about 0.1% of GraphRAG's indexing cost, and spends LLM calls at query time. Tested on one news corpus with synthetic queries and an LLM judge. Added to Microsoft Discovery and an Azure Local preview (note of 6 Jun 2025). [Vendor claim] https://www.microsoft.com/en-us/research/blog/lazygraphrag-setting-a-new-standard-for-quality-and-cost (Nov 2024). No 2026 product update found, and the README does not mention it.

**Documented failure.** From 21 Jan 2026 a code error (CW1226324) let Copilot Chat summarise confidential emails in Sent Items and Drafts despite sensitivity labels and DLP. [Secondary, quoting Microsoft] https://www.theregister.com/2026/02/18/microsoft_copilot_data_loss_prevention/ (18 Feb 2026)

## 5. Amazon

**AWS Context: read this one closely**
- GA 1 Dec 2026 with free graph creation and storage for supported AWS data services. Ontologies, and Snowflake and Databricks catalogs, are Preview. [Vendor] https://www.aboutamazon.com/news/aws/aws-context-launches-free-context-graph-creation (1 Dec 2026)
- **Model.** Each source is paired with one or more ontologies (classes and relationship types) to make a sub-graph. Sub-graphs join through shared types. [Doc] https://docs.aws.amazon.com/context/latest/userguide/building-and-curating-context.html (acc.)
- **Unstructured text.** Extraction is guided by the ontology and yields typed nodes, not free-form ones. https://docs.aws.amazon.com/context/latest/userguide/unstructured-ingestion.html (acc.)
- **Entity resolution** runs in the background. A merge makes one canonical node, links the duplicates to it and **keeps them**. https://docs.aws.amazon.com/context/latest/userguide/what-linking-does-not-do.html (acc.)
- **One gate.** Every change (ingestion, inference, human edit, agent feedback) is a changeset checked against a versioned curation policy, which applies it or holds it for review. Retrieval never sees pending changes. https://docs.aws.amazon.com/context/latest/userguide/cdlc-stages.html (acc.)
- Accepting needs the proposal's `revisionId`, so a decision made on a stale view is refused. https://docs.aws.amazon.com/context/latest/userguide/review-proposals.html (acc.)
- **Skills from use** (Public Preview). Trace analysis needs at least 5 sessions, proposes skills, tests each by running retrieval with it applied, marks it VERIFIED or UNVERIFIED, and drops failures. The default policy holds them for review. https://docs.aws.amazon.com/context/latest/userguide/feedback-how-it-works.html and https://docs.aws.amazon.com/context/latest/userguide/feedback-loop.html (acc.)
- A learning carries a reader list, by default only the user whose session produced it. https://docs.aws.amazon.com/context/latest/userguide/feedback-visibility.html (acc.)
- **Permissions on merged entities: the gap.** A node holds one ACL, so the first document wins. A later document with a different ACL is **refused**, its facts about that entity are missing, and nothing reports it. AWS explains that a union would leak and an intersection would hide too much. If the first document is deleted, the entity goes too. https://docs.aws.amazon.com/context/latest/userguide/source-acls-unstructured-multiple-documents.html (acc.)
- Copied ACLs are backed by a live check with the source before a result is returned; unconfirmed results are withheld. https://docs.aws.amazon.com/context/latest/userguide/source-acls-unstructured-sync.html (acc.)
- **MCP tools:** search entities, traverse neighbours, agentic retrieve, read-only SQL, change sets, accept or reject proposals, `PutTrace`. **Trap:** `tools/list` returns 4 tools per page, so a client that ignores the cursor cannot search or traverse. https://docs.aws.amazon.com/context/latest/userguide/mcp-server.html (acc.)
- [Vendor claim] BBVA went from 54% to 89% in early tests and 97% after corrections; Amazon's internal graph has 9M+ nodes. Launch post above.
- The open-source Context Ontology Accelerator (Apache-2.0) drafts ontologies from documents ("Scan, Model, Serve"). It is a read-only mirror that takes no PRs. https://github.com/aws/context-ontology-accelerator (acc.)

**Amazon Quick** has a *personal* graph per user (people, projects, decisions, terms) with a summary, relationships and provenance per entity. Entities can be renamed, retyped or deleted; deletion cannot be undone. [Doc] https://docs.aws.amazon.com/quick/latest/userguide/knowledge-graph-desktop.html (acc.)
- Its shared knowledge bases sync ACLs every 24 hours by default, check the source live for supported integrations, and return nothing if permissions cannot be evaluated. **ACL support cannot be added to a knowledge base later.** With no co-owner, a base becomes unmanageable when its creator leaves. [Doc] https://docs.aws.amazon.com/quick/latest/userguide/acl-best-practices-kb.html (acc.)

**Bedrock GraphRAG:** vector search first, then graph expansion from matching chunks. S3 only, 1,000 files per source by default (10,000 on request), no control over how the graph is built. [Doc] https://docs.aws.amazon.com/bedrock/latest/userguide/knowledge-base-build-graphs.html (acc.)

**AgentCore Memory:** extracted memories filed under path namespaces by strategy, actor and session. Sharing means choosing a broader path. No entity model. [Doc] https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/memory-organization.html (acc.)

## 6. Glean, Atlassian, Notion, Palantir

**Glean**
- Indexed content plus an "Enterprise Graph" of people, projects, products, customers and processes, and a personal graph per employee. Built by machine learning in a single-tenant environment. The page says quality depends heavily on connectors. [Vendor claim, no metrics] https://www.glean.com/enterprise-context/enterprise-graph (acc.)
- **Permission guidance** [Doc] https://developers.glean.com/libraries/indexing-sdk/permissions (acc.): per-document ACLs plus a separate identity graph, enforced at query time. Never flatten groups into user lists. Never index with a temporary allow-all, since adding permissions later means re-indexing. Test the negative case.
- MCP runs every call as the signed-in user. [Doc, via search summary] https://docs.glean.com/administration/platform/mcp/security (acc.)
- Memory is markdown files with a short summary in context. "Trace learning" proposes workflow improvements that must be tested on later tasks. Glean warns that memory cannot verify current facts. No numbers. https://www.glean.com/blog/memory-enterprise-context (11 Nov 2026)
- Skills follow the open Agent Skills standard, in beta. The post does not say they are derived from use. https://www.glean.com/blog/skills-may-drop-2026 (5 May 2026)

**Atlassian Teamwork Graph:** 150B+ objects and relationships across Atlassian and connected apps, through MCP and a CLI, with source access controls kept. [Vendor claim] 44% more accurate with 48% fewer tokens, no method given. https://www.atlassian.com/blog/company-news/teamwork-graph-team-26 (6 May 2026)

**Notion Lore** (MIT; vendor-built, shared team memory) [Src] https://github.com/makenotion/lore (last push 8 Sep 2026, 206 stars)
- Five linked databases: Projects, Topics, Memories, Entities, Facts. A fact is subject, predicate, object, valid-from, valid-until, confidence, source memory.
- A **closed predicate list per profile**: `is_a`, `has_a`, `related_to` always, plus defaults such as `depends_on`, `owned_by`, `replaces`, `conflicts_with`.
- Agents write a confidence word (certain, likely, speculative). The numeric score belongs to the system: reads raise it, contradictions and neglect lower it.
- Procedures go through propose, then approve or reject. Recurring topics update in place through a topic key. A session starts from a recent digest rather than raw memories. Can read upstream vaults and promote to team vaults with review.
- Evidence [self-reported] https://www.notion.com/en-gb/blog/building-shared-memory-for-ai-agents-in-notion (18 Aug 2026): on 149 paired scenarios memory raised passes from 82 to 102, with 27 gains and **7 harms** (p = 0.0008). The right item surfaced in 91.8% of cases but was applied in 84.0%. In the pilot vault only 55–60% was worth keeping; 15–20% was duplicate and about 13% had no value.
- Notion's product memories are private to each user, but outside agents can read and write them over MCP. [Doc] https://www.notion.com/help/view-your-notion-agent-memories (acc.)

**Palantir Ontology**
- Object types, properties, link types, interfaces, plus **action types**: a named bundle of edits with side effects. [Doc] https://palantir.com/docs/foundry/ontology/core-concepts/ (acc.)
- Two MCP servers. Ontology MCP lets outside agents read objects and write only through predefined actions, bounded by user and application permissions. Palantir MCP changes the schema and cannot write data. [Doc] https://palantir.com/docs/foundry/ontology-mcp/overview/ (acc.); https://palantir.com/docs/foundry/palantir-mcp/ (acc., via search summary)
- Schema changes go through a branch and proposal, approved per resource by an editor of that resource. https://palantir.com/docs/foundry/ontologies/review-ontology-proposals/ (acc.)
- The model is designed by people over mapped datasets. I found nothing saying it is grown from text.

## 7. Startups and the "company brain" label

- YC's Summer 2026 request for startups named "Company Brain": a living map of how a company works, usable by agents as an "executable skills file". [Secondary; official page text not reached] https://modelence.com/yc-rfs-summer-2026/company-brain (2026)
- **GBrain** (Garry Tan, MIT, about 34.6k stars; read 24 Dec 2026) [Src] https://github.com/garrytan/gbrain
  - Markdown is the source; Postgres or PGLite is a rebuildable index; wikilinks and frontmatter become typed edges. Works with no API keys.
  - Self-reported losses, unusually candid: behind plain hybrid search on renamed entities (35.7% vs 55.5%) and changed facts (29.7% vs 53.6%); 16 points behind grep where two sources disagree; behind grep-and-read on chronology and summaries.
  - A research harness (not the product) that marked outdated records and followed citations to corrections raised a benchmark from 50.0% to 94.4%.
  - A derived page with no visibility setting is private, and one built from a private source is hidden from remote callers. https://github.com/garrytan/gbrain/blob/master/docs/architecture/brains-and-sources.md
- **Hyperspell:** one copy of each document with a list of who may see it. It does **not** mirror source permissions, so a restricted folder arriving through a shared integration becomes visible company-wide. Matching personal content waits in its owner's Inbox until shared. [Doc] https://docs.hyperspell.com/core/permissions (acc.)
- **Almanac** (YC S26): connected tools feed one wiki that every teammate's agent reads and writes. https://www.ycombinator.com/companies/almanac (acc.) **Memory Store** (YC Spring 2026): Slack, Gmail and Granola into shared memory plus self-updating briefs over MCP; the launch page mentions no access controls. https://www.ycombinator.com/launches/QPs-memory-store-your-company-s-brain (2026). Both are vendor pages with no evaluations.

---

## 8. Comparison

| Product | Data model | How it changes over time | Permissions | Agent access | Derives skills? | Status |
|---|---|---|---|---|---|---|
| OpenAI company knowledge | none; search over apps | nothing to maintain | each user's own | inside ChatGPT | no | shipping |
| ChatGPT Space | pages and files | people and agents edit | per page; pasted text takes page access | ChatGPT, dots | no | rolling out |
| Claude enterprise search | none; live MCP search | nothing to maintain | each user's own | inside Claude | no | shipping |
| Claude Tag | short notes per channel and workspace | agent writes, anyone corrects | by channel visibility | Slack | no evidence found | public beta |
| Gemini Enterprise graph | property graph, Person only | batch sync | ACL per entity | inside the product | no | shipping |
| Google Knowledge Catalog | catalog entries, glossary, context graph | AI drafts, stewards certify | IAM and source ACLs | MCP, API | verified queries | mixed GA and Preview |
| OKF v0.3 | markdown + YAML, untyped links | git, trust tier, staleness | out of scope | files | playbooks as pages | open spec |
| Work IQ | lexical + vector index, Graph objects, memory | continuous indexing | signed-in user + tenant policy | MCP, A2A, REST | not documented | GA; `retrieve` preview |
| Fabric IQ ontology | typed ontology bound to tables | agent proposes, human applies | workspace + row/column security | ontology MCP, agents | no; rules in prose | preview |
| Foundry IQ | knowledge bases over indexes | scheduled indexing | ACL sync, query-time check | MCP per base | no | mixed |
| AWS Context | ontology-typed graph | changesets + policy + review | node ACL copy + live check | MCP | **yes, tested and reviewed** | GA; parts preview |
| Amazon Quick graph | personal entity graph | auto-ingest, user edits | private to user | inside Quick | no | shipping |
| Bedrock GraphRAG | chunks + entity graph | re-sync | not covered on page | API | no | GA |
| Glean | index + enterprise graph | ML inference | document ACL + identity graph | MCP, API | trace learning proposes changes | shipping, parts beta |
| Notion Lore | memories, entities, dated facts | hooks write, decay, conflict scan | vault-level Notion access | MCP, CLI | reviewed procedures | open source |
| Palantir | typed objects, links, actions | branch and proposal | roles and resource permissions | MCP | no; people define actions | shipping |
| GBrain | markdown pages + typed edges | rewrites plus timeline | source grants, page visibility | MCP, CLI | ships skills | open source |

## 9. Patterns across vendors

- **Search versus compile.** OpenAI and Anthropic search live and inherit permissions for free, but every question starts from zero. Compiling gives structure and pays for it in permissions and upkeep. [Inferred]
- **Changes are proposed and reviewed.** Fabric IQ, Knowledge Catalog, AWS Context, Palantir, Lore procedures and Claude org skills all use this shape. AWS is the clearest: one gate for every kind of change.
- **Schemas start from something.** Fabric begins from semantic models, AWS from supplied or drafted ontologies, Lore from a small predicate list. I found no vendor documenting an ontology that evolves unattended from raw text.
- **The graph is becoming optional.** GraphRAG is in maintenance, Fabric made the materialised graph opt-in, and LazyGraphRAG dropped index-time summaries.
- **Two query styles over MCP:** give me evidence (`retrieve`, search, traverse) and give me an answer (`ask`, agentic retrieve). Strong agents mainly need the first. [Inferred]
- **Skills come from repeated use and need a test.** AWS wants 5 sessions and an evaluation; Glean wants later tasks. Nobody documents deriving dependable skills from emails and documents alone.

---

## 10. What this means for our design

### Adopt
1. **Claims are the unit, not entities or pages.** Each claim holds subject, typed predicate, object or text, valid-from and valid-until, status, and one or more source spans. Pages and graph are views built from claims. This gives provenance, supersession and per-reader views from one structure. (Lore facts; AWS's node-ACL failure.)
2. **Permissions live on sources and flow to claims.** A reader sees a claim if they can read at least one source that independently supports it. A claim inferred from several sources together needs access to all of them. Entities are only identifiers; hide one with no visible claims. Build pages per audience, or tag every line with its audience; never show one blended summary to mixed readers. Unknown means private.
3. **Decide audience at feeding time.** Our input is deliberate, so each brain or space should have a declared audience, and each fed item an explicit one no wider than the feeder confirms. This avoids mirroring Slack or SharePoint ACLs in v1. State plainly that we do not track later permission changes at the source. Store groups by reference, never flattened. Put the ACL field in the schema from day one.
4. **One change gate.** Ingestion, merges, ontology edits, corrections and agent feedback all become changesets with origin, reason, evidence and base revision. A small versioned policy auto-applies low-risk ones (a new claim with a direct source) and holds risky ones (merges, type changes, contradictions, skills). Readers never see pending changes. Stale approvals are refused.
5. **Small seed ontology, evolved by proposal.** Start with about 8 types (person, organisation, project, meeting, decision, document, topic, process) and about 12 predicates plus `related_to`. Extraction may use only the current ontology; what does not fit goes to a parking list. When the list shows a repeated pattern, propose a type with examples and a preview. Keep stable IDs and aliases across renames, and allow parent-type queries to return children.
6. **Reversible merges.** Keep the originals, link them to a canonical entity, and log the reason. Never delete on merge.
7. **OKF-compatible pages as the readable and export form.** Use `type`, `sources`, `generated`, `verified`, `status`, `superseded_by`, `stale_after`, and add our typed relations and validity as extension keys. Copy the rule that an agent rewrite cancels human-reviewed status. Pin a spec version and put it behind an exporter, since OKF is still changing. Exports must pass through the same audience filter.
8. **Few MCP tools, evidence first.** For example `search`, `get` (entity or page), `neighbors`, `history`, `sources`, `describe_ontology`, `propose`. Return claims with citation, date, status, trust tier and conflicts. Keep `ask` optional. Ensure the main tools appear on the first `tools/list` page. Mark raw source text as untrusted.
9. **Corrections, renames and conflicts are first-class tests.** These are where published systems do worst. Ship an evaluation from the start with renamed entities, changed facts, disagreeing sources, timelines, "not known" questions and negative permission cases. Always compare with grep and with plain hybrid search over the raw files.
10. **Upkeep is a feature.** Re-check a page when its sources change, set staleness dates by type, report duplicates and orphans, and name an owner and a second owner per space.

### Avoid
- **Skills made automatically from documents.** Keep them as reviewed `process` pages first. Promote to a skill only with repeated evidence, a passing test and a person's approval; export in the Agent Skills format. A skill inherits the narrowest audience of its evidence.
- **GraphRAG-style community summaries at ingestion**, or any dependency on that library.
- **Rebuilding every page on each input.** Update only pages whose claims changed.
- **A single confidence number presented as truth.** Store signals (source count, dates, reviewer) and compute a tier.
- **Growing pages without limit.** Notion's vault and Anthropic's doc rounds both show that more text can hurt.
- **Claiming to replace live search.** Say when a fact was last supported and let the agent check the source system for current status.
- **Shared service credentials as the default reader identity.** Every query should carry an identity; refuse when it is missing.

### Where we differ, and the honest risk
- Open, agent-neutral and self-hosted; built for email, meetings and documents rather than warehouse tables; per-claim audience. AWS Context, OKF, Lore and GBrain each cover part of this. GBrain is the nearest open-source rival. [Inferred]
- Deliberate feeding cuts noise and permission risk but makes coverage depend on people. No source here measures whether teams keep feeding a brain.

## 11. Could not verify
- How Glean, Work IQ or Atlassian treat permissions on *derived* summaries or inferred entities. Glean's per-sentence ACL statement is marketing copy only.
- Any independent accuracy test of Fabric IQ, AWS Context, Knowledge Catalog, Glean or Teamwork Graph. Every number above is self-reported.
- Whether AWS Context's ontology-guided extraction works well on emails and meetings; the docs reach unstructured text only through Bedrock knowledge bases.
- LazyGraphRAG's 2026 product status, and whether it ships in the open-source library (third parties disagree).
- What OpenAI's enterprise "Use shared memory" role permission covers: https://learn.chatgpt.com/docs/enterprise/higher-education-roles-and-permissions (acc.) lists it without explaining.
- The official YC "Company Brain" text; InfoQ's AWS Context coverage (blocked). Claude Tag, Space and OKF are changing quickly, so re-check before quoting.
- Hebbia, Dust, Sana, Writer, ServiceNow and Salesforce were not researched.
