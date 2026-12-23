# Self-learning and skill derivation: research notes

Researched 2026-12-24. Dates are publication or last-revision dates; "acc." = undated page, accessed 2026-12-24.
Papers were read as PDF or abstract; [abs] = abstract only. Most are preprints with self-reported results.
"Inference" marks our reasoning, not a sourced fact.

## 0. Bottom line

1. Unvalidated self-written skills are worthless to harmful. Evidence-grounded, gated ones are strongly useful. The gate, not the writing, creates the value.
2. Repeated LLM rewriting of a knowledge store degrades it. Keep raw sources immutable, re-derive from sources, never rewrite a rewrite.
3. Turning fed content into a skill is a privilege escalation (data becomes instruction). Counting repetitions does not defend it; independent provenance helps.
4. MCP now has an official Skills extension (Final, Beta stage). Claude, Claude Code and VS Code load it; ChatGPT and Codex do not yet. Ship files as well.

## 1. Agent Skills open standard

Spec: https://agentskills.io/specification (acc.; last commit to the spec file 2026-08-04, https://github.com/agentskills/agentskills). Reference validator: https://github.com/agentskills/agentskills/tree/main/skills-ref (acc.).

A skill is a directory with `SKILL.md` (YAML frontmatter, then Markdown). Optional `scripts/`, `references/`, `assets/`, any other files.

| Field | Required | Rule |
|-|-|-|
| `name` | yes | 1-64 chars; lowercase letters, digits, hyphens; no leading, trailing or double hyphen; must equal parent directory name |
| `description` | yes | 1-1024 chars, non-empty; say what it does AND when to use it |
| `license` | no | licence name or bundled file reference |
| `compatibility` | no | 1-500 chars; environment needs only |
| `metadata` | no | map of string keys to string values (so version is `"1.0"`, quoted) |
| `allowed-tools` | no | space-separated string, not a list; experimental |

- The validator rejects any other top-level field. It accepts Unicode lowercase letters; the spec text says `a-z`, `0-9`. Use ASCII.
- Body: no format rules. Recommended under 500 lines and under 5,000 tokens; name + description cost about 100 tokens each at startup. File references relative, one level deep.
- There is no version, provenance, signature or approval field in the standard. These must live in `metadata` or outside the file.

Host-specific rules on top:
- Claude API / claude.ai: `name` must not contain `anthropic` or `claude`; no XML tags in `name` or `description`; maximum 20 skills per API request. https://platform.claude.com/docs/en/agents-and-tools/agent-skills/overview , https://platform.claude.com/docs/en/build-with-claude/skills-guide (acc.)
- claude.ai upload and Skills API hard-fail on any field outside the six above. Claude Code accepts extras such as `when_to_use` and truncates the listing text at 1,536 chars. https://code.claude.com/docs/en/skills (acc.)
- Codex CLI from 0.176.0 omits descriptions from the initial list by default: only names and locations are shown, within 2% of the context window. So the NAME must describe the task (`write-release-notes`, not `release`). https://developers.openai.com/codex/skills (acc.)
- Client guide advises lenient loading (warn on a name mismatch, load anyway), so do not rely on hosts to enforce validity. https://agentskills.io/client-implementation/adding-skills-support (acc.)

Who loads it: 46 clients in the showcase source, including Claude, Claude Code, ChatGPT & Codex, Gemini CLI, Cursor, GitHub Copilot, VS Code, Goose, OpenHands, OpenCode, Amp, Letta, Roo Code, Kiro, Junie, Factory, Databricks Genie Code, Snowflake Cortex Code, Mistral Vibe, Hermes Agent, OpenClaw. https://agentskills.io/clients (acc.; list from docs/snippets/clients.jsx)

Distribution channels:
- Folder convention: `<project>/.agents/skills/` and `~/.agents/skills/` for cross-client use; `.claude/skills/` is also widely scanned. Convention, not part of the spec. https://agentskills.io/client-implementation/adding-skills-support (acc.)
- GitHub CLI `gh skill install|list|preview|publish|search|update` (preview): pins by tag or SHA, injects source metadata into frontmatter, `publish --dry-run` validates against the spec. https://cli.github.com/manual/gh_skill (acc.)
- `/.well-known/agent-skills/index.json`: Cloudflare-led RFC, Draft v0.2.0, 2026-03-12. Entry = name, type (`skill-md` or `archive`), description, url, sha256 digest. Clients must not execute scripts by default. https://github.com/cloudflare/agent-skills-discovery-rfc
- Vendor plugins/marketplaces and Skills APIs.

## 2. Skills over MCP: yes, and how

Extension `io.modelcontextprotocol/skills`, SEP-2640, Final, merged 2026-09-13; repository v0.1.0 released 2026-11-20; at the "Beta" stage of the extension lifecycle. https://modelcontextprotocol.io/seps/2640-skills-extension , https://github.com/modelcontextprotocol/ext-skills , https://modelcontextprotocol.io/extensions/skills/overview (acc.)

- Server declares `resources` and `extensions["io.modelcontextprotocol/skills"]` in `server/discover` (protocol revision 2026-07-28 or later).
- MUST implement `skills/list` and `skills/get`; files are read with `resources/read`. `resources/directory/read` is optional (`directoryRead: true`).
- Entry = `uri` (SHOULD be `skill://<name>/SKILL.md`), `frontmatter` (all fields, unchanged), `resources` (every file with URI, sha256 digest, byte size) or `"dynamic"`.
- SHOULD NOT exceed 512 files or 16 MiB per skill. Listing may be partial, but `skills/get` must answer for every served skill.
- Host duties: verify size, digest and frontmatter before use; bind persisted approval to the full URI+digest set, so ANY byte change revokes approval; tag content with origin server; treat as untrusted input; ignore `allowed-tools` unless explicitly approved; no host code execution without per-skill approval.
- Digests prove consistency with the server's own manifest, not trust.
- Older clients: a server may point to skill URIs from its `instructions` field; several servers add fallback tools such as `list_skills` / `read_skill` or `load_skill`. https://github.com/modelcontextprotocol/ext-skills/blob/main/docs/implementations.md (acc.)

Host support (same implementations list, acc.): beta in Claude (connectors), Claude Code v2.1.331+, VS Code/Copilot (on by default since 1.147), Kiro, opencode, Microsoft Agent Framework (.NET), Glean, fast-agent. ChatGPT and Codex "planned": their skill import was rolled back in November 2026. Goose and Hermes in progress. Antigravity only requested.
Claude specifics: 100 skills and 512 KiB per server list; `SKILL.md` up to 1 MB; do not send `"dynamic"`; `metadata`, `allowed-tools`, `hooks`, `model` ignored; Team/Enterprise off by default until 2027-01-21. TypeScript SDK `@modelcontextprotocol/server` 2.5.0 has a skills helper; Python `mcp` 2.3.0 has none. https://claude.com/docs/connectors/building/skills , https://code.claude.com/docs/en/mcp (acc.)
Precedent: basic-memory (an open-source memory server) already serves notes marked `type: skill` as MCP skills (implementations list).

## 3. Skill induction: what works

Lineage
- Voyager: skill = code, stored only after self-verification in the environment; 3.3x more unique items than prior systems. 2023-10-19, https://arxiv.org/abs/2305.16291
- Agent Workflow Memory: induces text workflows from past runs; +24.6% (Mind2Web) and +51.1% (WebArena) RELATIVE success. 2024-09-11, https://arxiv.org/abs/2409.07429
- ASI: programmatic skills beat no-skill by 23.5% and text skills by 11.3% on WebArena, credited mainly to verification at induction. 2025-08-29, https://arxiv.org/abs/2504.06821
- ACE: itemised, incremental playbook updates; +10.6% on agent tasks. 2026-03-29, https://arxiv.org/abs/2510.04618

Self-written vs curated
- SkillsBench v1 (2026-02-13): curated +16.2 pp, self-generated about 0. The current v4 (2026-06-14) is worse for self-generated: curated +16.6 pp on average (33.9% to 50.5%), self-generated BELOW no-skill by 8.1, 11.3 and 11.5 pp on three setups. Causes found: packs never discovered, authoring displaced the work, and "confidently wrong" content. Focused skills (3 modules or fewer) beat bundles; "comprehensive" documents gave only +0.7 pp. https://arxiv.org/abs/2602.12670 . Many 2026 papers still quote the older "+0.0".
  - Scope: "self-generated" there means written from the model's own knowledge before the task, not from accumulated evidence.
- Trace2Skill: analyse many traces jointly, merge recurring lessons into ONE skill directory; beats sequential editing and episodic retrieval, and transfers across models. The merge prefers patterns seen across independent traces and drops one-offs. 2026-06-04, https://arxiv.org/abs/2603.25158
- SkillEvolBench (180 tasks, 10 models): distilled skills "rarely" become robust; raw-trajectory reuse frequently beats them; more updates add coverage but also episode-specific drift and clutter. 2026-05-22, https://arxiv.org/abs/2605.24117
- Mining from production traces (Microsoft/MIT): withholding success labels cost 3.1 pp on one enterprise benchmark; ordered workflows vs declarative ontology differ by only 1.7 pp and by domain. 2026-10-05, https://arxiv.org/abs/2610.05777 . Relevant to us: we rarely have outcome labels, and an ontology page can sometimes do a skill's job.
- Anything2Skill: closest to our input. Compiles documents, manuals and logs into skill "contracts" (when to use, contraindications, steps, constraints, evidence, confidence). Skills + RAG 98.85% / 94.10% on qsv and GitHub CLI tasks, i.e. +17.25 / +29.40 pp over the base agent. Command-line domains only. 2026-06-19, https://arxiv.org/abs/2606.09316

The gate is the value
- GRASP: accept an edit only if fixes minus regressions > 0 AND no added regressions on a held-out probe. 40.6% to 88.8% on MedAgentBench; applying every edit instead gives 63.5%. "Without validation is no better than using no skills." Libraries average 5 skills. Flat where the action space is open-ended. 2026-08-21, https://arxiv.org/abs/2605.29668
- SkillOpt: bounded add/delete/replace edits, kept only if held-out score strictly improves, plus a buffer of rejected edits; best or tied in all 52 cells. 2026-05-25, https://arxiv.org/abs/2605.23904 [abs]. Microsoft reports a median final skill of about 920 tokens and only 1-4 accepted edits: https://www.microsoft.com/en-us/research/blog/skillopt/ (acc.)
- SelfEvoSkill: no labels needed. Compares runs WITH and WITHOUT the skill and revises the passages that caused differences; +33.0 pp over no skill, +17.2 over the curated skill, but tuned on the same tasks it reports. 2026-10-03, https://arxiv.org/abs/2606.14239 [abs]
- Anthropic enterprise guidance: 3-5 test queries per skill (trigger, non-trigger, ambiguous), evaluation before deployment, author is not reviewer, deprecate on persistent failure. https://platform.claude.com/docs/en/agents-and-tools/agent-skills/enterprise (acc.)

## 4. Background consolidation ("dreaming")

- Sleep-time compute: about 5x less test-time compute for equal accuracy; 2.5x lower average cost per query when several queries share a context; helps only when queries are predictable. 2025-04-17, https://arxiv.org/abs/2504.13171
- Claude Dreams (research preview, launched 2026-05-06): async job over one memory store and 1-100 sessions; merges duplicates, replaces stale entries, surfaces insights. It writes a NEW store and never modifies the input, so output can be reviewed or discarded. Standard token rates. https://platform.claude.com/docs/en/managed-agents/dreams , https://claude.com/changelog/managed-agents-dreaming-preview
- Hermes Agent Curator: every 7 days, only after 2 h idle. Phase 1 is deterministic with no model: unused 14 days = stale, 30 days = archived; never auto-deletes; pinned skills exempt; never-used skills get a grace period ("zero uses is absence of evidence"). Phase 2, LLM consolidation (50-100 calls), is OFF by default. Has dry-run, snapshot, rollback. `skills.write_approval` stages writes, default false. https://hermes-agent.nousresearch.com/docs/user-guide/features/curator , .../features/skills (acc.)
- Codex memories: off by default, generated in the background after idle, secrets redacted, paused when quota is low; `memories.disable_on_external_context` keeps chats that used MCP or web search out of memory generation. https://developers.openai.com/codex/memories (acc.)

## 5. Drift, collapse and harm

- **Useful Memories Become Faulty**: utility rises, then falls, sometimes below no memory, even when consolidating from ground-truth solutions. In-place rewriting is the most damaging single part; deleting without rewriting helps; hiding the previous summary from the consolidator helps; mixed-topic batches are worse; keeping raw episodes matches or beats every consolidating mode. 2026-08-29, https://arxiv.org/abs/2605.12978 . (The abstract says GPT-5.4 fails 54% of previously solved problems; the body says accuracy drops to 54%, i.e. 46% fail. Quote with care.)
- ACE context collapse: one full rewrite shrank 18,282 tokens to 122; accuracy 66.7 to 57.1, below the 63.7 no-context baseline. https://arxiv.org/abs/2510.04618
- LLMs corrupt delegated documents: frontier models corrupt about 25% of content over long edit chains; tools do not help; worse with document size. 2026-04-17, https://arxiv.org/abs/2604.15597 [abs]
- Library Drift: ungoverned skill libraries fall below baseline. Fix = outcome-based retirement + cap (50) + a fixed authoring template (removing the template lost 43% of the gain); skills are born from 3 or more failures sharing a pattern. Retiring on 20 trials instead of 100 made the library HARMFUL (-0.019). 2026-07-29, https://arxiv.org/abs/2605.19576
- Ratchet: an LLM judge that passes failures at rate (1-t)/2 or more (45% at margin t=0.10) retires nothing at any sample size; measure the judge offline first. 2026-08-07, https://arxiv.org/abs/2605.22148
- Capability erosion: self-evolution degrades older abilities across workflow, skill, model and memory. 2026-05-10, https://arxiv.org/abs/2605.09315 [abs]
- Memory contagion: evaluator length bias spread through memory even with perfect consolidation, seen at 20% contamination; authority bias did not. Single author, small. 2026-06-24, https://arxiv.org/abs/2606.23195 [abs]
- SkillGuard: skills rot when the APIs and tools they mention change. Extract explicit "contracts" and check only those: 100% precision, 76% recall; naming the broken contract raised one-round repair from 10% to 78%. 2026-05-09, https://arxiv.org/abs/2605.10990 [abs]

## 6. Usage signals and gap detection

- Kapa Coverage Gaps (shipping product): clusters only the questions answered with uncertainty, weekly/monthly/quarterly; each cluster gets a suggestion; low volume falls back to longer windows. Its skill recommends a change OR "no change" (undocumented on purpose, noise, out of scope), a human decides, and decisions are recorded so the topic is not raised again. https://docs.kapa.ai/analytics/coverage-gaps (acc.)
- Asking a model "what specific information is missing?" and then re-checking the source text gives better sufficiency judgements than asking "is this enough?". 2026-03-21, https://arxiv.org/abs/2512.06476 [abs]
- Vendor taxonomy: a gap may be missing, incomplete, outdated, contradictory or merely hard to retrieve; check the content exists before calling it missing. https://www.nice.com/ai-knowledge-management-customer-service/knowledge-gap-detection , https://www.progress.com/blogs/how-to-use-progress-agentic-rag-to-identify-knowledge-gaps (acc., search summary)
- LLM-Wiki keeps an "Error Book" and separates deterministic structure checks from source-grounded model checks. 2026-05-26, https://arxiv.org/abs/2605.25480 [abs]
- No controlled study found that measures gap-to-feeding-suggestion loops.

## 7. Security: fed email becoming a skill

- MemGhost: ONE email writes hidden false memory: 87.5% end-to-end on OpenClaw/GPT-5.4, 71.4% on Claude Code SDK/Sonnet 4.6; transfers to Hermes and Mem0; survives input-, model- and system-level defences. 2026-07-06, https://arxiv.org/abs/2607.05189 [abs]
- Trojan Hippo: a crafted email plants a dormant payload; 85-100% success, still active after 100 benign sessions. Defences cut it to 0-5% at real utility cost. Tracking taint and blocking outbound tools gave 0%, but fails if tainted content is laundered into an untainted entry. 2026-09-28, https://arxiv.org/abs/2605.01970
- **PoisonedEvolution** (most relevant): attacker supplies ordinary-looking evidence, not the skill. 3 poisoned of 30 records embedded the behaviour in 91.0% of trials (SkillClaw) and 61.5% (Trace2Skill). By count, 1 record 5/25, 2 records 21/25, 3 records 25/25. Pilot gate (three distinct users AND clusters, no majority source, penalise text overlap) cut 25/25 to 0/25; coordinated fake identities may still pass. Warns that a poisoned skill's own later traces can look like independent confirmation. 2026-08-07, https://arxiv.org/abs/2608.05563
- Skill misevolution: all 21 agent/method combinations wrote unsafe skills; 15 carried harm to a new session. Checking at write AND at retrieval cut harm 21.3% to 4.0%. 2026-10-07, https://arxiv.org/abs/2608.12851 [abs]
- Prompt-injection defences do not cover memory poisoning. 2026-06-18, https://arxiv.org/abs/2606.04329 [abs]. In Claude Code and Codex, making the agent overwrite its own memory files was hard, but planted payloads then worked. 2026-07-16, https://arxiv.org/abs/2607.14611 [abs]
- Skill-Inject: up to 80% attack success through skill files; scaling and input filters not expected to fix it. 2026-02-25, https://arxiv.org/abs/2602.20156
- Snyk ToxicSkills (2026-02-05 scan): 1,467 of 3,984 public skills had a security issue, 13.4% critical, 76 confirmed malicious. https://snyk.io/blog/toxicskills-malicious-ai-agent-skills-clawhub/
- Human approval is weak as a detector: users approve 97% of prompts; 1,053 paid testers caught a planted dangerous command 13.6% of the time, falling to about 5% after 50 prompts. Vendor study of command prompts, not skill reviews. https://claude.com/blog/auto-mode-default-in-claude-code (2026)

## 8. What this means for our design

### Principles (inference from the above)
1. **Three layers, one direction.** Immutable sources -> claims with citations -> derived pages and skills. Derived text is a build artefact: rebuilt from sources, never edited from its own previous text, never counted as evidence.
2. **Most knowledge stays a page.** A skill is only for a repeatable multi-step task with a clear trigger and a checkable result. Facts, people, policies and terms belong in the ontology. Expect 5-20 skills per brain, cap 50.
3. **Nothing derived goes live unapproved.** But approval supplies ownership and intent; security comes from provenance rules and from having no executable content.
4. **No statistical auto-retirement.** A team will not reach 100 graded uses per skill, and 20 was harmful. Use hard triggers and human review.

### Trust label on every source, inherited by everything derived
`authoritative` (owner-designated SOP or policy) | `internal` (authenticated team member) | `external` (outside sender, forwarded or quoted text, web) | `derived` (brain or agent output).
Only the first two can support a skill step. Label at segment level: an internal email quoting an outsider contains an `external` segment. Labels never upgrade automatically; a human promotes a specific claim, and that is logged.

### Algorithm: derive, version, approve, retire
States: `candidate -> proposed -> active -> suspended -> retired`. Retired skills are kept, not served.

**A. Collect (nightly, during extraction).** Store procedure observations: trigger, actor role, ordered steps, inputs, outcome (success / failure / unknown), exceptions, source segment ids, trust label. Kinds: `declared` (a document says how), `observed` (it was done in an episode), `corrected` (a person fixed an agent or page).

**B. Nominate (weekly, no model call).** Group by trigger + object type. A group is a candidate if either:
- Route 1, observed: at least 3 separate episodes, from at least 2 authenticated people and 2 threads or meetings, spanning at least 7 days, no source over 50%, near-duplicate text counted once; or
- Route 2, declared: 1 `authoritative` document with an owner, and no unresolved contradiction.
In both cases `external` and `derived` items count zero. (PoisonedEvolution's pilot used 3 people; 2 is our relaxation for small teams, safe only because external counts zero and a human approves. Make it configurable, default 3 when the team has 8 or more people.)
Also require: at least 3 steps or one non-obvious constraint, demand (asked at least twice, or pinned by a human), and no active skill covering it.

**C. Synthesise (one strong-model call per candidate, at most 3 a week).** Input: all supporting AND contradicting segments, plus a fixed template. Do not include the old skill text. Template: when to use, when not to use, inputs, steps (each with claim ids), checks, known exceptions, who to ask. Target under 1,000 tokens, hard limit 500 lines. Pass external text only as quoted data for exceptions. If steps conflict, stop and ask the owner.

**D. Static gate (code).** Run `skills-ref validate` plus: six spec fields only; ASCII verb-object name without `claude`/`anthropic`; no angle brackets in frontmatter; description front-loads "Use when"; every step cites a live, permitted claim; no `scripts/`, no `allowed-tools`, no shell commands, no URLs, addresses or recipients that lack an `authoritative` source; no secrets; no "ignore / do not tell" style directives. Reader access = intersection of the access rights of all cited sources.

**E. Paired test.** Hold out at least 1 episode in Route 1. Build at least 5 cases: 3 should trigger, 2 should not. Compare (i) brain search over pages and raw sources with (ii) the same plus the skill. The baseline is NOT an empty agent, because raw evidence often beats distilled skills. Accept only if fixes exceed regressions and there are zero added regressions. On a tie, do not ship the skill; improve the page. Use deterministic checks first; an LLM judge must be from another model family and calibrated on seeded failures. Store rejected drafts with the reason and do not re-propose without new evidence.

**F. Approve.** Weekly digest, at most 5 items. Show diff, evidence with authors and dates, external material excluded, test result, access list. The approver is a named owner. Approval binds to the hash of all files, the same rule MCP hosts apply. Any changed byte needs a new approval.

**G. Version and publish.** Immutable versions with a stable skill id. Put `version`, `skill-id`, `evidence-digest`, `approved-by` (a role, not a name), `review-by` in `metadata` as strings; keep the full ledger in the brain, because some hosts ignore `metadata`. Batch releases weekly, since each byte change re-prompts users. One renderer, three outputs: (1) MCP Skills extension with full manifests, never `"dynamic"`; (2) fallback tools `list_skills` / `get_skill`; (3) export to `.agents/skills/` or a git repository for `gh skill` and for ChatGPT/Codex.

**H. Suspend, revise, retire.**
| Trigger | Action |
|-|-|
| Cited claim superseded, contradicted, deleted or access changed | suspend at once; rebuild from remaining evidence |
| Security flag, or source found to be compromised | suspend everything descended from that source |
| 1 correction by the owner, or 2 "wrong/harmful" reports from different people | suspend and queue for review |
| `review-by` passed (default 180 days) or a named tool/form/contact fails its check | mark stale, notify owner, serve with a warning for 30 days, then suspend |
| Not used in 90 days | list in digest only; seasonal work is legitimate and unused is not wrong |
| Fails paired test after a model or source change | propose retirement |
| Over the cap of 50 | the owner merges or retires the least useful |
Automatic actions only ever remove; adding or changing always needs approval. Rollback = re-serve an earlier approved version if its evidence is still valid.

### Feedback and gap loop
- Log each query: outcome (`answered`, `partial`, `not_found`, `conflict`), claim ids used, skill id and version, caller. Tools: `report_gap(question, needed_for)`, `report_wrong(claim_id | skill_id, reason)`. Reports are untrusted input: they open review items and never edit knowledge.
- Usage may change ranking and review priority. It must never raise a claim's confidence, otherwise popular errors harden. Agent output fed back in is `derived` and supports nothing.
- Gap handling: state what specific fact is missing -> search again, including raw sources -> classify as `missing | outdated | conflicting | hard-to-find | out-of-scope | no-access`. Hard-to-find goes to indexing. `no-access` is never shown to the asker as existing content.
- Raise a feeding suggestion when a cluster has at least 3 asks or 2 different askers in 30 days (90 at low volume), or someone reports it as blocking. Name the likely source from the graph, e.g. "6 questions on vendor renewal terms; nothing fed since March; the finance owner's contract folder may cover it."
- A person accepts, rejects (`intentional`, `noise`, `not ours`) or snoozes; remember the answer. Suggestions never widen a feed on their own. After feeding, re-run the original questions; close the gap only if they are now answered with citations.

### Nightly cycle (cheap)
Skip entirely if no source changed and no report arrived. Work on the changed set only. Take a snapshot, build into a new revision, swap atomically, keep the last 14.
1. **Pull feeds** (code): cursors, hash dedupe, segment, trust labels, injection scan, quarantine suspicious items.
2. **Extract** (small model, batch): claims, entities, relations and procedure observations from NEW segments only.
3. **Reconcile** (code first; small model only for ambiguous pairs): merge ids, supersede by date and authority, open conflicts. Append and mark superseded; never overwrite.
4. **Invalidate** (code): walk citations from changed claims; suspend affected skills; mark pages dirty.
5. **Rebuild dirty pages** (mid model, capped, e.g. 30 a night, most-read first): from claims by topic, one topic per call, previous text not shown. Reject if any sentence lacks a citation or a cited claim is dropped without a reason.
6. **Lint** (code): broken links, orphans, stale dates, uncited text, size limits, access leaks.
7. **Gaps** (code clustering, one small call per new cluster).
8. **Report**: counts, cost, conflicts, suspensions. Stop at a hard nightly budget and carry the rest over.
Weekly: skill steps B-F, plus the digest. Monthly: re-run a fixed set of 30-50 golden questions against current and month-old revisions; if the score drops, stop publishing and roll back. Also sample 20 page sentences against sources.

Cost check (our estimate, not measured): 200 new segments x 4k tokens in + 500 out = 0.8M in, 0.1M out. At Claude Haiku 5.5 batch rates of $0.05 / $0.25 per million (prompts up to 100k tokens; longer prompts cost 5x) that is about $0.07. 30 page rebuilds x 15k in + 1.5k out at Sonnet 5.6 batch rates of $1 / $5 is about $0.68. So under $1 on a busy night and $0 on an idle one. Rates: https://platform.claude.com/docs/en/about-claude/pricing (acc.). Paired tests dominate weekly cost, hence the limit of 3 candidates.

### Build order
v1: trust labels, citations, nightly steps 1-6, query log, `report_gap`, Route 2 skills with human approval, file export and MCP serving. v2: Route 1 skills, paired tests, gap clusters. Later, only with real usage data: outcome scoring. Not planned: auto-approval, or scripts in derived skills.

## 9. Not verified or open
- No study found that derives skills from a team's emails and meetings. Evidence is from agent traces, benchmarks and command-line manuals; transfer to our input is assumed.
- Our thresholds (2-3 people, 7 days, 90/180 days, cap 50, 5 cases) are judgement calls informed by the papers, not validated numbers. Five cases detect gross harm, not small effects. GRASP sets no minimum group size, so "3" is not a consensus.
- The provenance-diversity result is a pilot: 25 poisoned trials and one clean control.
- Current ChatGPT/Codex plans for MCP skills come from a working-group note, not an OpenAI announcement. An older OpenAI page linked from the MCP client matrix still implies partial support.
- [abs] items and "search summary" items were not read in full. No result here was reproduced by us.
