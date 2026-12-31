/** The HTTP face: who is calling, what they sent, and which action answers it. No rules live here. */
import { actionRoutes, httpApp, mcpRoute, product, route, within, type Action, type Ask, type No, type Refusal, type Route } from '@agent-kit/product/effect';
import { Context, Effect, Result, Schema } from 'effect';
import { everywhere, inside, itself, tendNow } from '../actions/brains.js';
import { Asker, enterAgent, enterBrain, enterBrains, enteredWith, Here, isUp, Site } from '../actions/entering.js';
import { original, originalByLink, shareBrain, take, takeByLink } from '../actions/files.js';
import { Forbidden, Invalid, NotFound, sayIssues, SignedOut } from '../errors.js';
import { VERSION } from '../version.js';
import { serverOf } from './mcp.js';
import { nothing, pageRoute } from './web.js';

const MB = 1024 * 1024;
/** What `@agent-access/client` has to know about a brain server. */
export const projectOf = (origin: string) => ({ project: 'brain', origin: new URL(origin).origin, resource: new URL('/mcp', origin).href, scopes: ['read', 'write'] }) as const;

const plain = (path: readonly PropertyKey[]) => path.map((key) => (typeof key === 'symbol' ? String(key) : key));
const notJson = new Invalid({ message: 'The body must be JSON.' });
const refusalsWith = (maxBytes: number) => ({
  notJson, broken: { _tag: 'Broken', status: 500, code: 'internal', message: 'Something went wrong on the server.' },
  invalid: (problems: Parameters<ReturnType<typeof product>['refusals']['invalid']>[0]) => new Invalid({ message: sayIssues(problems.map(({ path, message }) => ({ path: plain(path), message })), 'body') }),
  tooLarge: { _tag: 'TooLarge', status: 413, code: 'invalid', message: `This server takes files up to ${Math.floor(maxBytes / MB)} MB. Whoever runs it can raise that with AGENT_BRAIN_MAX_FILE_MB.` },
  json: ({ code, message }: Refusal) => ({ error: { code, message } }),
});
const elsewhere = new Forbidden({ message: 'This request came from another site.' });
export const every = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'] as const;
const nothingHere = () => Effect.fail(new NotFound({ message: 'No such address.' }));

/** A person in the dashboard, or an agent with its token. */
const whoAsks = Effect.fn('http.whoAsks')(function* ({ request, header }: Ask) {
  const { people, origin } = yield* Site;
  const person = yield* people.who(request);
  const signed = header('authorization') !== undefined;
  if (person) {
    // A page on another site can make a browser send its cookie. It cannot make it send our address, or a token.
    const ours = header('origin') === origin || header('sec-fetch-site') === 'same-origin';
    if (!signed && !ours && !['GET', 'HEAD'].includes(request.method)) return yield* elsewhere;
    return person;
  }
  if (signed) return yield* enterAgent(request);
  return yield* new SignedOut({ message: 'Sign in first.' });
});

const asJson = Schema.decodeUnknownResult(Schema.fromJsonString(Schema.Unknown));
const isObject = (value: unknown): value is Readonly<Record<string, unknown>> => typeof value === 'object' && value !== null && !Array.isArray(value);
/** Those that need nothing but their address take whatever comes with it. */
const needsMore = ({ path, inputSchema: { properties } }: Pick<Action<unknown>, 'path' | 'inputSchema'>): boolean => isObject(properties) && Object.keys(properties).some((field) => !path?.split('/').includes(`:${field}`));
const given = (ask: Ask, action: Action<unknown>): Effect.Effect<object, No> => (!needsMore(action) ? Effect.succeed({}) : action.method === 'GET' || action.method === 'DELETE' ? Effect.succeed(ask.query) : Effect.gen(function* () {
  const body = yield* Effect.fromResult(Result.mapError(asJson(yield* ask.text), () => notJson));
  if (isObject(body)) return body;
  return yield* new Invalid({ message: `body: Invalid input: expected object, received ${body === null ? 'null' : Array.isArray(body) ? 'array' : typeof body}` });
}));

const sent = ({ query, header, bytes }: Ask) => ({ query, bytes, metadata: header('x-brain-metadata') });
/** Always saved, never shown: a page someone was mailed must not run as one of ours. */
const saved = (f: { name: string; type: string; bytes: Uint8Array }): Response => new Response(new Uint8Array(f.bytes), { headers: {
  'content-type': f.type || 'application/octet-stream', 'content-security-policy': "sandbox; default-src 'none'", 'cache-control': 'private, no-store',
  'content-disposition': `attachment; filename="${f.name.replace(/[^\x20-\x7e]|["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(f.name).replace(/['()*]/g, (x) => `%${x.charCodeAt(0).toString(16)}`)}`,
} });

const NO_STORE = { 'cache-control': 'no-store' };
/** What is said to someone who is signed in is for them alone. */
const kept = <R>(one: Route<R>): Route<R> => ({ ...one, handler: (ask) => one.handler(ask).pipe(
  Effect.map((response) => { if (!response.headers.has('cache-control')) response.headers.set('cache-control', 'no-store'); return response; }),
  Effect.mapError((no): No => ('response' in no ? no : { _tag: no._tag, status: no.status, code: no.code, message: no.message, headers: { ...no.headers, ...NO_STORE } }))) });

const about = (name: string, maxBytes: number) => ({ name, version: VERSION, refusals: refusalsWith(maxBytes) });
/** The brain itself says who may do what, and tells Agent Access what an agent did. */
const all = ['read', 'write'];
/** Asked for anew each time, so whoever it is no longer shared with is out at once. */
const opened = Effect.fn('http.opened')(function* ({ request, params }: Ask) {
  const who = yield* Asker;
  return Context.make(Asker, who).pipe(Context.add(Here, yield* enterBrain(request, who, params.brain ?? '')));
});
const entered = (ask: Ask) => Effect.map(opened(ask), (services) => ({ scopes: all, services }));

/** Everything below `/v1`, for whoever is signed in. */
const v1 = (maxBytes: number) => within('/v1', (ask) => Effect.map(whoAsks(ask), (who) => Asker.context(who)), [
  route('GET', '/connecting', Effect.fnUntraced(function* () {
    const who = yield* Asker;
    if ('agent' in who) return yield* new Forbidden({ message: 'Only a person can connect agents.' });
    return Response.json(yield* (yield* Site).people.connecting(who));
  })),
  ...actionRoutes(product({ ...about('everywhere', maxBytes), actions: everywhere }), { path: '', given, by: () => Effect.map(Asker, (who) => ({ scopes: all, services: Asker.context(who) })) }),
  ...actionRoutes(product({ ...about('itself', maxBytes), actions: itself }), { path: '/brains', given, by: entered }),
  ...actionRoutes(product({ ...about('inside', maxBytes), actions: inside }), { path: '/brains/:brain', given, by: entered }),
  ...within('/brains/:brain', opened, [
    route(['GET', 'POST', 'DELETE'], '/sharing', ({ request }) => shareBrain(request)),
    route('POST', '/files', Effect.fnUntraced(function* (ask) { return Response.json(yield* take(yield* Here, sent(ask))); })),
    route('GET', '/sources/:id/file', ({ params: { id = '' } }) => Effect.map(original(id), saved)),
    route('POST', '/tend', () => Effect.map(tendNow(), (did) => Response.json(did))),
    route(every, '/*', nothingHere),
  ]),
  route(every, '/*', nothingHere),
].map(kept));

export interface HttpOptions {
  /** Public address without a trailing slash, for example https://brain.example.com. */
  readonly origin: string;
  /** The dashboard. */
  readonly page: Parameters<typeof pageRoute>[0];
  /** The largest file or text that is taken. A file is held in memory while it is read. Default 200 MB. */
  readonly maxFileBytes?: number | undefined;
}

export function appAt({ origin: address, page, maxFileBytes: maxBytes = 200 * MB }: HttpOptions) {
  const { origin } = projectOf(address);
  return httpApp({
    // Pages for signing in and out, and what tells agents how to.
    before: Effect.fnUntraced(function* ({ request, url }: Ask) { return url.pathname === '/healthz' ? null : yield* (yield* Site).people.handle(request); }),
    routes: [
      route('GET', '/healthz', Effect.fnUntraced(function* () { yield* isUp(); return Response.json({ ok: true, version: VERSION }); })),
      // Links that need no key: whoever holds one may fetch one original, or send files, for a few minutes.
      route('GET', '/files/:token', ({ request, params: { token = '' } }) => Effect.map(originalByLink(request, token), saved)),
      route(['POST', 'PUT'], '/files/:token', (ask) => Effect.map(takeByLink(ask.request, ask.params.token ?? '', sent(ask)), (did) => Response.json(did))),
      ...v1(maxBytes),
      // MCP, for agents. `/mcp` has every brain of the agent's person, `/mcp/<id>` only that one.
      route(every, '/mcp/:brain?', Effect.fnUntraced(function* (ask) {
        // A browser page on another site must not drive a local server through someone's key.
        const from = ask.header('origin');
        if (from && from !== origin) return yield* elsewhere;
        const who = yield* enterAgent(ask.request);
        const brains = yield* enterBrains(ask.request, who, ask.params.brain);
        const { people } = yield* Site;
        const mcp = mcpRoute(serverOf(brains), { by: () => Effect.succeed(enteredWith(brains, origin, (done) => people.record(who, done))) });
        return yield* mcp.handler(ask);
      })),
      pageRoute(page),
    ],
    missing: () => Effect.succeed(nothing('404 Not Found')),
    headers: {
      'x-content-type-options': 'nosniff',
      // Not `no-referrer`: with that a browser does not say which page a form was sent from, and signing in needs to know.
      'referrer-policy': 'same-origin',
      ...(origin.startsWith('https://') && { 'strict-transport-security': 'max-age=31536000' }),
    },
    maxBytes, refusals: { ...product({ name: 'app', version: VERSION, actions: [] }).refusals, ...refusalsWith(maxBytes) },
  });
}
