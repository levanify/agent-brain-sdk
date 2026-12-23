# Feeding, sharing, security and platform wiring for a shared agent brain

Researched 24 December 2026. Not legal advice; "[lawyer]" marks points that need counsel. Vendor docs carry no publish date unless shown, so "(read 24 Dec 2026)" is the date of the page we read; where a list says "read as above", the same date applies. "[inference]" is our reasoning, "[tested]" is a check run locally on 24 Dec 2026, "[secondary]" is a law-firm page or search summary, "[abstract]" means only the paper's abstract was read.

Not repeated here, see the sibling notes in [agent-memory-sdk](https://github.com/levanify/agent-memory-sdk/tree/main/research_notes): hooks per platform, the MCP 2026-07-28 changelog in detail, OAuth/CIMD/DCR background, enterprise-managed authorization, single-user memory poisoning (SpAIware, MINJA, AgentPoison, MPBench, laundering, provenance caps), EDPB erasure reports, and the 7-step erase procedure.

## 1. Feeding

### Takeaway
Agent-driven feeding is the better V1. Every server-side route into Microsoft 365 mail, files or transcripts starts with a tenant admin, while the user's own agent may already hold an approved, permission-trimmed connector. The price is weaker completeness: a model chooses, copies and sometimes skips. The server must therefore own identity, dedupe, versions and rule enforcement, and never rely on the model for them.

### 1.1 Server-side connectors (Microsoft Graph): what they cost
All pages read 24 Dec 2026.
- **Admin consent is needed even for delegated access.** The Microsoft-managed default user-consent policy excludes Mail.Read*, Files.Read.All, Sites.Read.All, Calendars.Read*, Chat.Read and OnlineMeetings.Read from what users may approve themselves — [Entra consent policies](https://learn.microsoft.com/entra/identity/enterprise-apps/manage-app-consent-policies).
- **Mail delta** is per folder, not per mailbox. `$filter` supports only `receivedDateTime` ge/gt, and such a query returns at most 5,000 messages; `$search` is not supported — [message delta](https://learn.microsoft.com/graph/delta-query-messages). Outlook delta tokens have no fixed lifetime; an expired one returns a 40X `syncStateNotFound` and forces a full resync — [delta overview](https://learn.microsoft.com/graph/delta-query-overview).
- **App-only mail** is scoped with Exchange RBAC for Applications, which replaces Application Access Policies. Grants add to Entra grants, so an unscoped Entra Mail.Read grant left in place defeats the scoping — [Exchange RBAC](https://learn.microsoft.com/exchange/permissions-exo/application-rbac).
- **SharePoint** has the best least-privilege story: `Sites.Selected` and the list, item and file `SelectedOperations.Selected` scopes, each needing admin consent plus an explicit grant per resource — [selected permissions](https://learn.microsoft.com/graph/permissions-selected-overview). driveItem delta accepts a timestamp token on OneDrive for Business and SharePoint — [driveItem delta](https://learn.microsoft.com/graph/api/driveitem-delta).
- **Transcripts** in bulk (`getAllTranscripts`, delta) are application-permission only and need a Teams application access policy; the single-transcript GET supports delegated access — [transcript delta](https://learn.microsoft.com/graph/api/calltranscript-delta), [getAllTranscripts](https://learn.microsoft.com/graph/api/onlinemeeting-getalltranscripts).
- **Two tenant switches can block transcripts for any app**: Graph access (403 `GraphAccessToTranscriptsDisabled`) and speaker attribution (403 `SpeakerAttributionNotAllowed` for `text/vtt`; an unattributed text format still works). Speakers appear as VTT `<v Name>` tags — [callTranscript GET](https://learn.microsoft.com/graph/api/calltranscript-get). So "who said it" can be missing; the schema must allow an unknown speaker.
- **Gmail** sync uses `historyId`. History usually lasts at least a week but may be shorter; an expired id returns 404 and needs a full sync — [Gmail sync guide](https://developers.google.com/workspace/gmail/api/guides/sync).

### 1.2 What the user's agent already has
- **Claude's Microsoft 365 connector**: delegated only, on every plan; a work tenant needs one Entra Global Admin approval. Reads mail threads, SharePoint and OneDrive, Teams chats and channels, and meeting transcripts if the Teams admin allows them. It does not read OneNote, and cannot be limited to chosen SharePoint sites — [connector](https://claude.com/docs/connectors/microsoft/365.md), [setup](https://claude.com/docs/connectors/microsoft/365-setup.md) (read 24 Dec 2026). Enterprise plans can block items by Purview sensitivity label (same setup page). The brain cannot see that label unless the agent passes it on. [inference]
- **Microsoft Work IQ MCP** gives other MCP clients an M365 source: one endpoint, `https://workiq.svc.cloud.microsoft/mcp`, with generic tools such as `fetch /me/messages`, `search_paths` and `retrieve` (preview). Requests run as the signed-in user — [Work IQ MCP](https://learn.microsoft.com/microsoft-365/copilot/extensibility/work-iq/mcp/overview) (updated 18 Nov 2026). Admin consent is needed for its Read/Act/Ask scopes, and use is billed in Copilot Credits — [permissions](https://learn.microsoft.com/microsoft-365/copilot/extensibility/work-iq/permissions), [use in Claude](https://learn.microsoft.com/microsoft-365/copilot/extensibility/work-iq/claude) (read 24 Dec 2026). Microsoft documents Claude; we found no Microsoft page for Codex or Antigravity.

### 1.3 Comparison
| | Agent-driven (`feed` tool) | Server-side connector |
|---|---|---|
| Admin work | None new if the connector is already approved, beyond allowing our MCP server | New Entra app, admin consent, often Exchange, Teams or per-site grants |
| Credentials we hold | None for the mailbox | Refresh tokens or an app secret: a high-value target |
| Whose access | The feeder's own | App-wide unless scoped |
| Relevance | Model applies plain-language rules | Hard filters, or our own LLM cost over everything |
| Completeness | Best effort; may skip or shorten | Strong, with delta |
| Edits and deletions at source | Seen only if re-read | Reported by delta |
| Sources covered | Anything the agent can read | One build per provider |
| Cost | Content passes through the model as tool arguments | API calls only |
| Runs when | The user's schedule and login work | Always |

The table is [inference] from the facts above. Server-side wins later for shared mailboxes, whole project sites and compliance-grade completeness.

### 1.4 How scheduled agent tasks work today
- **Claude (Cowork and the unified app)**, all paid plans: runs in the cloud with account connectors, skills and plugins, or on a computer if required. Each run starts fresh, so the prompt must stand alone. Tools set to "Always ask" can stall or be skipped. The docs advise against scheduling work on sensitive files — [scheduled tasks](https://claude.com/docs/cowork/scheduled-tasks.md) (read 24 Dec 2026).
- **Claude Code cloud tasks** (formerly routines, research preview): one-hour minimum, all connectors included by default, owned by one account and not shared with teammates; actions appear as that user. An organisation rule of `ask` on a connector tool can mean the run goes ahead without it, and a run can show "Succeeded" even when a connector tool was missing — [cloud tasks](https://code.claude.com/docs/en/routines.md) (read 24 Dec 2026). **So a green run is not proof of feeding; the brain needs its own receipt.** [inference]
- **Claude desktop tasks** run only while the app is open and the computer awake, with one catch-up run for misses in the last 7 days — [desktop tasks](https://code.claude.com/docs/en/desktop-scheduled-tasks.md) (read 24 Dec 2026).
- **ChatGPT/Codex** ("Scheduled tasks"): web tasks run in the cloud with connected tools, skills and plugins; desktop tasks need the computer on and the app running; the Codex CLI and IDE have no scheduling UI. Custom cadence uses RRULE. Event triggers list Gmail, Slack and GitHub, not Outlook — [automations](https://learn.chatgpt.com/docs/automations.md) (read 24 Dec 2026). Team tasks run through a team service account — [teams](https://learn.chatgpt.com/docs/enterprise/teams) (read 24 Dec 2026); such a feed is attributable to the team, not a person. [inference]
- **ChatGPT custom MCP servers**: write tools need confirmation by default and a remembered approval lasts one conversation — [custom MCP guide](https://developers.openai.com/api/docs/guides/custom-mcp-server.md) (read 24 Dec 2026). We found no doc saying how that behaves in an unattended task. **Test this before promising scheduled feeding from ChatGPT.**
- **Antigravity**: `/schedule` belongs to one conversation — [scheduled tasks](https://antigravity.google/docs/scheduled-tasks/). A plugin can carry a standing cron job as a sidecar (`sidecars/<name>/sidecar.json`) with declared grants such as `mcp(server/tool)`; app only, global plugins only — [sidecars](https://antigravity.google/docs/sidecars/) (both read 24 Dec 2026).

### 1.5 Feeding rules
No standard format was found; this is our proposal. [inference] Store rules in the brain as typed data, not in each person's prompt, so the team changes them once.
- **Hard fields (server re-checks each item):** source types; include/exclude by sender, domain, folder or label, site or path, meeting series; `since`; size limit; excluded sensitivity labels; default visibility; retention period.
- **Soft field (only the agent can judge):** a plain-language relevance note, for example "decisions, commitments and risks on Project X; skip HR and personal mail".
- Flow: `get_feeding_rules` (rules + watermark) → agent searches its connector → `check_sources(ids + hashes)` returns new/changed/known/refused → `feed` sends only what is needed → `finish_feed_run(found, fed, skipped)` writes a receipt. Checking before sending saves most of the tokens on a daily run.
- The server can only check metadata the agent reports; hard rules catch mistakes, not a dishonest client.
- Offer a "preview" mode: the run lists what it would feed and the person approves. Use it for a person's first run.

### 1.6 Identity, updates, threads, attachments
- **Graph message ids are not stable or shared.** The default id changes when a message moves folder. `Prefer: IdType="ImmutableId"` fixes that, but only within one mailbox and not across archive or export/import — [immutable ids](https://learn.microsoft.com/graph/outlook-immutable-id) (read 24 Dec 2026). Two colleagues holding one email have two ids. Use the RFC `Message-ID` (Graph `internetMessageId`) as the shared key and keep provider ids as aliases. [inference]
- Suggested keys [inference]:

| Source | Stable key | Version signal |
|---|---|---|
| Email | normalised `Message-ID`; fallback: hash of from + sent time + subject + body | content hash (mail rarely changes) |
| Thread | root of `References`/`In-Reply-To`; alias `conversationId`/Gmail `threadId` | set of member messages |
| Attachment | parent key + content hash; the same hash elsewhere links to one blob | content hash |
| SharePoint/OneDrive file | `driveId` + `itemId` | eTag or version, then content hash |
| Meeting | `iCalUId` + occurrence start; transcript id as child | content hash |
| Pasted text or upload | client-supplied id, else content hash | content hash |

- `Message-ID` is written by the sender and can be forged or reused. If the key matches but the hash differs, never overwrite silently: store a variant and flag it. [inference]
- Same key + same hash = no-op that still records the second feeder. Same key + new hash = new version; facts found only in the old version are superseded, not deleted. Two agents may copy the same mail slightly differently, so normalise whitespace, quoted replies and signatures before hashing, and prefer original bytes when available.
- Feed individual messages, not a whole thread as one blob; strip quoted history so each reply does not re-assert old facts.
- **File bytes:** Claude's MCP file-transfer extension works only for directory-listed connectors — [files](https://claude.com/docs/connectors/building/files.md) (read 24 Dec 2026). A self-hosted brain gets text through tool arguments. Add an upload route for large files: a CLI/REST upload, or a one-time upload URL for agents that have a shell.

## 2. Team sharing

### Takeaway
Treat feeding as a deliberate act of publication, not permission mirroring. The brain cannot faithfully track SharePoint or mailbox permissions from an agent's feed, so do not pretend it does. Name the audience before the write, record who published, and make retraction quick and complete.

### Findings
- Search products that mirror permissions have a known staleness problem: access lists copied into an index do not follow later changes at the source, need regular refresh, and unexpanded groups can overexpose content — [Microsoft engineering blog](https://devblogs.microsoft.com/microsoft-frontier-company-engineering/sharepoint-doc-level-access/) (30 Apr 2026).
- We found no published rule for who may read a summary built from sources with different audiences. Narrowest audience wins is our choice. [inference]
- Deletion must follow dependencies. "Agentic Unlearning" removes isolated entities, invalidates shared artefacts, and warns that leftover derived artefacts bring deleted content back — [arXiv 2602.17692](https://arxiv.org/abs/2602.17692) (v2, 28 Feb 2026) [abstract].

### Proposed model [inference]
- **Roles:** reader (query); contributor (feed, retract own items); curator (rules, approve quarantine, merge, promote skills, retract anyone's); owner (members, retention, erase, export). Agents act with their user's role, optionally reduced, never raised.
- **Visibility:** `private` (feeder only), `restricted` (named people or groups), `brain` (all members). Keep a separate state: `pending`, `active`, `quarantined`, `retracted`. Do not mix audience and state in one field.
- **Feeding something others could not see:** allowed, because the feeder may be entitled to share it, but the tool result names the audience ("visible to 14 members of Project X"), and the feeder is recorded. Block or hold for approval when a sensitivity label is excluded, the content looks like HR, health, legal advice or credentials, or a mail is marked confidential. Company policy still applies; the brain is not proof of a right to share.
- **Several feeders, one source:** keep one `publication` row per feeder and audience over a single source. If one person retracts, the source stays while another publication stands; the receipt says so without naming a private feeder. An erase request overrides all publications.
- **Derived items** (facts, pages, skills) store source links and take the narrowest audience and lowest trust of what they need. For pages, build one per audience, or filter paragraph by paragraph; a single page with mixed audiences leaks. Counts, search hits, entity names and "conflicts with" notes must be filtered too.
- **Retract** (undo a publication) versus **erase** (remove personal data or a source for good). Both hide derived items in the same transaction. Then: a fact with other live support is re-scored; one without is removed; pages are rebuilt from what remains; skills that cited it go back to review; embeddings, caches and queued jobs are cleared. Erase also leaves a tombstone holding only a keyed hash, so the next scheduled run does not feed the item again.
- What cannot be recalled: answers agents have already read, exports, and copies in chat history. The receipt should say so.

## 3. Security

### Takeaway
A shared graph is a better target than one person's memory: one poisoned item reaches everyone's agents, and anyone who can email a member can reach the brain. Content filters do not hold. The defences with good numbers rest on provenance, and even they fail against an insider or a changed figure in a trusted document.

### 3.1 Attacks
- **PoisonedRAG** (Feb 2024): 5 planted texts per question reached about 90% success in a store of millions — [2402.07867](https://arxiv.org/abs/2402.07867) [abstract].
- **GraphRAG under Fire** (Jan 2025): plain RAG attacks work less well on GraphRAG, but relation-aware ones reach up to 98% — [2501.14050](https://arxiv.org/abs/2501.14050) [abstract].
- **A Few Words Can Distort Graphs** (Aug 2025): changing under 0.05% of the text cut QA accuracy from 95% to 50%; targeted changes hit 93.1%; tested defences did not detect them — [2508.04276](https://arxiv.org/abs/2508.04276) [abstract].
- **KEPo** (12 Mar 2026): poisons GraphRAG with a forged history of how knowledge "evolved" to the false answer — [2603.11501](https://arxiv.org/abs/2603.11501) [abstract]. This matters to us: "newer supersedes older" is exactly the lever it pulls. [inference]
- **EchoLeak**, CVE-2025-32711: one email made Microsoft 365 Copilot leak data with no click, getting past its injection classifier — [2509.10540](https://arxiv.org/abs/2509.10540) (Sep 2025) [abstract].

### 3.2 Defences with measurements
- **Filters fail under adaptive attack:** 12 published defences were bypassed, most at over 90% success — [2510.09023](https://arxiv.org/abs/2510.09023) (Oct 2025) [abstract].
- **GraphRAG defences are weak off the shelf:** with paraphrasing or relaxed grounding, attack success often stayed at or above 90%; perplexity detection was near random (AUC 0.54 and 0.64) — [HoG-GRAG, ACL 2026 short papers](https://aclanthology.org/2026.acl-short.47/), Table 4 and Fig. 3. Its own graph-repair method recovers much of the lost accuracy; author-reported.
- **Provenance works, with holes.** RAGShield v1 (1 Apr 2026): attack success 0% (CI 0 to 1.9%) against 8 to 13% undefended, on 500 passages. But an insider with valid provenance still got 8% past the provenance-only layer, and in-place edits of existing documents 17.5% — [2604.00387v1](https://arxiv.org/html/2604.00387v1).
- **Changed numbers are invisible to embeddings:** the later RAGShield version reports cosine 0.9998 after altering a dollar figure; embedding defences miss 79 to 90%, value-level checks stopped all 430 attacks — [2604.00387](https://arxiv.org/abs/2604.00387) [abstract].
- **Counting documents is not corroboration.** An attacker can plant several copies. A Sep 2026 preprint reports content defences fail and provenance ones work — [preprints 202609.2192](https://www.preprints.org/manuscript/202609.2192) [secondary: page blocked, search summary only]. Count independent origins instead. [inference]
- **RobustRAG** answers from each passage alone, then combines, which gives provable bounds when few passages are bad — [2405.15556](https://arxiv.org/abs/2405.15556) (May 2024) [abstract].
- **CaMeL** separates control flow from untrusted data: 77% of AgentDojo tasks solved with provable security, 84% undefended — [2503.18813](https://arxiv.org/abs/2503.18813) (Mar 2025) [abstract].

### 3.3 Controls we should build [inference unless linked]
1. **The server sets trust** from login, client, channel and origin. Authentication of the feeder says who published, not who wrote: a trusted colleague feeding an outsider's email yields *external* content. Store `published_by` and `authored_by` separately.
2. **Origin classes:** curator-confirmed; member-authored; internal document; external party; unknown. The agent can report origin but can only lower trust, not raise it.
3. **Corroboration = distinct origins** (different author and different original source), after collapsing forwards, quotes, near-duplicates and copies.
4. **A lower-trust source cannot supersede a higher one.** Keep both and show a conflict. A newer date alone never wins.
5. **Diff values:** money, dates, percentages, names of owners and bank or contact details. A changed value on an existing fact is flagged and cited, not merged.
6. **Extraction is quarantined:** the model that reads sources has no tools, returns a fixed schema, and each fact must point to a text span the server can find in the source.
7. **Answers are data:** return facts with origin, date, trust and citation, wrapped as quoted source material. Never put brain text in `instructions` or tool descriptions.
8. **Skills need a person.** A generated skill is an instruction to every team agent, so it stays a draft until a curator approves the exact text; changed support sends it back to review.
9. **Separate read and write tools**, so a querying agent can be given read-only access, and rate-limit feeding per person.
10. **Rollback:** quarantine everything from one person, client, run or sender in one action.

### 3.4 Privacy law points [lawyer]
- **GDPR Art 17:** erasure on listed grounds, with exceptions such as legal claims — [text](https://gdpr-info.eu/art-17-gdpr/). **Art 14:** people whose data came from someone else (everyone named in a fed email) must normally be told within one month, unless an exception such as disproportionate effort applies — [text](https://gdpr-info.eu/art-14-gdpr/) (both read 24 Dec 2026). Meeting transcripts and staff mail also raise employee-monitoring and impact-assessment questions.
- **EU Digital Omnibus is not law.** The Council agreed its position on 21 Oct 2026, dropping both the narrower personal-data definition and the AI legitimate-interest article; talks are not expected before March 2027 — [Addleshaw Goddard](https://www.addleshawgoddard.com/en/insights/insights-briefings/2026/data-protection/eu-digital-omnibus-european-council-adopts-its-position/) (26 Oct 2026) [secondary]. Design for today's GDPR.
- **Singapore PDPA** — [PDPC Key Concepts guidelines](https://www.pdpc.gov.sg/-/media/files/pdpc/pdf-files/advisory-guidelines/ag-on-key-concepts/advisory-guidelines-on-key-concepts-in-the-pdpa-17-may-2022.pdf) (revised 29 Apr 2026, despite the file name):
  - No general duty to delete on request, even after consent is withdrawn. But the organisation must stop using the data and tell its data intermediaries and agents.
  - Retention limitation: stop keeping personal data, or anonymise it, once no legal or business purpose remains; not "just in case".
  - The legitimate-interests exception needs a prior assessment by the organisation.
  - Business contact information is outside the data-protection provisions, but the content of someone's email or remarks is not covered by that. [inference]
- **PDPC generative AI guidelines** (20 Jul 2026): deployers carry the main responsibility; keep provenance records, act on access and correction requests, review safeguards for agentic systems; training a model needs an AI-specific notice — [Stephenson Harwood](https://www.stephensonharwood.com/insights/singapores-pdpc-issues-new-advisory-guidance-on-use-of-personal-data-in-generative-ai/) (29 Jul 2026), [Rajah & Tann](https://sg.rajahtannasia.com/viewpoints/navigating-the-collection-and-use-of-personal-data-in-generative-ai-development-pdpc-issues-advisory-guidelines/) (30 Jul 2026) [secondary]. The brain should never train on content.
- Product needs that follow: retention per brain and source type, find-by-person, correction that reaches derived facts, export, erase with receipt, an audit log without content, and a list of the model providers that receive text.

## 4. Platform wiring

### 4.1 MCP protocol
- Current released version: **2026-07-28**. Stateless (no initialize handshake or session header), `server/discover` required, `resultType` on results, `ttlMs`/`cacheScope` on lists. Transports are stdio and Streamable HTTP; HTTP+SSE is deprecated — [changelog](https://modelcontextprotocol.io/specification/2026-07-28/changelog.md) (read 24 Dec 2026).
- Claude's hosted connector docs list auth specs 2025-03-26, 06-18 and 11-25 — [building connectors](https://claude.com/docs/connectors/building/index.md); Claude Code supports 2026-07-28 — [Claude Code MCP](https://code.claude.com/docs/en/mcp.md) (both read 24 Dec 2026). Serve both 2025-11-25 and 2026-07-28. [inference]

### 4.2 Auth and limits per client (all read 24 Dec 2026)
| Client | Auth to a remote server | Limits and approvals |
|---|---|---|
| Claude web, desktop, Cowork | OAuth (DCR or CIMD), static header, or none; no client_credentials. Callback `https://claude.ai/api/mcp/auth_callback`. [auth](https://claude.com/docs/connectors/building/authentication.md) | about 150,000 characters per result, 240 s per call. [limits](https://claude.com/docs/connectors/building/index.md) |
| Claude Code | OAuth or `headers` | 25,000 tokens by default (`MAX_MCP_OUTPUT_TOKENS`); text over 50,000 characters goes to a file; per-tool `_meta["anthropic/maxResultSizeChars"]` up to 500,000. [mcp](https://code.claude.com/docs/en/mcp.md) |
| ChatGPT | OAuth, none or mixed; no API key in the custom-server UI. [guide](https://developers.openai.com/api/docs/guides/custom-mcp-server.md) | Tools without `readOnlyHint` count as writes and ask |
| Codex | `bearer_token_env_var`, `http_headers`, `env_http_headers`, or OAuth by `codex mcp login`. [mcp](https://learn.chatgpt.com/docs/extend/mcp.md) | `tool_timeout_sec`, `tool_output_token_limit`, `default_tools_approval_mode` = auto, prompt, writes or approve |
| Antigravity | `headers`, or `oauth` (DCR, CIMD). [mcp](https://antigravity.google/docs/mcp/) | 3 min per call; MCP tools ask by default; no SSE |

- **Per-person OAuth is needed for a team brain.** On Claude Team and Enterprise a static header is one key set by an Owner and used by every member (auth page above), so the server cannot tell who fed what. Keep bearer tokens for CLI, harness and single-user use, one token per person.
- For Claude CIMD, publish `client_id_metadata_document_supported: true` and `"none"` in `token_endpoint_auth_methods_supported`; return 401 to trigger sign-in; answer discovery and token calls within 10 s (same page).
- **Annotations** are hints a client must not trust from an unknown server — [spec, tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools). They still change behaviour: set `readOnlyHint` on every query tool; Claude Code runs those in parallel and may retry tools marked `idempotentHint` after a dropped connection. Mark `feed` as not read-only, not destructive, idempotent; mark `retract` and `erase` destructive.
- Keep results under about 8,000 tokens by default with a cursor, and return from `feed` in seconds with a job id; extract in the background. [inference]

### 4.3 Plugin manifests
One folder can carry every format. **[tested]** with Claude Code 2.1.356, codex-cli 0.179.0 and agy 1.5.24 in throwaway home folders: `claude plugin validate` and `install`, `codex plugin add`, `agy plugin validate` and `install` all succeeded and registered the MCP server. agy printed 3 warnings. No live server or model call was involved.
```
.claude-plugin/marketplace.json          Claude marketplace
.agents/plugins/marketplace.json         Codex marketplace
plugins/agent-brain/
  .claude-plugin/plugin.json  .mcp.json                 Claude
  plugin.json  mcp.json                                 Codex/ChatGPT (Agent Plugins 1.0.0)
  .antigravity-plugin/plugin.json  mcp_config.json      Antigravity
  skills/<name>/SKILL.md                                shared by all
```
**Claude Code and Cowork** — [reference](https://code.claude.com/docs/en/plugins-reference.md), [build](https://claude.com/docs/plugins/build.md), [support by surface](https://claude.com/docs/plugins/platform-support.md)
- `.claude-plugin/plugin.json`: only `name` is required; also `displayName`, `version`, `description`, `author{name,email,url}`, `license`, `homepage`, `repository`, `keywords`, `icon`, `privacyPolicyUrl`, `mcpServers`, `hooks`, `skills`, `userConfig`. Names starting `claude-` or `anthropic-` are rejected.
- `.mcp.json`: `{"mcpServers":{"brain":{"type":"http","url":"https://HOST/mcp"}}}`. Hooks: `hooks/hooks.json`.
- `${user_config.KEY}` works only in Claude Code; chat and Cowork ignore it without a default. Local stdio servers are ignored in chat, and a top-level `bin/` blocks the claude.ai and Cowork install. So use a fixed URL plus OAuth.
- Tool names become `mcp__plugin_agent-brain_brain__<tool>` — [mcp page](https://code.claude.com/docs/en/mcp.md). Skills should name tools by short name, not the full prefix. [inference]
- Marketplace: `{"name","owner":{"name"},"plugins":[{"name","source":"./plugins/agent-brain","description"}]}`.

**Codex and ChatGPT** — [plugins](https://developers.openai.com/plugins/build/plugins.md)
- Root `plugin.json`: `"$schema":"https://agent-plugins.org/schemas/1.0.0/plugin.schema.json"`, `name`, `version`, `description`, `author`, `license`, and `extensions."com.openai".interface{displayName, shortDescription, longDescription, developerName, category, websiteURL, privacyPolicyURL, termsOfServiceURL, defaultPrompt, logo}`.
- Root `mcp.json`: `"$schema":"https://agent-plugins.org/schemas/1.0.0/mcp.schema.json"`, `{"mcpServers":{"brain":{"type":"streamable-http","url":"..."}}}`; auth hint in `extensions."com.openai".auth.type` (none, oauth, mixed, api_key).
- **Use schema 1.0.0.** [Agent Plugins 1.1.0](https://github.com/agentplugins/agent-plugins-spec) is current, but Codex 0.179.0 rejected a 1.1.0 manifest as "missing or invalid plugin.json" **[tested]**. In 1.0.0 a top-level `displayName` is not allowed; put it under `interface`.
- `.codex-plugin/plugin.json` is the older fallback. Public listings refuse API keys, fixed bearer tokens and lifecycle hooks.
- Marketplace entry: `{"name","source":{"source":"local","path":"./plugins/agent-brain"},"policy":{"installation":"AVAILABLE","authentication":"ON_INSTALL"},"category"}`, with top-level `name` and `interface.displayName`. Install: `codex plugin marketplace add owner/repo`, then `codex plugin add agent-brain@<marketplace>`.

**Antigravity** — [build plugins](https://antigravity.google/docs/build-plugins/)
- `.antigravity-plugin/plugin.json` wins over the root file. `"$schema":"https://antigravity.google/schemas/v1/plugin.json"`; unknown fields are refused; allowed: `name`, `displayName`, `description`, `version`, `disabled`, `logo`, `suggestedPrompts` (max 3), `skills`, `author`, `homepage`, `repository`, `license`, `keywords`, `extensions`.
- `mcp_config.json`: `{"mcpServers":{"brain":{"url":"..."}}}` (`serverUrl` also works), with optional `headers`, `oauth`, and `variables[{name,title,description,link}]`. Unset variables keep a plugin disabled; OAuth-only plugins install enabled.
- Its reading of the shared `mcp.json` depends on a feature flag in the CLI we tested, so ship the native files **[tested]**. The separate Gemini CLI extension format was not checked.

### 4.4 Mounting from a harness
- Claude Agent SDK: `query({prompt, options:{mcpServers:{brain:{type:"http",url,headers}}, allowedTools:["mcp__brain__*"]}})`; `plugins:[{type:"local",path}]` loads the plugin, and in-process servers are supported — [MCP](https://code.claude.com/docs/en/agent-sdk/mcp.md), [plugins](https://code.claude.com/docs/en/agent-sdk/plugins.md) (read 24 Dec 2026).
- Codex SDK: `new Codex({config:{mcp_servers:{brain:{url, bearer_token_env_var}}}})`. The docs show `config` taking Codex settings — [SDK](https://learn.chatgpt.com/docs/codex-sdk.md) (read 24 Dec 2026); its use for `mcp_servers` is [inference], untested.

## 5. Text extraction libraries

Read from the npm registry, npm download counts and GitHub on 24 Dec 2026. Size is the unpacked package only, without dependencies. None was installed or run on real files.

| Need | Pick | Version, date | Licence | Deps | Size | Downloads/week |
|---|---|---|---|---|---|---|
| eml | [postal-mime](https://www.npmjs.com/package/postal-mime) | 4.3.0, 22 Dec 2026 | MIT-0 | 0 | 1.2 MB | 22.4M |
| msg | [@kenjiuno/msgreader](https://www.npmjs.com/package/@kenjiuno/msgreader) | 1.29.0, 14 Oct 2026 | Apache-2.0 | 2 | 0.4 MB | 2.3M |
| docx | [mammoth](https://www.npmjs.com/package/mammoth) to HTML, then turndown | 1.13.1, 5 Dec 2026 | BSD-2-Clause | 8 | 1.6 MB | 18.8M |
| pdf | [unpdf](https://www.npmjs.com/package/unpdf) | 3.1.0, 12 Dec 2026 | MIT | 0 | 2.5 MB | 15.4M |
| pptx | own reader on [fflate](https://www.npmjs.com/package/fflate) plus an XML parser | 0.8.4, 7 Dec 2026 | MIT | 0 | 0.8 MB | 189M |
| html to markdown | [turndown](https://www.npmjs.com/package/turndown) + [@joplin/turndown-plugin-gfm](https://www.npmjs.com/package/@joplin/turndown-plugin-gfm) | 7.2.5, 4 Nov 2026; 1.0.73, 20 Dec 2026 | MIT | 1; 0 | 0.2 MB | 19.0M; 1.4M |
| vtt | own parser (about 60 lines) | - | - | 0 | - | - |
| quoted replies | [email-reply-parser](https://www.npmjs.com/package/email-reply-parser) | 3.0.1, 3 Dec 2026 | MIT | 0 | 31 KB | 0.7M |

- **vtt:** [node-webvtt](https://www.npmjs.com/package/node-webvtt) (2.0.0, 7 Sep 2026, MIT, 23 KB, 0 deps) is maintained, but its README does not mention `<v Speaker>` tags, the part we need.
- **pptx:** [officeparser](https://www.npmjs.com/package/officeparser) (8.9.1, 17 Dec 2026, MIT) covers docx, pptx, xlsx, odt and pdf with Markdown output, but is 37 MB and pulls in pdfjs-dist and tesseract.js; its README says some assets can load from a CDN unless `allowRemoteAssets` is false. Good optional add-on, too heavy for the core.
- **Alternatives:** [mailparser](https://www.npmjs.com/package/mailparser) (MIT, 9 deps); [mdream](https://www.npmjs.com/package/mdream) (MIT, 0 deps, newer); [liteparse](https://www.npmjs.com/package/@llamaindex/liteparse) (Apache-2.0, 36 MB) for hard PDFs.
- **Avoid:** `turndown-plugin-gfm` (last release 2018), `msgreader` (2018), `pptx2json` (2024); for spreadsheets npm `xlsx` (2022) and `exceljs` (2023) are stale. Leave spreadsheets out of V1.
- Scanned PDFs yield no text from unpdf: detect near-empty output and report "needs OCR" rather than storing an empty source. [inference]
- Parsers read hostile files: run in a worker with time, memory and unzipped-size limits; drop scripts, comments and hidden text; never fetch remote images. [inference]
- In agent-driven V1 the connector often extracts text itself, so parsers serve only the upload route. Make them lazy optional imports. [inference]

## 6. Not verified
- Whether Claude's M365 connector shows the model `internetMessageId`, eTags or sensitivity labels. **This decides the email key; test it first.** The fallback hash in 1.6 is the safety net.
- Whether an unattended ChatGPT or Claude task can call a custom server's write tool without stopping. The docs suggest yes for Claude if the tool is not on "Always ask".
- Whether Codex or Antigravity can sign in to Work IQ, and its cost per daily feed.
- How faithfully models copy long emails into tool arguments. We found no measurement; run our own test.
- Live OAuth from each client; Codex SDK `mcp_servers`; Gemini CLI extension format; extraction quality of the libraries.
- Papers marked [abstract] were not checked in full, and most results come from their authors' own set-ups.

## What this means for our design

1. **V1 is agent-driven feeding** (high confidence). Ship tools `get_feeding_rules`, `check_sources`, `feed`, `finish_feed_run`, plus a `brain-feed` skill. Define one ingest envelope so Graph connectors can use it in phase 2, starting with SharePoint `Sites.Selected` and shared mailboxes.
2. **The server owns the truth about identity** (high). Key on `(brain, source type, stable key)` with aliases and versions; `Message-ID` for mail, never the Graph id alone. Identical feeds are no-ops; changed content creates a version.
3. **Do not trust a green run** (high). Every run leaves a receipt, and the brain shows "last fed" per person and rule, warning when a feed goes quiet.
4. **Separate tables for source, version, publication and derivation** (high). Publication holds feeder, audience and state; derivation links every fact, page sentence and skill to source spans. Sharing, retraction, erasure and trust all depend on these four, so they must exist from the first migration.
5. **Publication, not permission mirroring** (high). Default to `pending` or `private` for a person's first run, then the brain's default. Always name the audience in the tool result. Say plainly that source permissions are not tracked.
6. **Narrowest audience, lowest trust for derived items** (high on principle, medium on page design). Start with three visibility levels; build shared pages only from `brain`-visible sources in V1, which avoids mixed-audience pages.
7. **Trust by origin** (high). Separate publisher from author; external mail stays external; count independent origins; lower trust never replaces higher; flag changed values; newer is not automatically truer.
8. **Skills only after human approval** (high). Facts are data, skills are instructions.
9. **Erase works across everything and stays erased** (high). Reuse the sibling's procedure, add pages and skills, block re-feeding with keyed-hash tombstones, and say what cannot be recalled.
10. **OAuth with a person's identity for teams, bearer tokens for harnesses** (high). A shared key destroys attribution. For a Microsoft shop, let the brain's OAuth sign people in with Entra using basic profile scopes only; this needs no mail permission. [inference]
11. **One plugin folder, three manifest sets, generated from one config** (high, tested offline). Pin Agent Plugins 1.0.0 for Codex. Self-hosters have different URLs, so a `build-plugin --url` command must write the files; there is no portable install-time variable.
12. **Small extraction core** (medium). postal-mime, msgreader, mammoth, unpdf, turndown, fflate, own VTT and PPTX readers; all optional imports; no OCR or spreadsheets in V1.
13. **Three tests before building further:** (a) which ids and labels each connector shows the model; (b) a week of scheduled feeding from Claude, ChatGPT and Antigravity with approvals off for `feed`; (c) copy accuracy on 50 real-length emails, comparing the fed text to the original.
