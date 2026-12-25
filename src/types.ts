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
});
export type BrainInput = z.input<typeof BrainInput>;
/** `organization` is null for a brain that belongs to one person alone, and cannot be shared. */
export interface Brain { id: string; organization: string | null; name: string; purpose: string; domains: string[]; createdAt: string }

export const SourceKind = z.enum(['email', 'meeting', 'document', 'chat', 'note', 'web']);
export type SourceKind = z.infer<typeof SourceKind>;

/** Not a limit on what a brain can understand, but on what one request may hold in memory. Too long is refused, never cut. */
export const MAX_SOURCE_CHARS = 100_000_000;
export const FeedInput = z.object({
  /**
   * A stable name for the original: a message id, a file's URL, a meeting id. Feeding the same key
   * again with the same text does nothing; with new text it is a new version of the same thing.
   */
  key: Line(500),
  kind: SourceKind.default('document'),
  title: Line(300),
  text: Line(MAX_SOURCE_CHARS),
  /** Who wrote it, ideally with an address: "Mei Lin Tan <mei@example.com>". */
  author: Line(300).optional(),
  /** Everyone present or named on it. Whoever is in `author`, `to` or `cc` need not be repeated. */
  people: z.array(Line(300)).max(500).default([]),
  /** Whom an email or message was sent to: "you" in its text. */
  to: z.array(Line(300)).max(500).default([]),
  /** Who only got a copy. */
  cc: z.array(Line(300)).max(500).default([]),
  /** The key of the email or archive this came with. Its sender, date and trust hold for this too. */
  attachedTo: Line(500).optional(),
  /** Message ids of the conversation an email is part of, the first one first. */
  thread: z.array(Line(500)).max(500).default([]),
  /** When it was written or held, which may be long before it is fed. */
  at: z.coerce.date().optional(),
  url: z.url({ protocol: /^https?$/ }).max(2000).optional(),
  /** Lowers trust when the feeder knows the content came from outside. It can never raise it. */
  external: z.boolean().default(false),
  /** Why the feeder thinks the brain should have it. */
  why: z.string().trim().max(500).default(''),
});
export type FeedInput = z.input<typeof FeedInput>;

export type FeedResult =
  | { status: 'added' | 'updated' | 'unchanged'; id: SourceId }
  /** Someone removed it from this brain on purpose, so it is not taken back. */
  | { status: 'erased'; id: null };

export interface Source {
  id: SourceId; key: string; kind: SourceKind; title: string; author: string | null; people: string[]; to: string[]; cc: string[];
  at: string; url: string | null; trust: TrustName; why: string; version: number;
  /** A newer version took its place. */
  replacedBy: SourceId | null;
  fedBy: string | null; fedByName: string | null; fedAt: string; organised: boolean;
}

/** Something that came inside something else, or what it came in. */
export interface Attached { id: SourceId; name: string; title: string; kind: SourceKind; unread: string | null }

/**
 * current     believed now
 * past        was true, or was believed; a later claim or a new version closed it
 * disputed    contradicts a better-supported claim, so an owner has to settle it
 */
export const ClaimStatus = z.enum(['current', 'past', 'disputed']);
export type ClaimStatus = z.infer<typeof ClaimStatus>;

export interface Evidence { sourceId: SourceId; title: string; kind: SourceKind; at: string; trust: TrustName; quote: string }
export interface Claim {
  id: ClaimId; subject: EntityRef; relation: string; object: EntityRef | null; text: string;
  /** What else it is about, besides subject and object. */
  also: EntityRef[];
  status: ClaimStatus; from: string | null; until: string | null;
  replacedBy: ClaimId | null; disputes: ClaimId | null; trust: TrustName; evidence: Evidence[];
}

export interface EntityRef { id: EntityId; type: string; name: string }
export interface Entity extends EntityRef { also: string[]; claims: number }

/** The ontology: what kinds of thing and link this brain knows. It grows by proposal. */
export interface Term { name: string; of: 'entity' | 'relation'; about: string; status: 'active' | 'proposed' | 'rejected'; origin: 'seed' | 'owner' | 'brain'; uses: number }
export const TermInput = z.object({
  of: z.enum(['entity', 'relation']),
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

export const SearchInput = z.object({
  query: Line(2000),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  /** Also return what used to be true. Dates in the question turn this on by themselves. */
  history: z.boolean().default(false),
  /** Rough size of the answer in tokens. */
  budget: z.coerce.number().int().min(200).max(20_000).default(3000),
});
export type SearchInput = z.input<typeof SearchInput>;

export interface SearchResult {
  entities: Entity[];
  claims: Claim[];
  passages: { sourceId: SourceId; n: number; title: string; kind: SourceKind; at: string; trust: TrustName; heading: string; text: string; score: number;
    /** What this text says that has since changed, as it stands now. */
    changed: string[];
    /** What better-trusted sources say instead of what this text says, while an owner has yet to decide. */
    disputed: string[] }[];
  /** The next best originals, a line each, so a reader can see more ground for little. */
  more: { sourceId: SourceId; n: number; title: string; kind: SourceKind; at: string; trust: TrustName; text: string }[];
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
