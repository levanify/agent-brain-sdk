/** The HTTP face: who is calling, what they sent, and which engine call answers it. No rules live here. */
import { readdir, readFile } from 'node:fs/promises';
import { dirname, extname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AccessError, answerSharing, type People } from '@agent-access/client';
import { createMcpHandler, type AuthInfo } from '@modelcontextprotocol/server';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { createBrain, listBrains, openBrain, type Who } from '../core/access.js';
import { Brain, type Models } from '../core/brain.js';
import type { Db } from '../core/db.js';
import { BrainError, BrainInput, Decision, FeedInput, RuleInput, SearchInput, TermInput } from '../types.js';
import type { Payer } from '../core/usage.js';
import { VERSION } from '../version.js';
import { mcpServer } from './mcp.js';

export interface HttpOptions {
  db: Db; models: Models;
  /** Public address without a trailing slash, for example https://brain.example.com. */
  origin: string;
  /** Who comes in, and what they belong to: `readPeople` of `@agent-access/client`, with `projectOf` the origin. */
  people: People;
  /** What a person pays for the organising they ask for. Null for nothing. */
  creditsPerMillionTokens?: number | null;
  webDir: string;
  log?: (message: string) => void;
}

const STATUS = { invalid: 400, unauthorized: 401, forbidden: 403, not_found: 404, conflict: 409 } as const;
const MB = 1024 * 1024;
type Env = { Variables: { who: Who; brain: Brain } };

/** What `@agent-access/client` has to know about a brain server. */
export const projectOf = (origin: string) => ({ project: 'brain', origin: new URL(origin).origin, resource: new URL('/mcp', origin).href, scopes: ['read', 'write'] }) as const;

export async function createApp(o: HttpOptions): Promise<Hono<Env>> {
  const { people } = o;
  const { origin } = projectOf(o.origin);
  const secure = origin.startsWith('https://');
  const app = new Hono<Env>();

  app.onError((e, c) => {
    if (e instanceof BrainError) return c.json({ error: { code: e.code, message: e.message } }, STATUS[e.code]);
    if (e instanceof AccessError) return c.json({ error: { code: e.code, message: e.message } }, e.status);
    if (e instanceof z.ZodError) return c.json({ error: { code: 'invalid', message: e.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ') } }, 400);
    if (e instanceof HTTPException) return c.json({ error: { code: 'invalid', message: e.message || 'Bad request' } }, e.status);
    o.log?.(`${c.req.method} ${c.req.path} failed: ${e.stack ?? e.message}`);
    return c.json({ error: { code: 'internal', message: 'Something went wrong on the server.' } }, 500);
  });
  app.use(bodyLimit({ maxSize: 25 * MB }), async (c, next) => {
    await next();
    c.res.headers.set('x-content-type-options', 'nosniff');
    // Not `no-referrer`: with that a browser does not say which page a form was sent from, and signing in needs to know.
    c.res.headers.set('referrer-policy', 'same-origin');
    if (secure) c.res.headers.set('strict-transport-security', 'max-age=31536000');
  });
  app.get('/healthz', async (c) => { await o.db.admin.query('select 1'); return c.json({ ok: true, version: VERSION }); });

  // Pages for signing in and out, and what tells agents how to.
  app.use(async (c, next) => await people.handle(c.req.raw) ?? next());

  // -- who asks: a person in the dashboard, or an agent with its token

  async function whoAsks(request: Request): Promise<Who | Response> {
    const person = await people.who(request);
    const given = (name: string) => request.headers.get(name);
    const signed = given('authorization') !== null;
    if (person) {
      // A page on another site can make a browser send its cookie. It cannot make it send our address, or a token.
      const ours = given('origin') === origin || given('sec-fetch-site') === 'same-origin';
      if (!signed && !ours && !['GET', 'HEAD'].includes(request.method)) throw new BrainError('forbidden', 'This request came from another site.');
      return person;
    }
    if (signed) return agentAsks(request);
    throw new BrainError('unauthorized', 'Sign in first.');
  }
  async function agentAsks(request: Request): Promise<Who | Response> {
    const agent = await people.agent(request);
    if (agent instanceof Response || agent.scopes.includes('read')) return agent;
    throw new BrainError('forbidden', 'This agent may not read brains. Its person can connect it again and let it.');
  }

  app.use('/v1/*', async (c, next) => {
    const who = await whoAsks(c.req.raw);
    if (who instanceof Response) return who;
    c.set('who', who);
    c.header('cache-control', 'no-store');
    return next();
  });
  const body = async <T extends z.ZodType>(c: Context, schema: T): Promise<z.output<T>> => schema.parse(await c.req.json().catch(() => { throw new BrainError('invalid', 'The body must be JSON.'); }));
  const ok = { ok: true } as const;

  // -- brains

  app.get('/v1/me', (c) => c.json({ person: { id: c.var.who.person.id, name: c.var.who.person.name }, organizations: c.var.who.organizations.map(({ id, name }) => ({ id, name })), alone: people.kind === 'me' }));
  app.get('/v1/connecting', async (c) => {
    if ('agent' in c.var.who) throw new BrainError('forbidden', 'Only a person can connect agents.');
    return c.json(await people.connecting(c.var.who));
  });
  app.get('/v1/brains', async (c) => c.json({ brains: (await listBrains(o.db, c.var.who)).map(({ brain, member }) => ({ ...brain, role: member.role })) }));
  app.post('/v1/brains', async (c) => c.json({ brain: (await createBrain(o.db, c.var.who, await body(c, BrainInput))).brain }));

  // -- one brain. Asked for anew each time, so whoever it is no longer shared with is out at once.

  const one = new Hono<Env>();
  app.use('/v1/brains/:brain/*', async (c, next) => {
    c.set('brain', new Brain(o.db, o.models, await openBrain(o.db, c.var.who, c.req.param('brain'))));
    return next();
  });
  one.patch('/', async (c) => { await c.var.brain.update(await body(c, z.object({ name: z.string().optional(), purpose: z.string().optional(), domains: z.array(z.string()).optional() }))); return c.json(ok); });
  one.delete('/', async (c) => { await c.var.brain.delete(); return c.json(ok); });
  one.on(['GET', 'POST', 'DELETE'], '/sharing', (c) => {
    const { brain, who } = c.var;
    return answerSharing(people, c.req.raw, who, { ...brain.sharing(), url: `${origin}/#/${brain.caller.brain.id}` });
  });

  one.get('/overview', async (c) => c.json(await c.var.brain.overview()));
  one.post('/search', async (c) => c.json(await c.var.brain.search(await body(c, SearchInput))));
  one.get('/open/:id', async (c) => c.json(await c.var.brain.open(c.req.param('id'))));
  one.get('/related', async (c) => { const q = z.object({ from: z.string().min(1), to: z.string().optional(), hops: z.coerce.number().int().min(1).max(3).optional() }).parse(c.req.query()); return c.json(await c.var.brain.related(q.from, q)); });
  one.get('/entities', async (c) => c.json({ entities: await c.var.brain.entities(z.object({ type: z.string().optional(), limit: z.coerce.number().int().min(1).max(1000).optional() }).parse(c.req.query())) }));
  one.get('/graph', async (c) => c.json(await c.var.brain.graph()));
  one.get('/sources', async (c) => c.json({ sources: await c.var.brain.sources(500) }));
  one.get('/skills', async (c) => c.json({ skills: await c.var.brain.skills() }));
  one.get('/gaps', async (c) => c.json({ gaps: await c.var.brain.gaps() }));
  one.delete('/gaps/:id', async (c) => { await c.var.brain.closeGap(c.req.param('id')); return c.json(ok); });
  one.get('/terms', async (c) => c.json({ terms: await c.var.brain.terms() }));
  one.post('/terms', async (c) => { await c.var.brain.addTerm(await body(c, TermInput)); return c.json(ok); });

  one.post('/feed', async (c) => c.json(await c.var.brain.feed(await body(c, FeedInput))));
  /** A file as it is: the server reads it. `?name=` carries its name, `?external=true` lowers its trust. */
  one.post('/files', async (c) => {
    const q = z.object({ name: z.string().min(1).max(300), key: z.string().max(500).optional(), external: z.enum(['true', 'false']).optional() }).parse(c.req.query());
    return c.json(await c.var.brain.feedFile(q.name, new Uint8Array(await c.req.arrayBuffer()), { key: q.key, external: q.external === 'true' }));
  });
  one.delete('/sources/:id', async (c) => c.json(await c.var.brain.erase(c.req.param('id'))));
  one.post('/claims/:id/correct', async (c) => {
    const b = await body(c, z.object({ text: z.string().optional(), wrong: z.boolean().optional(), why: z.string().max(500).optional() }));
    if (!b.text?.trim() && !b.wrong) throw new BrainError('invalid', 'Give the true statement, or wrong: true.');
    return c.json(await c.var.brain.correct(c.req.param('id'), b.text?.trim() ? { text: b.text } : { wrong: true }, b.why));
  });
  one.get('/rules', async (c) => c.json({ rules: await c.var.brain.rules() }));
  one.post('/rules', async (c) => c.json({ id: await c.var.brain.addRule(await body(c, RuleInput)) }));
  one.delete('/rules/:id', async (c) => { await c.var.brain.removeRule(c.req.param('id')); return c.json(ok); });

  one.get('/review', async (c) => c.json({ items: await c.var.brain.review() }));
  one.post('/review', async (c) => { await c.var.brain.decide(await body(c, Decision)); return c.json(ok); });
  one.get('/entities/:id/merged', async (c) => c.json({ merged: await c.var.brain.merged(c.req.param('id')) }));
  one.post('/entities/:id/separate', async (c) => { await c.var.brain.separate(c.req.param('id')); return c.json(ok); });
  one.post('/tend', async (c) => c.json(await c.var.brain.tend({ payer: payerOf(c.var) }).catch((e: Error) => { throw e instanceof BrainError || e instanceof AccessError ? e : new BrainError('conflict', `Not finished: ${e.message}`); })));
  one.get('/export', async (c) => c.json({ files: await c.var.brain.export() }));

  app.route('/v1/brains/:brain', one);
  app.all('/v1/*', () => { throw new BrainError('not_found', 'No such address.'); });

  /** What a person asks for, they pay for. What a brain does by itself in the background, nobody does. */
  function payerOf({ who, brain }: Env['Variables']): Payer | null {
    const { organization } = brain.caller.brain;
    return people.credits && o.creditsPerMillionTokens && organization !== null ? { credits: people.credits, price: o.creditsPerMillionTokens, organization, person: who.person.id } : null;
  }

  // -- MCP, for agents. `/mcp` has every brain of the agent's person, `/mcp/<id>` only that one.

  // Nothing is ever announced, so there is no line to keep open past the moment someone loses a brain.
  const mcp = createMcpHandler(({ authInfo }) => mcpServer(authInfo!.extra!.brains as Brain[], origin), { maxSubscriptions: 0, onerror: (e) => o.log?.(`mcp: ${e.message}`) });
  app.all('/mcp/:brain?', async (c) => {
    // A browser page on another site must not drive a local server through someone's key.
    const from = c.req.header('origin');
    if (from && from !== origin) throw new BrainError('forbidden', 'This request came from another site.');
    const who = await agentAsks(c.req.raw);
    if (who instanceof Response) return who;
    const only = c.req.param('brain');
    const callers = only ? [await openBrain(o.db, who, only)] : await listBrains(o.db, who);
    const authInfo: AuthInfo = { token: '', clientId: who.person.id, scopes: [], extra: { brains: callers.map((caller) => new Brain(o.db, o.models, caller)) } };
    return mcp.fetch(c.req.raw, { authInfo });
  });

  // -- the dashboard: a fixed set of files, read once, so no request path ever reaches the disk

  const files = await loadWeb(o.webDir);
  const client = dirname(fileURLToPath(import.meta.resolve('@agent-access/client/share-element')));
  for (const name of ['share-element.js', 'share-words.js']) files.set(`/access-client/${name}`, { body: new Uint8Array(await readFile(join(client, name))), type: TYPES['.js']! });
  app.get('/*', (c) => {
    const f = files.get(c.req.path === '/' ? '/index.html' : c.req.path);
    if (!f) return c.text('Not found', 404);
    return c.body(f.body, 200, { 'content-type': f.type, 'cache-control': 'no-cache', 'content-security-policy': "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'" });
  });
  return app;
}

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
async function loadWeb(dir: string): Promise<Map<string, { body: Uint8Array<ArrayBuffer>; type: string }>> {
  const out = new Map<string, { body: Uint8Array<ArrayBuffer>; type: string }>();
  for (const e of await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => [])) {
    const type = TYPES[extname(e.name)];
    if (!e.isFile() || !type) continue;
    const path = join(e.parentPath, e.name);
    out.set(`/${relative(dir, path).split(sep).join('/')}`, { body: new Uint8Array(await readFile(path)), type });
  }
  return out;
}
