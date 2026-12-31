/** Everything that the dashboard knows, what can happen on it, and what it asks the browser to do. */
import type * as brain from '../src/types.js';

/** What stands after `#` in the address: `#/<brain>/<page>/<id>?<asked>`. */
export interface Address { place: string; page: string; id: string | undefined; asked: ReadonlyMap<string, string> }

export interface Us { alone: boolean; person: { id: string; name: string }; organizations: { id: string; name: string }[] }
export type OwnBrain = brain.Brain & { role: brain.Role };
export interface Connecting { address: string; key: string | null; page: string | null }
export interface Thing { id: string; type: string; name: string }
/** `links`: how many it has. */
export type Spot = Thing & { links: number };
export interface Line { from: string; to: string; sources: number }
export interface Graph { nodes: readonly Spot[]; links: readonly Line[] }
export interface Whole extends Graph { sources: number; crowded: Thing[]; all: { nodes: number; links: number } }
export interface Way { from: brain.Entity[]; to: brain.Entity[]; links: { claim: brain.Claim }[] }
export interface Named { id: string; title: string }
export type Opened<Kind extends brain.Opened['kind']> = Extract<brain.Opened, { kind: Kind }>;

/** One condition of a rule, as it stands in its fields. */
export interface Condition { id: number; field: string; value: string }
/** One rule of what may come in, while somebody works on it. `name` has no field, and is kept. */
export interface Rule { id: number; leaves: boolean; fixed: boolean; name: string; conditions: readonly Condition[] }
export interface Policy { rules: readonly Rule[]; screen: string; extract: string }
export type Whose = 'mine' | 'brain';
/** What somebody did to the rules. */
export type RuleChange =
  | { is: 'added' } | { is: 'deleted' | 'up' | 'down' | 'condition'; rule: number }
  | { is: 'does'; rule: number; leaves: boolean } | { is: 'fixed'; rule: number; fixed: boolean }
  | { is: 'field' | 'value'; rule: number; condition: number; to: string } | { is: 'dropped'; rule: number; condition: number };

export const SHOW = [['all', 'All sources'], ['emails', 'Emails'], ['files', 'Files and notes'], ['facts', 'Facts'], ['left_out', 'Left out']] as const;
/** Which part of all sources is looked at. */
export interface Looking { show: (typeof SHOW)[number][0]; mine: boolean; words: string; from: number }

/** A file that was sent, and what became of it. */
export interface Sent { id: number; name: string; became: brain.FileResult | { failed: string } | null }

/** What was loaded for each page, and what somebody does there. */
export type Page =
  | { is: 'yours'; brains: OwnBrain[] }
  | { is: 'agents'; connecting: Connecting; brains: OwnBrain[] }
  | { is: 'ask'; words: string; history: boolean; found: brain.SearchResult | null }
  | { is: 'whole'; entities: brain.Entity[]; graph: Whole; crowded: boolean }
  | { is: 'near'; entities: brain.Entity[]; of: string; opened: Opened<'entity'> }
  | { is: 'way'; entities: brain.Entity[]; of: string; to: string; way: Way }
  /** On the map, several share the name that was asked for. */
  | { is: 'which'; entities: brain.Entity[]; of: string; to: string; those: brain.Entity[] }
  | { is: 'things'; type: string; entities: brain.Entity[] }
  | { is: 'thing'; opened: Opened<'entity'>; merged: Omit<Thing, 'type'>[] }
  | { is: 'several'; those: brain.Entity[] }
  | { is: 'sources'; looking: Looking; found: brain.Look; chosen: ReadonlyMap<string, string> }
  | { is: 'filters'; mine: Policy; brain: Policy }
  | { is: 'source'; id: string; opened: Opened<'source'> }
  | { is: 'feeding'; rules: brain.Rule[]; gaps: brain.Gap[]; pending: number; outside: boolean; over: boolean; sent: readonly Sent[] }
  | { is: 'review'; items: brain.ReviewItem[] }
  | { is: 'skill'; skill: brain.Skill }
  | { is: 'settings'; terms: brain.Term[] };

/** `me`: the brain that is open, and who is asking. */
export interface Open { us: Us; me: brain.Overview | null; address: Address; page: Page }
export type Screen = { is: 'empty' } | { is: 'door'; hash: string } | { is: 'problem'; message: string } | { is: 'open' } & Open;

export interface Call { method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; path: string; body?: unknown }
/**
 * What a button starts. `key` is its name: while it is on its way, a second press does nothing. The path names the
 * brain, so that what is slow never lands in a brain that was opened meanwhile.
 */
export interface Job {
  key: string;
  calls: readonly Call[];
  /** Said before it starts, for what takes long. */
  first?: string;
  said?: string;
  next: Then;
}
export type Then =
  /** The page is loaded again. */
  | { is: 'again' }
  | { is: 'stay' }
  | { is: 'go'; to: string }
  /** To the brain that was made. */
  | { is: 'made' }
  /** Only the lists of the page are loaded again: beside them somebody may be writing. `form` is emptied. */
  | { is: 'fill'; base: string; form?: string }
  | { is: 'empty'; form: string }
  /** What the reading did, and then what is left to read. */
  | { is: 'tended'; base: string } | { is: 'pending' }
  | { is: 'relabelled' };
export type Tended = { labelled: { sources: number } | null; organised: { sources: number; claims: number } | null };

/** What goes with the sources that somebody wants to remove, shown before anything goes. `after`: where to go then. */
export interface Removing { id: number; base: string; key: string; chosen: readonly Named[]; brought: readonly Named[]; around: readonly Named[]; after: Then }
/** Files that are sent one after the other. */
export interface Batch { id: number; run: number; base: string; outside: boolean; left: readonly { id: number; file: File }[] }

export interface Toast { id: number; text: string; bad: boolean; on: boolean }
export interface Model {
  /** Counts what was asked for, so that a slower page does not take the place of the one that was opened after it. */
  asked: number;
  /** The one that is shown. */
  run: number;
  screen: Screen;
  /** What is unfolded: the sources of a claim, or the form that corrects it. */
  unfolded: ReadonlySet<string>;
  busy: ReadonlySet<string>;
  removing: Removing | null;
  batches: readonly Batch[];
  toast: Toast;
  /** The last number that was given out. */
  last: number;
}
export const initial: Model = {
  asked: 0, run: 0, screen: { is: 'empty' }, unfolded: new Set(), busy: new Set(), removing: null, batches: [], toast: { id: 0, text: '', bad: false, on: false }, last: 0,
};

export type Message =
  | { is: 'moved'; hash: string }
  | { is: 'loaded'; run: number; open: Open }
  | { is: 'failed'; run: number; hash: string; signedOut: boolean; message: string }
  | { is: 'goes'; to: string }
  | { is: 'unfolded'; key: string }
  | { is: 'pressed'; job: Job }
  /** The same, but only if they still want it after reading this. */
  | { is: 'asks'; words: string; job: Job }
  | { is: 'answered'; job: Job; answer: unknown }
  | { is: 'refused'; key: string; message: string }
  | { is: 'filled'; key: string; rules: brain.Rule[]; gaps: brain.Gap[]; form: string | undefined }
  | { is: 'wrong'; message: string }
  | { is: 'quiet'; toast: number }
  /** Boxes on the page of sources: these are chosen, or no longer. */
  | { is: 'chose'; those: readonly Named[]; on: boolean }
  /** Somebody wants to remove these. Then it is looked up what goes with them, and then they decide. */
  | { is: 'removes'; base: string; chosen: readonly Named[]; after: Then }
  | { is: 'linked'; removing: Omit<Removing, 'id'> }
  | { is: 'decided'; yes: boolean; linked: boolean }
  | { is: 'removed'; removing: Removing; sources: number; claims: number }
  | { is: 'rule'; whose: Whose; change: RuleChange }
  | { is: 'savesPolicy'; base: string; whose: Whose; screen: string; extract: string }
  | { is: 'outside'; on: boolean }
  | { is: 'over'; on: boolean }
  | { is: 'dropped'; base: string; files: readonly File[] }
  | { is: 'arrived'; batch: number; id: number; became: Sent['became'] };

export type Command =
  | { do: 'load'; run: number; address: Address; hash: string }
  | { do: 'show' }
  | { do: 'go'; to: string }
  | { do: 'call'; job: Job }
  | { do: 'confirm'; words: string; job: Job }
  | { do: 'fill'; key: string; base: string; form: string | undefined }
  | { do: 'empty'; form: string }
  | { do: 'link'; removing: Omit<Removing, 'id' | 'brought' | 'around'> }
  | { do: 'remove'; removing: Removing; linked: boolean }
  | { do: 'send'; batch: Batch; id: number; file: File }
  | { do: 'quiet'; toast: number; after: number };
