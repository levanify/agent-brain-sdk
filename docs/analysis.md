# Search email and review a portfolio

Start with an authorized `Brain` from the [integration guide](integrate.md). These features need no model during ingestion. The defaults inherited from the Claude branch keep labels and facts off until configured. Existing facts, approved identities and original files stay available.

## Email

Use a stable unique key for each message, such as a connector ID or a Message-ID prefixed with `mail:`. Two email keys stay distinct even if the subject and body are identical. Submit the complete message when correcting its headers. Changes to the supplied sender, subject, To, CC or timestamp create a new version under the existing key. The reader parses MIME, Outlook or mailbox files, preserves subject, sender, To, CC, message identity, date and conversation references, and stores direct attachments as linked sources. Configure the file store to retain the original bytes. An extracted attachment can have its own author and content date. Filter on the message to answer questions about who sent a file and when, then open the matching attachment by ID.

```ts
const filters = {
  kind: ['email' as const],
  from: 'alice@example.com',
  to: 'bob@example.com',
  cc: 'finance@example.com',
  subject: 'review',
  attachment: ['xlsx', 'xls'],
  after: '2025-01-01',
  before: '2025-04-01',
  metadataOnly: true,
  limit: 40,
}
const first = await brain.every(filters)
for (let page = 1; page <= first.pages; page++) {
  const batch = page === 1 ? first :
    await brain.every({ ...filters, page, snapshot: first.snapshot })
  for (const mail of batch.sources) {
    for (const file of mail.attachments) {
      if (/\.xlsx?$/i.test(file.name)) await brain.open(file.id)
    }
  }
}
```

The sample opens files without sending their content anywhere. Fields combine with AND. Multiple patterns in `attachment` are alternatives. A matching message lists all its visible direct files. Use `['*']` for any attachment. `file` filters the original itself. An address is compared case-insensitively against the entire mailbox. A name allows looser matching. An email header is a reported identity and does not authenticate the sender. The direct filters only work for structured recipients supplied at ingestion. There is no BCC field. Import only messages appropriate for the brain's audience.

Use `person` for any participant, `subject` for a literal case-insensitive substring in an email title, and `threadOf` for the email conversation of a source ID. Thread membership can be inferred when references are absent. Use `within` for broader navigation including attached files. A text search on the parent does not search the child's body. For long Markdown tables the chunk heading includes the column labels where a header row and separator are recognized. Original text stays unchanged. Reindex older documents to apply new chunk boundaries.

The same filters work with `brain.search`, the HTTP search and enumeration routes, and the MCP search tool. On MCP set `all: true` for enumeration, then `metadataOnly: true` to omit body excerpts and ranked passages. Use the first page's snapshot token and the same filters and limit for the next page. It detects a changed population and returns a conflict. Discard the partial analysis and restart. The token does not pin a database transaction, historical permissions or the attachment list. Revalidate files when opening them. Check `missing` even when all pages arrived.

To include undated records from the entire authorized brain, use `brain.every({ metadataOnly: true })` or pass an empty scope to `review.run({})`. For simple metadata scans by date and kind, Postgres computes totals and a change fingerprint and returns a single page of IDs. This bounds transfer into the SDK. Exact counts still scan the scope on each call. Text and entity scopes can materialize candidate IDs in memory. Header-only scopes, including attachments, use SQL paging. Use narrower date ranges for large archives. A complete file count alone cannot prove that the business register is complete.

## Follow a person into later records

Ask who actually did the earlier work. Verify the sender or speaker in the original. If the source system has a stable staff ID, scope by that metadata. Otherwise use an observed full author, mailbox or speaker label.

```ts
const scope = {
  by: 'lee@firm.example',
  after: '2025-04-01', before: '2025-06-01',
  order: 'oldest' as const, limit: 20, metadataOnly: true
}
const first = await brain.every(scope)
const candidates = [...first.sources]
for (let page = 2; page <= first.pages; page++) {
  const next = await brain.every({ ...scope, page, snapshot: first.snapshot })
  candidates.push(...next.sources)
}
// Inspect first.missing before claiming complete coverage.
```

Use the same arguments with MCP `search` and `all: true`, or HTTP `/every`. The CLI equivalent is `agent-brain search --headers --oldest --by lee@firm.example --after 2025-04-01 --before 2025-06-01`. The ranked search accepts `by` too. Chronological order applies to inventories. Newest remains the default, with undated originals last. Date filters use the writing date, inclusive at the lower bound and exclusive at the upper bound. Keep the same order between pages. Equal timestamps sort by source ID.

- `by` matches any of up to ten case-insensitive literal alternatives. A source authored by `Lee <lee@firm.example>` matches the address or the entire author value. For a looser sender-name search use `from`. A recipient or an in-body mention alone does not qualify.
- Chats and meetings also match speaker labels at line starts like `Lee: text` and `[2025-04-11 09:00] Lee: text`. This is a document filter. A keyword can appear in another person's turn. Headers, snippets and labels may be misleading, forged, missing or shared. Open each relevant original and verify who spoke and when. A date bound on a transcript refers to the source, so include the original covering the boundary.
- For a rename, check an independent register or explicit change notice. Use separate searches bounded by each handle's verified ownership dates. Group aliases in one query only when they apply throughout the same period. Neither the filter nor the guide creates entity links. A single isolated message can record an actual start. Count from the verified completion and check intervening activity and coverage gaps.

The append-only database migration builds one GIN expression index over current, visible originals. Existing sources become searchable without refeeding, labels or a model. Allow time and disk for an index build at startup, which can block writes on a large database. Rehearse on a copy before deploying.

## Confirmed aliases and optional reranking

```ts
import { searchVariants } from 'agent-brain-sdk'

const candidates = await searchVariants(brain,
  { query: 'Project Falcon', after: '2022-01-01' }, ['Veridane Diagnostics'])
```

Pass names from a signed register or a known mapping. Each name runs its own ranked search with identical scope. Interleaving preserves the original query and removes duplicate documents. Take a final slice after merging. At most eight searches run including the original. Results are wrapped excerpts for discovery. Open originals before deciding. An optional fourth argument receives the query and candidates and returns a permutation of the candidate IDs. Invalid responses fail. This is a caller-provided reranking interface. No external reranker or embedding service is contacted by default.

## Reusable analysis definitions

```ts
import { analysisWorkspace, type AnalysisTemplate } from 'agent-brain-sdk'

const plan: AnalysisTemplate = {
  question: 'Reconcile forecast and final cash, in USD millions.',
  version: '1',
  columns: { plan: 'number', cash: 'number', exception: 'boolean' },
  cases: [{ key: 'Falcon', aliases: ['Veridane Diagnostics'] }],
}
const review = analysisWorkspace(brain, plan, extract)
const result = await review.run({ after: '2020-01-01' }, { maxDocuments: 500, reuse: true })
if (!result.complete) console.warn(result.gaps)
review.clear()
```

Supply a trusted `extract({id, evidence})` callback. It can run code or an authorized model on the wrapped record. Return an array of observations. Return an empty array when the source has no relevant evidence.

```json
[{"key":"Falcon","column":"plan","value":20,"quote":"Approved gross proceeds USD 20m"}]
```

The SDK checks types, roster membership, alias collisions and that each quote occurs in the original body. Every cell carries its evidence references. Multiple documents supporting the same value count as one value. Conflicting and missing values remain null. A quote match does not prove the value follows from it. Verify material claims and calculations. `complete` means the requested scope and declared fields passed these checks. It cannot detect an extractor that overlooked a contradiction.

Save the template as application configuration. Roster names belong to that review only. Change the extractor or definition by making a new workspace. The optional cache is local to one workspace, reopens each source and reuses extraction only for identical evidence. New records are included on the next run. Use one workspace per authorized caller and discard it on revocation or deletion. Clear it after use. No analysis is written to the shared brain. Model usage in a caller callback must be budgeted by the caller. Use the SDK's existing owner-defined label kinds for ongoing classification.

The [executable investment review](../evals/synthesis/reconcile.ts) obtains both the roster and aliases from the signed original. It shows how to calculate totals, assign evidence IDs, rerun with cached observations and remove one outlier. Its extractor understands the synthetic record format only.

```bash
node --import tsx evals/synthesis/reconcile.ts
```

## Custom fields and the decision timeline

```ts
await brain.feed({
  key: 'committee-2025-02-10',
  title: 'Decision log',
  kind: 'meeting',
  at: '2025-02-10',
  text: 'Rae approved the Falcon forecast of USD 20m. Tim reviewed the file.',
  metadata: {
    case: 'Falcon', tranche: 2, audited: false, status: 'approved',
    effectiveAt: '2025-03-01', effectiveUntil: '2025-07-01',
    proposedBy: 'Asha', reviewedBy: 'Tim', approvedBy: 'Rae',
  },
})
const scope = {
  metadata: { tranche: 2, status: 'approved' },
  effectiveOn: '2025-04-01',
}
const results = await brain.every({ ...scope, metadataOnly: true })
```

Use the same fields with `feedFile(name, bytes, { metadata })`, MCP feed items, or the HTTP file upload header `X-Brain-Metadata` containing a JSON object. File metadata applies to the uploaded original only. Use `attachedTo` for a separate attachment. Refeeding the same key with different metadata creates a new version. Send the full metadata on each feed. Omitting a previously supplied field removes it on the new version. Use stable keys. Supplying metadata keeps otherwise identical records with different keys separate.

- Up to 32 keys, each starting with a letter and using ASCII letters, digits, underscore, dot or dash. Use short strings (up to 500 characters), finite numbers or booleans. All specified fields must match, including type and case. No arrays, nested queries or operators.
- Reserve `status` for draft, proposed, approved, final or withdrawn. Use a separate custom field such as `dealState` for business status. The three role fields are names. These assertions and document titles never grant trust or change access.
- Validity uses an inclusive start and optional exclusive end. Use ISO dates (midnight UTC) or timestamps with an offset. A validity query leaves out originals with no explicit start. The writing date is separate. Both filters operate on current originals. This is **not a time-travel query**. For what people knew on a given day, include the writing cutoff, open previous versions via `previousId` and check dated evidence. Keep separate decisions under distinct keys if both need to be discoverable. A later draft cannot amend a signed decision by recency alone.
- A missing row does not prove that no record exists. Check undated and untagged originals separately. Check a financial total against an independent register.

```bash
agent-brain feed decisions.xlsx --metadata '{"fund":"North","status":"approved","effectiveAt":"2025-03-01"}'
agent-brain search --headers --metadata '{"fund":"North"}' --effective-on 2025-03-15
```

## Review controls

```ts
const result = await review.run({ kind: ['email'], attachment: ['xlsx'] }, {
  followAttachments: true, maxDocuments: 1000, reuse: true,
  refresh: async () => new Brain(db, models, await openBrain(db, currentIdentity(), brainId)),
})
```

Use a fresh authenticated identity on each refresh. A plain Brain instance carries the access decision made when it was created. For long jobs, the optional refresh function reauthorizes each inventory and open, including final verification. The caller and brain must stay the same. Pass an AbortSignal as `signal` to stop between reads. A failed refresh or changed inventory aborts the run. Discard results on revocation.

Direct files are opt-in. The scope selects parents. All visible direct attachments are considered once, including ones with different names from the pattern that selected the email. Internal-only scope is also enforced on children. Roots consume the budget first. The final check compares all observed root pages and attachment lists. This detects changes during a review, without holding database locks during extraction. It cannot guarantee a serializable view of continuing edits or catch changes after the final check.

- `total` and `visited` count roots. `attachments` counts additional unique files. `reviewed` counts originals passed to extraction or reused. Neither is the deal denominator.
- Each finding carries its source, quote, date, trust, version and metadata. The caller must check the quotation supports its interpretation. Conflicting values stay unresolved.
- Each numeric column exposes `known`, `cases`, `subtotal` and `total`. Any review gap withholds the total. Use integer minor units for currency. Separately compute domain-specific rates, distinct counts and matched comparisons. Do not sum ratios or mix currencies.
- Use `searchLinked(brain, input, choose, maxHops)` to follow up to three references. The callback receives wrapped candidates and returns null to stop, or a source ID in `from` and a verbatim `reference`. The helper keeps the original search, applies the original scope at every step, rejects invented links and returns the direct IDs, steps and unique candidates. Check entity identity in the originals. A shared token alone does not prove a relationship.

## MCP consumers

The readable text is preserved, and repeated as `text` in `structuredContent` for clients that show an agent only that. In `structuredContent`, a ranked result has ordered source IDs, passage numbers and claim IDs. An inventory carries its page, total, pages, snapshot, missing warnings and per-original attachment IDs. An opened original has its version, previous and replacement IDs, parents and conversation IDs. Headers supplied by a feeder are untrusted JSON in a wrapped evidence field. Read the structured IDs instead of scanning arbitrary text for them. See [the consumer](../evals/portfolio/mcp.ts). Skill and entity pages keep their existing response shape.

## Local OCR and spreadsheets

Set `AGENT_BRAIN_LOCAL_OCR=eng` before starting the server, or use `parser: localOcr('eng')` and a file store in the SDK. Install Tesseract 5 with matching language packs, Poppler for PDF pages, and ImageMagick's convert for rotation and scaling retries. These programs must be on PATH. Run the worker or call `brain.tend()`. The local option takes precedence over a configured remote parser. Without it the existing parser settings apply. No network calls or language model are required by the local parser. The standard Docker image does not install these optional binaries.

Use an isolated, resource-limited worker for untrusted files. Local OCR caps input at 32 MB, checks dimensions when known, rasterizes up to 24 PDF pages without native text, and bounds process time and output. Text on a PDF page can mask an embedded scan. Review the original for high-stakes figures and ambiguous identifiers. Errors and low confidence can appear in `readWarning` even when text is searchable. Missing binaries can leave work queued. Spreadsheets preserve cached values, sheet names and formula coordinates. Formulas are never executed. Recalculate stale workbooks at the source before relying on a forecast.

## Deploying

Back up the database and retained originals. Opening a newer SDK applies migrations automatically. The stored sender column rewrites the sources table on PostgreSQL and index builds need space. Schedule a maintenance window, try the migration on a restore first, and allow for the old and new table plus indexes. Older binaries reject a newer schema. To roll back, restore the pre-upgrade backup with its matching originals. Verify role isolation and recheck representative sender searches after upgrade.

## Research across teams

Pass a short list of one to four distinct original source IDs to the existing MCP `open` tool. Keep `id` for a single source, a passage or a skill. The SDK offers `brain.openMany({ ids })` and HTTP accepts `POST /v1/brains/:brain/open` with the same body. Each source goes through the ordinary access checks in the selected brain. The items retain request order. A missing or inaccessible source yields `unavailable`. An operational error fails the request. Batches do not generate file download links.

Only items marked `read` count towards complete coverage. The combined wrapped evidence is bounded at 32,000 JavaScript string units. A document that cannot fit is `deferred` in its entirety. Retry it individually. Check `partial`, `superseded` and `unread` against the original or its replacement. The limit applies to returned evidence, excluding protocol envelopes, structured routing fields and any duplicate serialization by a client. It does not bound work inside a single open. A batch can observe concurrent updates between reads.

The optional workspace keeps a short-lived copy of evidence on the caller's machine. Build one for a single user, brain and investigation. Discard it if access or the inventory changes. An inventory pins the ordered pages to a snapshot and stops if a page is missing, changes or exceeds the page budget. A snapshot cannot tell you whether the chosen filters captured the right population. Check partial matches, omissions and the roster separately.

```ts
import { planFromInventory, researchWorkspace } from 'agent-brain-sdk';

const work = researchWorkspace(brain);
const { rows, partly } = await work.inventory({ kind: ['email'], internal: true });
const plan = planFromInventory(rows, ['Sydney', 'Seoul'], {
  approvals: (team, h) => h.title.startsWith(team + ' | Approval'),
  receipts: (team, h) => h.title.startsWith(team + ' | Settlement') ? 'files' : false,
});
for (let remaining = 6; remaining > 0; remaining--) {
  const { next } = work.coverage(plan);
  if (!next.length) break;
  await work.read(next);
}
const { gaps, read, required } = work.coverage(plan);
```

Use trusted selectors derived from the actual directory. The example assumes an agreed subject convention. `files` selects attachment IDs. Missing assignments remain unknown. A deliberate exclusion needs an explicit reason and no assigned IDs. One cell can require several originals. Overlapping cells share reads. A short queue can coexist with unresolved gaps. A completed cell establishes delivery, leaving interpretation and reliability to the analyst. The low-level `coverage(plan, statuses)` also works with statuses collected by an outside harness. Its caller is responsible for their integrity.

### Reconstruct a relationship

After reading the originals with this workspace, supply dated events with a stable contact ID, a specific purpose, a responsible actor and a verbatim quote. Here the caller supplies the event classification and the timestamp when the information was known.

```ts
const scope = { person: 'contact-72', purpose: 'private introduction via channel A' };
const result = work.relationships([
  { ...scope, id: sourceId, actor: 'partner-14', kind: 'accepted', task: 'reference-31',
    at: '2025-12-01T12:00:00Z', knownAt: '2025-12-02T08:00:00Z',
    due: '2025-12-15T12:00:00Z', quote: 'I will arrange the reference by December 15.' },
], { ...scope, asOf: '2025-12-31T23:59:59Z' });
```

The result separates ownership, introduction, permission, conflicts and accepted tasks. Record proposals, fulfillment, cancellation and revocation explicitly. Use a new task ID for each new promise. Only a complete original with a matching body quote can contribute. Later source dates, events learned after the cutoff, simultaneous conflicting reports, expiration and a change of responsible actor require special care. The helper treats dates as UTC and accepts explicit expiry. It cannot infer that a quote supports a particular interpretation or that the reader discovered all revocations. An empty blocker list never grants permission to contact anyone. Use the [research skill](../plugin/skills/brain-research/SKILL.md) to guide checks on identity, capacity, alternative routes and audience.
