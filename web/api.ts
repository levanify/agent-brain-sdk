/** Asks the server: single calls, and all that a page needs. */
import type * as brain from '../src/types.js';
import { asked } from './address.js';
import type { Address, Call, Connecting, Looking, Named, Open, OwnBrain, Page, Removing, Us, Way, Whole } from './model.js';
import { SHOW } from './model.js';
import { policyOf } from './policy.js';

/** What did not work. `status` is 0 if no answer came. */
const problem = (status: number, message: string) => Object.assign(new Error(message), { status });
export const statusOf = (e: unknown): unknown => (e instanceof Error && 'status' in e ? e.status : undefined);
const sayingOf = (out: unknown): string | undefined => (out as { error?: { message?: string } } | null)?.error?.message;
/** `path` is below `/v1`. The answer has the shape that the server's own types say. */
export async function call<Answer>({ method, path, body }: Call): Promise<Answer> {
  const isFile = body instanceof File;
  const res = await fetch(`/v1${path}`, { method, headers: body !== undefined && !isFile ? { 'content-type': 'application/json' } : {}, ...(body === undefined ? {} : { body: isFile ? body : JSON.stringify(body) }) })
    .catch(() => { throw problem(0, 'The server cannot be reached. Check that it is running.'); });
  const out: unknown = await res.json().catch(() => ({}));
  if (!res.ok) throw problem(res.status, sayingOf(out) ?? `The server answered ${res.status}.`);
  return out as Answer;
}
const get = <Answer>(path: string) => call<Answer>({ method: 'GET', path });
export const baseOf = (id: string): string => `/brains/${id}`;

export const PAGE = 50;
export const lists = async (base: string) => {
  const [{ rules }, { gaps }] = await Promise.all([get<{ rules: brain.Rule[] }>(`${base}/rules`), get<{ gaps: brain.Gap[] }>(`${base}/gaps`)]);
  return { rules, gaps };
};
const openAs = async <Kind extends brain.Opened['kind']>(base: string, id: string, ...kinds: Kind[]) => {
  const opened = await get<brain.Opened>(`${base}/open/${encodeURIComponent(id)}`);
  if (!isKind(opened, kinds)) throw problem(404, `This is a ${opened.kind}. Look for it by its name.`);
  return opened;
};
const isKind = <Kind extends brain.Opened['kind']>(opened: brain.Opened, kinds: readonly Kind[]): opened is Extract<brain.Opened, { kind: Kind }> => kinds.some((k) => k === opened.kind);

type Loader = (base: string, address: Address, me: brain.Overview) => Promise<Page>;
/** One per page of a brain. */
export const PAGES: Readonly<Record<string, Loader>> = {
  '': async (base, { asked: a }) => {
    const [words, history] = [a.get('q') ?? '', a.get('history') === '1'];
    return { is: 'ask', words, history, found: words ? await call<brain.SearchResult>({ method: 'POST', path: `${base}/search`, body: { query: words, history, limit: 15 } }) : null };
  },
  /** The whole map, one thing (`of`), or the way from one to another (`of` and `to`). */
  map: async (base, { asked: a }) => {
    const [of, to] = [a.get('of') ?? '', a.get('to') ?? ''];
    const { entities } = await get<{ entities: brain.Entity[] }>(`${base}/entities?limit=1000`);
    if (of && to) {
      const way = await get<Way>(`${base}/related?from=${encodeURIComponent(of)}&to=${encodeURIComponent(to)}`);
      const those = [way.from, way.to].find((e) => e.length > 1);
      return those ? { is: 'which', entities, of, to, those } : { is: 'way', entities, of, to, way };
    }
    if (of) {
      const opened = await openAs(base, of, 'entity', 'several');
      return opened.kind === 'several' ? { is: 'which', entities, of, to, those: opened.entities } : { is: 'near', entities, of, opened };
    }
    const crowded = a.get('crowded') === '1';
    const graph = await get<Whole>(`${base}/graph?${asked({ sources: a.get('sources') ?? '', crowded: crowded ? 'true' : '' })}`);
    return { is: 'whole', entities, graph, crowded };
  },
  things: async (base, { asked: a }) => {
    const type = a.get('type') ?? '';
    return { is: 'things', type, entities: (await get<{ entities: brain.Entity[] }>(`${base}/entities?limit=1000${type ? `&type=${encodeURIComponent(type)}` : ''}`)).entities };
  },
  thing: async (base, { id = 'undefined' }) => {
    const opened = await openAs(base, id, 'entity', 'several');
    if (opened.kind === 'several') return { is: 'several', those: opened.entities };
    return { is: 'thing', opened, merged: (await get<{ merged: { id: string; name: string }[] }>(`${base}/entities/${id}/merged`)).merged };
  },
  sources: async (base, { asked: a }) => {
    const looking: Looking = { show: SHOW.find(([k]) => k === a.get('show'))?.[0] ?? 'all', mine: a.get('mine') === '1', words: a.get('words') ?? '', from: Number(a.get('from')) || 0 };
    const { show, mine, words, from } = looking;
    return { is: 'sources', looking, found: await get<brain.Look>(`${base}/look?${new URLSearchParams({ show, mine: String(mine), words, offset: String(from), limit: String(PAGE) }).toString()}`), chosen: new Map() };
  },
  filters: async (base) => {
    const { mine, brain: ours } = await get<Record<'mine' | 'brain', brain.Policy>>(`${base}/policies`);
    let last = 0;
    // Below zero, so that no number of a rule that is added later is one of these.
    const id = () => --last;
    return { is: 'filters', mine: policyOf(id, mine), brain: policyOf(id, ours) };
  },
  source: async (base, { id = 'undefined' }) => ({ is: 'source', id, opened: await openAs(base, id, 'source') }),
  feeding: async (base, _address, { pending }) => ({ is: 'feeding', ...await lists(base), pending, outside: false, over: false, sent: [] }),
  review: async (base) => ({ is: 'review', items: (await get<{ items: brain.ReviewItem[] }>(`${base}/review`)).items }),
  skill: async (base, { id = 'undefined' }) => ({ is: 'skill', skill: (await openAs(base, id, 'skill')).skill }),
  settings: async (base) => ({ is: 'settings', terms: (await get<{ terms: brain.Term[] }>(`${base}/terms`)).terms }),
};

export async function load(address: Address): Promise<Open> {
  const us = await get<Us>('/me');
  const { place, page } = address;
  if (place === '') return { us, me: null, address, page: { is: 'yours', brains: (await get<{ brains: OwnBrain[] }>('/brains')).brains } };
  if (place === 'agents') {
    const [connecting, { brains }] = await Promise.all([get<Connecting>('/connecting'), get<{ brains: OwnBrain[] }>('/brains')]);
    return { us, me: null, address, page: { is: 'agents', connecting, brains } };
  }
  const me = await get<brain.Overview>(`/brains/${encodeURIComponent(place)}/overview`);
  const loader = Object.hasOwn(PAGES, page) ? PAGES[page] : undefined;
  return { us, me, address, page: await (loader ?? PAGES['']!)(baseOf(me.brain.id), address, me) };
}

/** Everything that goes along with what they chose. */
export async function linkedTo({ base, chosen }: Pick<Removing, 'base' | 'chosen'>): Promise<Pick<Removing, 'brought' | 'around'>> {
  const ids = new Set(chosen.map((c) => c.id));
  const [brought, around] = [new Map<string, Named>(), new Map<string, Named>()];
  for (const { id } of chosen) {
    const l = await get<{ brought: Named[]; around: Named[] }>(`${base}/sources/${id}/linked`);
    for (const x of l.brought) if (!ids.has(x.id)) brought.set(x.id, x);
    for (const x of l.around) if (!ids.has(x.id)) around.set(x.id, x);
  }
  for (const id of brought.keys()) around.delete(id);
  return { brought: [...brought.values()], around: [...around.values()] };
}
export async function remove({ base, chosen }: Removing, linked: boolean) {
  const gone = { sources: 0, claims: 0 };
  for (const { id } of chosen) {
    // It may be gone already: linked to one that was chosen too.
    const now = await call<{ sources: string[]; claims: string[] }>({ method: 'DELETE', path: `${base}/sources/${id}${linked ? '' : '?linked=false'}` }).catch((e: unknown) => { if (statusOf(e) === 404) return null; throw e; });
    if (now) { gone.sources += now.sources.length; gone.claims += now.claims.length; }
  }
  return gone;
}
