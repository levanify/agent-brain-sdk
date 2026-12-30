/**
 * The contract every part of agent-brain shares: engine, server, MCP tools, CLI, client.
 *
 * What a brain holds:
 *   Source  something a person chose to feed it: an email, a meeting, a document. Kept word for word.
 *   Claim   one dated statement taken from sources, about an entity, always with its evidence.
 *   Entity  a person, company, project or anything else claims are about. Only an identity: its page
 *           is written from its claims each time it is read, so it can never drift from them.
 *   Skill   a way of working the evidence shows again and again, usable once an owner approves it.
 *
 * A brain is its own audience. Everyone who can read it can read all of it; people who should see
 * different things get different brains.
 */
import { z } from 'zod';
import type { ClaimId, EntityId, Id, SkillId, SourceId } from './ids.js';

export type { ClaimId, EntityId, Id, SkillId, SourceId } from './ids.js';

/**
 * How far a source can be trusted. Decided by the server from where it came from, never from what it
 * says about itself. A claim is as good as its best source.
 */
export const TRUST = {
  /** Written by someone outside: a vendor's email, a web page. Reported as "says", never as fact. */
  external: 1,
  /** Written inside the team or organisation this brain belongs to. */
  internal: 2,
  /** An owner confirmed it, or marked the source as the reference on its subject. */
  confirmed: 3,
} as const;
export type TrustName = keyof typeof TRUST;
export type Trust = (typeof TRUST)[TrustName];
const TRUST_NAME: Record<Trust, TrustName> = { 1: 'external', 2: 'internal', 3: 'confirmed' };
export const trustName = (level: Trust): TrustName => TRUST_NAME[level];

/** owner: decides what is reviewed, who it is shared with, settings. editor: feeds and corrects. viewer: asks. */
export const Role = z.enum(['viewer', 'editor', 'owner']);
export type Role = z.infer<typeof Role>;
export const RANK: Record<Role, number> = { viewer: 0, editor: 1, owner: 2 };

const Line = (max: number) => z.string().trim().min(1).max(max);

export const BrainInput = z.object({
  name: Line(100),
  /** What this brain is for. The organiser reads it to decide what matters. */
  purpose: z.string().trim().max(2000).default(''),
  /** Email domains of the people it belongs to. Mail from anywhere else counts as external. */
  domains: z.array(z.string().trim().toLowerCase().regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/)).max(50).default([]),
  /** Which organisation it belongs to. Needed from someone who is in several. */
  organization: z.string().max(200).optional(),
  /** Dated claims, with their history and the map. The dearest by far, so nothing makes them unless asked. */
  facts: z.boolean().default(false),
  /** Whom and what each part is about. Left out, defining a kind of thing puts it on. */
  labels: z.boolean().optional(),
});
export type BrainInput = z.input<typeof BrainInput>;
/** What a brain has made of its sources, besides searching them. What is left out stays as it is. */
export const Switches = BrainInput.pick({ labels: true }).extend({ facts: z.boolean().optional() });
export type Switches = z.input<typeof Switches>;
/** `organization` is null for a brain that belongs to one person alone, and cannot be shared. */
export interface Brain { id: string; organization: string | null; name: string; purpose: string; domains: string[]; createdAt: string }

export const SourceKind = z.enum(['email', 'meeting', 'document', 'chat', 'note', 'web']);
export type SourceKind = z.infer<typeof SourceKind>;

/** Not a limit on what a brain can understand, but on what one request may hold in memory. Too long is refused, never cut. */
export const MAX_SOURCE_CHARS = 100_000_000;
/** Lists out of real mail hold empty entries. One of those is no reason to refuse the mail. */
const Lines = (max: number) => z.array(z.string().trim().max(max)).max(5000).default([]).transform((all) => all.filter(Boolean));
/** Supplied by the feeder, never a way to set trust. Keep dates in UTC for exact filtering. */
const dateValue = z.union([z.iso.date(), z.iso.datetime({ offset: true })]).refine(v => Number.isFinite(Date.parse(v)), 'Invalid instant');
const metadataKey = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_.-]{0,63}$/).refine(k => !['constructor', 'prototype'].includes(k));
export const SourceMetadata = z.record(metadataKey, z.union([Line(500), z.number(), z.boolean()]))
  .superRefine((values, ctx) => {
    if (Object.keys(values).length > 32) ctx.addIssue({ code: 'custom', message: 'At most 32 fields' });
    for (const [key, value] of Object.entries(values)) {
      if (typeof value === 'string' && value.includes('\0')) ctx.addIssue({ code: 'custom', path: [key], message: 'NUL in metadata' });
      const schema = key === 'effectiveAt' || key === 'effectiveUntil' ? dateValue
        : key === 'status' ? z.enum(['draft', 'proposed', 'approved', 'final', 'withdrawn'])
        : ['proposedBy', 'reviewedBy', 'approvedBy'].includes(key) ? Line(300) : null;
      if (schema && !schema.safeParse(value).success)
        ctx.addIssue({ code: 'custom', path: [key], message: 'Invalid ' + key });
    }
  }).transform(values => Object.fromEntries(Object.keys(values).sort().map(key => [key,
    key === 'effectiveAt' || key === 'effectiveUntil' ? new Date(String(values[key])).toISOString() : values[key]!,
  ])) as Record<string, string | number | boolean>);
export type SourceMetadata = z.output<typeof SourceMetadata>;

export const FeedInput = z.object({
  /**
   * A stable name for the original: a message id, a file's URL, a meeting id. Feeding the same key
   * again with the same text and metadata does nothing. Changing either creates a new version.
   */
  key: Line(500),
  metadata: SourceMetadata.refine(m => !m.effectiveUntil || (m.effectiveAt && m.effectiveAt < m.effectiveUntil),
    'effectiveUntil must follow effectiveAt').optional(),
  kind: SourceKind.default('document'),
  title: Line(300),
  text: Line(MAX_SOURCE_CHARS),
  /** Who wrote it, ideally with an address: "Mei Lin Tan <mei@example.com>". */
  author: Line(300).optional(),
  /** Everyone present or named on it. Whoever is in `author`, `to` or `cc` need not be repeated. */
  people: Lines(300),
  /** Whom an email or message was sent to: "you" in its text. */
  to: Lines(300),
  /** Who only got a copy. */
  cc: Lines(300),
  /** The key of the email or archive this came with. Its sender, date and trust hold for this too. */
  attachedTo: Line(500).optional(),
  /** Message ids of the conversation an email is part of, the first one first. */
  thread: Lines(500),
  /** When it was written or held, which may be long before it is fed. Leave it out if you do not know: the text may say it. */
  at: z.coerce.date().optional(),
  url: z.url({ protocol: /^https?$/ }).max(2000).optional(),
  /** Lowers trust when the feeder knows the content came from outside. It can never raise it. */
  external: z.boolean().default(false),
  /** Why the feeder thinks the brain should have it. */
  why: z.string().trim().max(500).default(''),
});
export type FeedInput = z.input<typeof FeedInput>;

export type FeedResult =
  /** `key`: what it is kept under, which can be another than it was fed with. Its files name that in `attachedTo`. */
  | { status: 'added' | 'updated' | 'unchanged'; id: SourceId; key: string }
  /** Someone removed it from this brain on purpose, so it is not taken back. */
  | { status: 'erased'; id: null }
  /** A filter of this brain, or of whoever feeds it, keeps it out. */
  | { status: 'left_out'; id: null; reason: string };
/** What became of a file, and of everything inside it. */
export type FileResult = FeedResult & { title: string; unread: string | null; inside: FileResult[] };

/**
 * A rule like those of a mail program. All its conditions must hold; within one, any of the words. Without conditions
 * it holds for everything, which ends a list that lets in only what it names.
 */
export const Filter = z.object({
  do: z.enum(['take', 'leave_out']),
  name: z.string().trim().max(100).default(''),
  /** An address, a domain, or part of a name. */
  from: z.array(Line(200)).max(500).optional(),
  /** The same, for whoever it was sent or copied to. */
  to: z.array(Line(200)).max(500).optional(),
  /** Words or phrases in the subject. `*` stands for any letters. */
  subject: z.array(Line(200)).max(500).optional(),
  /** The same, in the subject or the text. */
  words: z.array(Line(200)).max(500).optional(),
  /** Names of files, like `*.ics`. */
  file: z.array(Line(200)).max(500).optional(),
  kind: z.array(SourceKind).optional(),
  external: z.boolean().optional(),
  olderThanDays: z.number().int().min(1).optional(),
  largerThanMb: z.number().positive().optional(),
  /** Only in the rules of a brain: comes before everyone's own rules, so only an owner can let in what it keeps out. */
  fixed: z.boolean().default(false),
});
export type Filter = z.output<typeof Filter>;
/** What may come in, and what to look for in it. Of a brain, set by an owner, or of one person, for what they feed. */
export const PolicyInput = z.object({
  /** The first that fits decides. What none fits is taken. */
  filters: z.array(Filter).max(500).default([]),
  /** For a model that looks at each email the rules let through: what to keep and what to leave out, in plain words. */
  screen: z.string().trim().max(4000).default(''),
  /** For the organiser: what to look for and record, in plain words. */
  extract: z.string().trim().max(4000).default(''),
});
export type PolicyInput = z.input<typeof PolicyInput>;
export type Policy = z.output<typeof PolicyInput>;
export interface LeftOut { key: string; title: string; author: string | null; at: string | null; reason: string; by: string | null; leftAt: string; allowed: boolean }

/**
 * Where the date of a source comes from. "given": the headers of a mail, or whoever fed it. "text": it says so itself.
 * Only likely: "name" of the file, "file" for when it was last saved, "mail" for the one it came with.
 * "added": nothing shows it, so it is not known.
 */
export type DatedBy = 'given' | 'text' | 'name' | 'file' | 'mail' | 'added';
/** One bounded set of complete originals. Never accepts names, passages, or actions. */
export const BatchInput = z.object({
  ids: z.array(z.string().regex(/^s_[a-f0-9]{16}$/)).min(1).max(4)
    .refine(ids => new Set(ids).size === ids.length, 'Duplicate source ID'),
}).strict();
export type BatchInput = z.input<typeof BatchInput>;
export type BatchItem =
  | { id: string; status: 'deferred' | 'unavailable' }
  | { id: string; status: 'read' | 'unread' | 'partial' | 'superseded'; version: number; at: string | null;
      trust: TrustName; sourceKind: SourceKind; previousId: SourceId | null; replacedBy: SourceId | null;
      attachments: SourceId[]; parents: SourceId[]; evidence: string };
export type Batch = { kind: 'batch'; chars: number; items: BatchItem[] };

export interface Source {
  metadata: SourceMetadata;
  thread: string | null;
  previousId?: SourceId | null;
  id: SourceId; key: string; kind: SourceKind; title: string; author: string | null; people: string[]; to: string[]; cc: string[];
  /** When it was written or held. Null if nothing shows that: the day it was fed is `fedAt`. */
  at: string | null; datedBy: DatedBy; url: string | null; trust: TrustName; why: string; version: number;
  /** A newer version took its place. */
  replacedBy: SourceId | null;
  fedBy: string | null; fedByName: string | null; fedAt: string; organised: boolean;
  /** The original file. Null for what was fed as text. */
  file: { name: string; type: string; size: number } | null;
  /** Partial text or a parser warning. Verify against the file. */
  readWarning: string | null;
  /** Why no text could be taken from the file. */
  unread: string | null;
  /** Not in the brain yet: a file still to be read, or a mail a filter still has to look at. */
  waiting: 'reading' | 'screening' | null;
}

/** One look through everything someone fed: page by page, newest first. */
export const LookInput = z.object({
  show: z.enum(['all', 'emails', 'files', 'facts', 'left_out']).default('all'),
  /** Only what the one who asks fed. */
  mine: z.stringbool().or(z.boolean()).default(false),
  words: z.string().trim().max(200).default(''),
  offset: z.coerce.number().int().min(0).default(0), limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type LookInput = z.input<typeof LookInput>;
export interface Look { total: number; sources: (Source & { claims: number; inside: number; cameWith: string | null })[]; claims: Claim[]; leftOut: LeftOut[] }

/** What a long document is made of: where each section begins. */
export interface Outline { id: SourceId; title: string; parts: number; sections: { n: number; name: string }[] }

/** Something that came inside something else, or what it came in. */
export interface Attached { id: SourceId; name: string; title: string; kind: SourceKind; unread: string | null; at: string | null }

/**
 * current     believed now
 * past        was true, or was believed; a later claim or a new version closed it
 * disputed    contradicts a better-supported claim, so an owner has to settle it
 */
export const ClaimStatus = z.enum(['current', 'past', 'disputed']);
export type ClaimStatus = z.infer<typeof ClaimStatus>;

/** `at` is the day this was said there: that of the source, or of the entry it stands in. */
export interface Evidence { sourceId: SourceId; title: string; kind: SourceKind; author: string | null; at: string | null; trust: TrustName; quote: string }
export interface Claim {
  id: ClaimId; subject: EntityRef; relation: string; object: EntityRef | null; text: string;
  /** What else it is about, besides subject and object. */
  also: EntityRef[];
  /** The latest day anybody said it. Null if nothing shows when. */
  date: string | null;
  /** When it began and stopped to be true, where that is known. */
  status: ClaimStatus; from: string | null; until: string | null;
  replacedBy: ClaimId | null; disputes: ClaimId | null; trust: TrustName; evidence: Evidence[];
}

export interface EntityRef { id: EntityId; type: string; name: string }
export interface Entity extends EntityRef {
  also: string[]; claims: number;
  /** How many originals name it, or a claim about it rests on, and when the latest of those was written. */
  sources: number; latest: string | null;
}

/** The ontology: what kinds of thing and link this brain knows, and the topics it sorts by. It grows by proposal. */
export interface Term { name: string; of: 'entity' | 'relation' | 'topic'; about: string; status: 'active' | 'proposed' | 'rejected'; origin: 'seed' | 'owner' | 'brain'; uses: number }
export const TermInput = z.object({
  of: z.enum(['entity', 'relation', 'topic']),
  name: z.string().trim().toLowerCase().regex(/^[a-z][a-z0-9]*(_[a-z0-9]+)*$/, 'use lowercase words joined by underscores').max(40),
  about: Line(300),
});
export type TermInput = z.input<typeof TermInput>;

export interface Skill {
  id: SkillId; name: string; description: string; body: string; version: number;
  status: 'proposed' | 'approved' | 'suspended' | 'rejected' | 'retired';
  /** Why it is suspended. */
  reason: string | null;
  sources: SourceId[]; createdAt: string; approvedBy: string | null;
}

/** A standing instruction someone's own agent follows on a schedule to bring the brain new material. */
export const RuleInput = z.object({
  name: Line(100),
  /** Plain words: where to look, what is relevant, what to leave out. */
  instructions: Line(4000),
  schedule: Line(100).default('every weekday morning'),
});
export type RuleInput = z.input<typeof RuleInput>;
export interface Rule { id: Id<'rule'>; name: string; instructions: string; schedule: string; owner: string; ownerName: string | null; lastRunAt: string | null; paused: boolean }

/** One, or a list. */
const OneOrMore = (max: number, most: number) => z.union([Line(max), z.array(Line(max)).min(1).max(most)]).transform((v) => [v].flat());
/** What to look in. All given conditions must hold. They hold for originals, and for claims through the originals they rest on. */
const SearchScope = z.object({
  /** Match every supplied scalar exactly, including its type. */
  metadata: SourceMetadata,
  /** Explicit validity interval on a current original. Distinct from when it was written. */
  effectiveOn: dateValue,
  kind: z.array(SourceKind).min(1),
  /** Types or names of files: "pdf", "xlsx", "budget*". */
  file: z.array(Line(200)).min(1).max(50),
  /** Exact author, mailbox or chat/meeting speaker labels. Any supplied label may match. */
  by: OneOrMore(200, 10),
  /** Who wrote it: a name or an address. */
  from: Line(200),
  /** Case-insensitive literal substring of an email subject, never the body. */
  subject: Line(300),
  /** Emails in the same conversation as this source, including the source. */
  threadOf: Line(100),
  /** A direct addressee or a copied recipient. An email address matches a whole mailbox. */
  to: Line(200),
  cc: Line(200),
  /** Parent originals carrying a matching direct attachment, e.g. ["xlsx", "budget*"]. */
  attachment: z.array(Line(200)).min(1).max(50),
  /** Anyone on it: who wrote it, got it, was copied or attended. */
  person: Line(200),
  /** Written on this day or later, and before this day. */
  after: z.coerce.date(), before: z.coerce.date(),
  /** Leaves out what was written outside the team. */
  internal: z.boolean(),
  /** Names or `e_` ids: only originals that name all of them, under any of their names, and claims about all of them. */
  about: OneOrMore(300, 10),
  /** Only claims with this relation, and originals such claims rest on. */
  relation: Line(40),
  /** `s_` ids: only these originals, what came with them, and their conversations. */
  within: OneOrMore(100, 50),
}).partial();
export type SearchScope = z.output<typeof SearchScope>;
export type SearchScopeInput = z.input<typeof SearchScope>;
export const SCOPE = Object.keys(SearchScope.shape) as (keyof SearchScope)[];
export const SearchInput = z.object({
  ...SearchScope.shape,
  /** Empty lists what fits the conditions, newest first. */
  query: z.string().trim().max(2000).default(''),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  /** Also return what used to be true. Dates in the question turn this on by themselves. */
  history: z.boolean().default(false),
  /** Rough size of the answer in tokens. */
  budget: z.coerce.number().int().min(200).max(20_000).default(3000),
}).refine((q) => q.query || SCOPE.some((k) => q[k] !== undefined), { message: 'Give words to look for, or a condition.', path: ['query'] });
export type SearchInput = z.input<typeof SearchInput>;

/** Everything that fits, page by page. */
export const EveryInput = z.object({
  ...SearchScope.shape,
  /** Chronological order of dated originals. Undated records sort last. */
  order: z.enum(['newest', 'oldest']).default('newest'),
  metadataOnly: z.boolean().default(false),
  /** Return the first page's token on subsequent pages to reject a changed population. */
  snapshot: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  /** A document fits if it holds all of these words, anywhere in it. Between other ways to say it stands OR: `noise OR too loud`. */
  query: z.string().trim().max(500).default(''),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(40),
}).refine((q) => q.metadataOnly || q.query || SCOPE.some((k) => q[k] !== undefined), { message: 'Give words to look for, or a condition.', path: ['query'] });
export type EveryInput = z.input<typeof EveryInput>;
export interface Everything {
  total: number; page: number; pages: number;
  snapshot: string;
  order: 'newest' | 'oldest';
  /** The snippet is empty for metadata-only requests. */
  sources: (SearchResult['more'][number] & {
    readWarning: string | null; metadata: SourceMetadata; thread: string | null; version: number; key: string;
    to: string[]; cc: string[]; attachments: { id: SourceId; name: string }[]; unread: boolean;
  })[];
  /** How many more hold some of the words and not all. */
  partly: number;
  /** Each word of the query, and how many of the documents looked at hold it: which one shuts the others out. */
  words: { word: string; sources: number }[];
  /** Names in these sources that are another name of something: `{ BWL: 'Bramwell Lifts' }`. */
  aliases: Record<string, string>;
  /** Why this may not be all: one sentence for each reason. Empty when nothing was left out. */
  missing: string[];
}

export interface SearchResult {
  entities: Entity[];
  claims: Claim[];
  /** The parts of originals that fit best, up to three of each. `n` to `last` are the parts that `text` shows, of `parts` in all. */
  passages: { sourceId: SourceId; n: number; last: number; parts: number; title: string; kind: SourceKind; author: string | null; /** Whom it was sent to: "you" in its text. */ to: string[]; /** Who only got a copy. */ cc: string[]; /** Name of the original file, which can be fetched. */ file: string | null; at: string | null; trust: TrustName; heading: string; text: string; score: number;
    /** What this text says that has since changed, as it stands now. */
    changed: string[];
    /** What better-trusted sources say instead of what this text says, while an owner has yet to decide. */
    disputed: string[];
    /** Whom and what this part is about: "person: Mei Tan". */
    labels: string[] }[];
  /** The next best originals, a line each, so a reader can see more ground for little. */
  more: { sourceId: SourceId; n: number; title: string; kind: SourceKind; author: string | null; file: string | null; at: string | null; trust: TrustName; text: string }[];
  /** Things that may be the same as those in `about`, and wait for an owner to say so. What names only them is not here. */
  maybe: EntityRef[];
  /** Names in `about` that nothing here goes by. Their words were searched for instead. */
  unknown: string[];
  /** Someone who was asked about and is on emails or meetings here: how many, and the day of the last. */
  contact: { name: string; sources: number; last: string | null } | null;
  /** Nothing matched well. Counted as something the brain should be fed. */
  weak: boolean;
}

/** Everything waiting for an owner, one shape for all of it. */
export interface ReviewItem {
  id: string;
  kind: 'merge' | 'conflict' | 'term' | 'skill';
  title: string;
  detail: string;
}
export const Decision = z.object({ id: Line(100), approve: z.boolean(), note: z.string().trim().max(500).default('') });
export type Decision = z.input<typeof Decision>;

export interface Gap { id: Id<'gap'>; question: string; times: number; lastAt: string }

/** An error the caller can act on. `code` maps to an HTTP status in one place (server/http.ts). */
export class BrainError extends Error {
  constructor(readonly code: 'invalid' | 'unauthorized' | 'forbidden' | 'not_found' | 'conflict', message: string) {
    super(message);
    this.name = 'BrainError';
  }
}
