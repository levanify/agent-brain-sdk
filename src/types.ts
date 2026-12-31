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
import { int, isoDate, isoDateTimeOffset, record, trimmed, urlOf, withDefault } from '@agent-kit/product/effect/schema';
import { Result, Schema, SchemaTransformation } from 'effect';
import type { ClaimId, EntityId, Id, SkillId, SourceId } from './ids.js';
import { atMost, date, flag, line, list, object, small, upTo, whole, yesNo } from './fields.js';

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
export const Role = Schema.Literals(['viewer', 'editor', 'owner']);
export type Role = typeof Role.Type;
export const RANK: Record<Role, number> = { viewer: 0, editor: 1, owner: 2 };

export const BrainInput = object({
  name: line(100),
  /** What this brain is for. The organiser reads it to decide what matters. */
  purpose: upTo(2000),
  /** Email domains of the people it belongs to. Mail from anywhere else counts as external. */
  domains: list(small.check(Schema.isPattern(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/))).check(Schema.isMaxLength(50)).pipe(withDefault([])),
  /** Which organisation it belongs to. Needed from someone who is in several. */
  organization: Schema.optional(atMost(200)),
  /** Dated claims, with their history and the map. The dearest by far, so nothing makes them unless asked. */
  facts: flag,
  /** Whom and what each part is about. Left out, defining a kind of thing puts it on. */
  labels: Schema.optional(Schema.Boolean),
});
export type BrainInput = typeof BrainInput.Encoded;
/** What a brain has made of its sources, besides searching them. What is left out stays as it is. */
export const Switches = object({ labels: Schema.optional(Schema.Boolean), facts: Schema.optional(Schema.Boolean) });
export type Switches = typeof Switches.Encoded;
/** `organization` is null for a brain that belongs to one person alone, and cannot be shared. */
export interface Brain { id: string; organization: string | null; name: string; purpose: string; domains: string[]; createdAt: string }

export const SourceKind = Schema.Literals(['email', 'meeting', 'document', 'chat', 'note', 'web']);
export type SourceKind = typeof SourceKind.Type;

/** Not a limit on what a brain can understand, but on what one request may hold in memory. Too long is refused, never cut. */
export const MAX_SOURCE_CHARS = 100_000_000;
/** Lists out of real mail hold empty entries. One of those is no reason to refuse the mail. */
const Lines = (max: number) => list(trimmed.check(Schema.isMaxCodePoints(max))).check(Schema.isMaxLength(5000)).pipe(
  Schema.decodeTo(list(Schema.String), SchemaTransformation.transform({ decode: (all) => all.filter(Boolean), encode: (all) => all })), withDefault([]));
/** Supplied by the feeder, never a way to set trust. Keep dates in UTC for exact filtering. */
const dateValue = Schema.Union([isoDate, isoDateTimeOffset]).check(Schema.makeFilter((v) => Number.isFinite(Date.parse(v)), { message: 'Invalid instant' }));
const metadataKey = Schema.String.check(Schema.isPattern(/^[a-zA-Z][a-zA-Z0-9_.-]{0,63}$/), Schema.makeFilter((k) => !['constructor', 'prototype'].includes(k)));
const EFFECTIVE = ['effectiveAt', 'effectiveUntil'];
/** The fields that this SDK reads itself have one way to be written. */
const metadataRule = (key: string) => (EFFECTIVE.includes(key) ? dateValue
  : key === 'status' ? Schema.Literals(['draft', 'proposed', 'approved', 'final', 'withdrawn'])
  : ['proposedBy', 'reviewedBy', 'approvedBy'].includes(key) ? line(300) : null);
const metadataIssues = (values: Readonly<Record<string, string | number | boolean>>): Schema.FilterIssue[] => [
  ...(Object.keys(values).length > 32 ? ['At most 32 fields'] : []),
  ...Object.entries(values).flatMap(([key, value]) => {
    const rule = metadataRule(key);
    return [
      ...(typeof value === 'string' && value.includes('\0') ? [{ path: [key], issue: 'NUL in metadata' }] : []),
      ...(rule && Result.isFailure(Schema.decodeUnknownResult(rule)(value)) ? [{ path: [key], issue: 'Invalid ' + key }] : []),
    ];
  }),
];
export const SourceMetadata = record(metadataKey, Schema.Union([line(500), Schema.Finite, Schema.Boolean])).check(Schema.makeFilter(metadataIssues)).pipe(
  Schema.decodeTo(Schema.Record(Schema.String, Schema.Union([Schema.String, Schema.Number, Schema.Boolean])), SchemaTransformation.transform({
    decode: (values) => Object.fromEntries(Object.entries(values).toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([key, value]) => [key, EFFECTIVE.includes(key) ? new Date(String(value)).toISOString() : value])),
    encode: (values) => values,
  })));
export type SourceMetadata = typeof SourceMetadata.Type;

/** What a source can be sorted by, given with it. */
export const METADATA = Schema.optional(SourceMetadata.check(Schema.makeFilter((m) => !m.effectiveUntil || Boolean(m.effectiveAt && m.effectiveAt < m.effectiveUntil),
  { message: 'effectiveUntil must follow effectiveAt' })));

export const FeedInput = object({
  /**
   * A stable name for the original: a message id, a file's URL, a meeting id. Feeding the same key
   * again with the same text and metadata does nothing. Changing either creates a new version.
   */
  key: line(500),
  metadata: METADATA,
  kind: SourceKind.pipe(withDefault('document')),
  title: line(300),
  text: line(MAX_SOURCE_CHARS),
  /** Who wrote it, ideally with an address: "Mei Lin Tan <mei@example.com>". */
  author: Schema.optional(line(300)),
  /** Everyone present or named on it. Whoever is in `author`, `to` or `cc` need not be repeated. */
  people: Lines(300),
  /** Whom an email or message was sent to: "you" in its text. */
  to: Lines(300),
  /** Who only got a copy. */
  cc: Lines(300),
  /** The key of the email or archive this came with. Its sender, date and trust hold for this too. */
  attachedTo: Schema.optional(line(500)),
  /** Message ids of the conversation an email is part of, the first one first. */
  thread: Lines(500),
  /** When it was written or held, which may be long before it is fed. Leave it out if you do not know: the text may say it. */
  at: Schema.optional(date),
  url: Schema.optional(urlOf(/^https?$/).check(Schema.isMaxCodePoints(2000))),
  /** Lowers trust when the feeder knows the content came from outside. It can never raise it. */
  external: flag,
  /** Why the feeder thinks the brain should have it. */
  why: upTo(500),
});
export type FeedInput = typeof FeedInput.Encoded;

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
export const Filter = object({
  do: Schema.Literals(['take', 'leave_out']),
  name: upTo(100),
  /** An address, a domain, or part of a name. */
  from: Schema.optional(list(line(200)).check(Schema.isMaxLength(500))),
  /** The same, for whoever it was sent or copied to. */
  to: Schema.optional(list(line(200)).check(Schema.isMaxLength(500))),
  /** Words or phrases in the subject. `*` stands for any letters. */
  subject: Schema.optional(list(line(200)).check(Schema.isMaxLength(500))),
  /** The same, in the subject or the text. */
  words: Schema.optional(list(line(200)).check(Schema.isMaxLength(500))),
  /** Names of files, like `*.ics`. */
  file: Schema.optional(list(line(200)).check(Schema.isMaxLength(500))),
  kind: Schema.optional(list(SourceKind)),
  external: Schema.optional(Schema.Boolean),
  olderThanDays: Schema.optional(int.check(Schema.isGreaterThanOrEqualTo(1))),
  largerThanMb: Schema.optional(Schema.Finite.check(Schema.isGreaterThan(0))),
  /** Only in the rules of a brain: comes before everyone's own rules, so only an owner can let in what it keeps out. */
  fixed: flag,
});
export type Filter = typeof Filter.Type;
/** What may come in, and what to look for in it. Of a brain, set by an owner, or of one person, for what they feed. */
export const POLICY = {
  /** The first that fits decides. What none fits is taken. */
  filters: list(Filter).check(Schema.isMaxLength(500)).pipe(withDefault([])),
  /** For a model that looks at each email the rules let through: what to keep and what to leave out, in plain words. */
  screen: upTo(4000),
  /** For the organiser: what to look for and record, in plain words. */
  extract: upTo(4000),
};
export const PolicyInput = object(POLICY);
export type PolicyInput = typeof PolicyInput.Encoded;
export type Policy = typeof PolicyInput.Type;
export interface LeftOut { key: string; title: string; author: string | null; at: string | null; reason: string; by: string | null; leftAt: string; allowed: boolean }

/**
 * Where the date of a source comes from. "given": the headers of a mail, or whoever fed it. "text": it says so itself.
 * Only likely: "name" of the file, "file" for when it was last saved, "mail" for the one it came with.
 * "added": nothing shows it, so it is not known.
 */
export type DatedBy = 'given' | 'text' | 'name' | 'file' | 'mail' | 'added';
/** One bounded set of complete originals. Never accepts names, passages, or actions. */
export const BatchInput = Schema.Struct({
  ids: list(Schema.String.check(Schema.isPattern(/^s_[a-f0-9]{16}$/))).check(Schema.isMinLength(1), Schema.isMaxLength(4),
    Schema.makeFilter((ids) => new Set(ids).size === ids.length, { message: 'Duplicate source ID' })),
});
export type BatchInput = typeof BatchInput.Encoded;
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
export const LookInput = object({
  show: Schema.Literals(['all', 'emails', 'files', 'facts', 'left_out']).pipe(withDefault('all')),
  /** Only what the one who asks fed. */
  mine: yesNo.pipe(withDefault(false)),
  words: upTo(200),
  offset: whole(0).pipe(withDefault(0)), limit: whole(1, 200).pipe(withDefault(50)),
});
export type LookInput = typeof LookInput.Encoded;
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
export const ClaimStatus = Schema.Literals(['current', 'past', 'disputed']);
export type ClaimStatus = typeof ClaimStatus.Type;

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
export const TermInput = object({
  of: Schema.Literals(['entity', 'relation', 'topic']),
  name: small.check(Schema.isPattern(/^[a-z][a-z0-9]*(_[a-z0-9]+)*$/, { message: 'use lowercase words joined by underscores' }), Schema.isMaxCodePoints(40)),
  about: line(300),
});
export type TermInput = typeof TermInput.Encoded;

export interface Skill {
  id: SkillId; name: string; description: string; body: string; version: number;
  status: 'proposed' | 'approved' | 'suspended' | 'rejected' | 'retired';
  /** Why it is suspended. */
  reason: string | null;
  sources: SourceId[]; createdAt: string; approvedBy: string | null;
}

/** A standing instruction someone's own agent follows on a schedule to bring the brain new material. */
export const RuleInput = object({
  name: line(100),
  /** Plain words: where to look, what is relevant, what to leave out. */
  instructions: line(4000),
  schedule: line(100).pipe(withDefault('every weekday morning')),
});
export type RuleInput = typeof RuleInput.Encoded;
export interface Rule { id: Id<'rule'>; name: string; instructions: string; schedule: string; owner: string; ownerName: string | null; lastRunAt: string | null; paused: boolean }

/** One, or a list. */
const OneOrMore = (max: number, most: number) => Schema.Union([line(max), list(line(max)).check(Schema.isMinLength(1), Schema.isMaxLength(most))]).pipe(
  Schema.decodeTo(list(Schema.String), SchemaTransformation.transform({ decode: (v) => [v].flat(), encode: (v) => v })));
/** What to look in. All given conditions must hold. They hold for originals, and for claims through the originals they rest on. */
const scope = {
  /** Match every supplied scalar exactly, including its type. */
  metadata: Schema.optional(SourceMetadata),
  /** Explicit validity interval on a current original. Distinct from when it was written. */
  effectiveOn: Schema.optional(dateValue),
  kind: Schema.optional(list(SourceKind).check(Schema.isMinLength(1))),
  /** Types or names of files: "pdf", "xlsx", "budget*". */
  file: Schema.optional(list(line(200)).check(Schema.isMinLength(1), Schema.isMaxLength(50))),
  /** Exact author, mailbox or chat/meeting speaker labels. Any supplied label may match. */
  by: Schema.optional(OneOrMore(200, 10)),
  /** Who wrote it: a name or an address. */
  from: Schema.optional(line(200)),
  /** Case-insensitive literal substring of an email subject, never the body. */
  subject: Schema.optional(line(300)),
  /** Emails in the same conversation as this source, including the source. */
  threadOf: Schema.optional(line(100)),
  /** A direct addressee or a copied recipient. An email address matches a whole mailbox. */
  to: Schema.optional(line(200)),
  cc: Schema.optional(line(200)),
  /** Parent originals carrying a matching direct attachment, e.g. ["xlsx", "budget*"]. */
  attachment: Schema.optional(list(line(200)).check(Schema.isMinLength(1), Schema.isMaxLength(50))),
  /** Anyone on it: who wrote it, got it, was copied or attended. */
  person: Schema.optional(line(200)),
  /** Written on this day or later, and before this day. */
  after: Schema.optional(date), before: Schema.optional(date),
  /** Leaves out what was written outside the team. */
  internal: Schema.optional(Schema.Boolean),
  /** Names or `e_` ids: only originals that name all of them, under any of their names, and claims about all of them. */
  about: Schema.optional(OneOrMore(300, 10)),
  /** Only claims with this relation, and originals such claims rest on. */
  relation: Schema.optional(line(40)),
  /** `s_` ids: only these originals, what came with them, and their conversations. */
  within: Schema.optional(OneOrMore(100, 50)),
};
const SearchScope = object(scope);
export type SearchScope = typeof SearchScope.Type;
export type SearchScopeInput = typeof SearchScope.Encoded;
export const SCOPE = Object.keys(scope) as (keyof SearchScope)[];
const NOTHING_ASKED = { path: ['query'], issue: 'Give words to look for, or a condition.' };
export const SearchInput = object({
  ...scope,
  /** Empty lists what fits the conditions, newest first. */
  query: upTo(2000),
  limit: whole(1, 50).pipe(withDefault(10)),
  /** Also return what used to be true. Dates in the question turn this on by themselves. */
  history: flag,
  /** Rough size of the answer in tokens. */
  budget: whole(200, 20_000).pipe(withDefault(3000)),
}).check(Schema.makeFilter((q) => q.query || SCOPE.some((k) => q[k] !== undefined) ? undefined : NOTHING_ASKED));
export type SearchInput = typeof SearchInput.Encoded;

/** Everything that fits, page by page. */
export const EveryInput = object({
  ...scope,
  /** Chronological order of dated originals. Undated records sort last. */
  order: Schema.Literals(['newest', 'oldest']).pipe(withDefault('newest')),
  metadataOnly: flag,
  /** Return the first page's token on subsequent pages to reject a changed population. */
  snapshot: Schema.optional(Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/))),
  /** A document fits if it holds all of these words, anywhere in it. Between other ways to say it stands OR: `noise OR too loud`. */
  query: upTo(500),
  page: whole(1).pipe(withDefault(1)),
  limit: whole(1, 200).pipe(withDefault(40)),
}).check(Schema.makeFilter((q) => q.metadataOnly || q.query || SCOPE.some((k) => q[k] !== undefined) ? undefined : NOTHING_ASKED));
export type EveryInput = typeof EveryInput.Encoded;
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
export const Decision = object({ id: line(100), approve: Schema.Boolean, note: upTo(500) });
export type Decision = typeof Decision.Encoded;

export interface Gap { id: Id<'gap'>; question: string; times: number; lastAt: string }

/** What an id or a name leads to. */
export type Opened =
  | { kind: 'source'; source: Source; text: string; claims: Claim[]; changed: { quote: string; now: string }[]; disputed: { quote: string; now: string }[];
    /** The passage asked for, with `s_...#3`. */
    passage: number | null;
    /** What came with it, what it came with, and the rest of its conversation. */
    inside: Attached[]; cameWith: Attached[]; conversation: Attached[] }
  | { kind: 'entity'; entity: Entity; page: string; claims: Claim[];
    /** The latest originals that name it, by their labels. */
    named: Attached[];
    /** What is named most often in the same part of a text. */
    together: (EntityRef & { sources: number })[] }
  | { kind: 'claim'; claim: Claim; history: Claim[] }
  | { kind: 'skill'; skill: Skill }
  | { kind: 'several'; entities: Entity[] };

/** Someone as this brain sees them now. `agent` is the name of the agent that acts for them, if one does. */
export interface Member { id: string; name: string; role: Role; agent: string | null }
/** A brain at a glance. */
export interface Overview {
  brain: Brain; me: Member; sources: number; claims: number; entities: number; pending: number; review: number;
  top: Entity[]; latest: Source[]; skills: Pick<Skill, 'id' | 'name' | 'description'>[]; types: { type: string; n: number }[];
  /** What is made here of what is fed, besides searching it. */
  on: { facts: boolean; labels: boolean };
  model: { organiser: string | null; labeller: string | null; embedder: string | null; calls: number; tokens: number; lastError: string | null };
}
