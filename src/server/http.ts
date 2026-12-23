/** The HTTP face: who is calling, what they sent, and which engine call answers it. No rules live here. */
import { readdir, readFile } from 'node:fs/promises';
import { extname, join, relative, sep } from 'node:path';
import { createMcpHandler, type AuthInfo } from '@modelcontextprotocol/server';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { addKey, addMember, authenticate, listMembers, need, removeMember, type Caller } from '../core/accounts.js';
import { Brain, type Models } from '../core/brain.js';
import type { Db } from '../core/db.js';
import { readFileAs } from '../core/read.js';
import { BrainError, Role } from '../types.js';
import { VERSION } from '../version.js';
import { mcpServer } from './mcp.js';

export interface HttpOptions {
  db: Db; models: Models;
  /** Public address without a trailing slash, for example https://brain.example.com. */
  origin: string;
  webDir: string;
  log?: (message: string) => void;
}

const STATUS = { invalid: 400, unauthorized: 401, forbidden: 403, not_found: 404, conflict: 409 } as const;
const COOKIE = 'agent_brain';
const MB = 1024 * 1024;
type Env = { Variables: { brain: Brain } };

export async function createApp(o: HttpOptions): Promise<Hono<Env>> {
  const secure = o.origin.startsWith('https://');
  const app = new Hono<Env>();
  const bearer = (c: Context) => /^Bearer\s+(\S+)$/i.exec(c.req.header('authorization') ?? '')?.[1];

  app.onError((e, c) => {
    if (e instanceof BrainError) return c.json({ error: { code: e.code, message: e.message } }, STATUS[e.code]);
    if (e instanceof z.ZodError) return c.json({ error: { code: 'invalid', message: e.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ') } }, 400);
    if (e instanceof HTTPException) return c.json({ error: { code: 'invalid', message: e.message || 'Bad request' } }, e.status);
    o.log?.(`${c.req.method} ${c.req.path} failed: ${e.stack ?? e.message}`);
    return c.json({ error: { code: 'internal', message: 'Something went wrong on the server.' } }, 500);
  });
  app.use(bodyLimit({ maxSize: 25 * MB }), async (c, next) => {
    await next();
    c.res.headers.set('x-content-type-options', 'nosniff');
    c.res.headers.set('referrer-policy', 'no-referrer');
    if (secure) c.res.headers.set('strict-transport-security', 'max-age=31536000');
  });
  app.get('/healthz', async (c) => { await o.db.admin.query('select 1'); return c.json({ ok: true, version: VERSION }); });

  // -- the dashboard signs in with the same key an agent uses, kept in a cookie scripts cannot read

  const sameOrigin = (c: Context) => {
    if (c.req.header('origin') !== o.origin && c.req.header('sec-fetch-site') !== 'same-origin') throw new BrainError('forbidden', 'This request came from another site.');
  };
  app.post('/v1/login', async (c) => {
    sameOrigin(c);
    const { key } = z.object({ key: z.string().trim().min(1).max(200) }).parse(await c.req.json());
    const caller = await authenticate(o.db, key);
    setCookie(c, COOKIE, key, { httpOnly: true, sameSite: 'Strict', secure, path: '/', maxAge: 60 * 60 * 24 * 30 });
    return c.json({ brain: caller.brain.name, name: caller.member.name });
  });
  app.post('/v1/logout', (c) => { sameOrigin(c); deleteCookie(c, COOKIE, { path: '/', secure }); return c.json({ ok: true }); });

  app.use('/v1/*', async (c, next) => {
    const key = bearer(c) ?? getCookie(c, COOKIE);
    if (!bearer(c) && !['GET', 'HEAD'].includes(c.req.method)) sameOrigin(c);
    c.set('brain', new Brain(o.db, o.models, await authenticate(o.db, key)));
    c.header('cache-control', 'no-store');
    await next();
  });
  const body = async <T extends z.ZodType>(c: Context, schema: T): Promise<z.output<T>> => schema.parse(await c.req.json().catch(() => { throw new BrainError('invalid', 'The body must be JSON.'); }));
  const ok = { ok: true } as const;

  app.get('/v1/overview', async (c) => c.json(await c.var.brain.overview()));
  app.post('/v1/search', async (c) => c.json(await c.var.brain.search(await body(c, z.any()))));
  app.get('/v1/open/:id', async (c) => c.json(await c.var.brain.open(c.req.param('id'))));
  app.get('/v1/related', async (c) => { const q = z.object({ from: z.string().min(1), to: z.string().optional(), hops: z.coerce.number().int().min(1).max(3).optional() }).parse(c.req.query()); return c.json(await c.var.brain.related(q.from, q)); });
  app.get('/v1/entities', async (c) => c.json({ entities: await c.var.brain.entities(z.object({ type: z.string().optional(), limit: z.coerce.number().int().min(1).max(1000).optional() }).parse(c.req.query())) }));
  app.get('/v1/graph', async (c) => c.json(await c.var.brain.graph()));
  app.get('/v1/sources', async (c) => c.json({ sources: await c.var.brain.sources(500) }));
  app.get('/v1/skills', async (c) => c.json({ skills: await c.var.brain.skills() }));
  app.get('/v1/gaps', async (c) => c.json({ gaps: await c.var.brain.gaps() }));
  app.delete('/v1/gaps/:id', async (c) => { await c.var.brain.closeGap(c.req.param('id')); return c.json(ok); });
  app.get('/v1/terms', async (c) => c.json({ terms: await c.var.brain.terms() }));
  app.post('/v1/terms', async (c) => { await c.var.brain.addTerm(await body(c, z.any())); return c.json(ok); });

  app.post('/v1/feed', async (c) => c.json(await c.var.brain.feed(await body(c, z.any()))));
  /** A file as it is: the server reads it. `?name=` carries its name, `?external=true` lowers its trust. */
  app.post('/v1/files', async (c) => {
    const q = z.object({ name: z.string().min(1).max(300), key: z.string().max(500).optional(), external: z.enum(['true', 'false']).optional() }).parse(c.req.query());
    need(c.var.brain.caller, 'editor');
    const input = await readFileAs(q.name, new Uint8Array(await c.req.arrayBuffer()));
    return c.json({ title: input.title, ...(await c.var.brain.feed({ ...input, ...(q.key ? { key: q.key } : {}), ...(q.external === 'true' ? { external: true } : {}) })) });
  });
  app.delete('/v1/sources/:id', async (c) => c.json(await c.var.brain.erase(c.req.param('id'))));
  app.post('/v1/claims/:id/correct', async (c) => {
    const b = await body(c, z.object({ text: z.string().optional(), wrong: z.boolean().optional(), why: z.string().max(500).optional() }));
    if (!b.text?.trim() && !b.wrong) throw new BrainError('invalid', 'Give the true statement, or wrong: true.');
    return c.json(await c.var.brain.correct(c.req.param('id'), b.text?.trim() ? { text: b.text } : { wrong: true }, b.why));
  });
  app.get('/v1/rules', async (c) => c.json({ rules: await c.var.brain.rules() }));
  app.post('/v1/rules', async (c) => c.json({ id: await c.var.brain.addRule(await body(c, z.any())) }));
  app.delete('/v1/rules/:id', async (c) => { await c.var.brain.removeRule(c.req.param('id')); return c.json(ok); });

  app.get('/v1/review', async (c) => c.json({ items: await c.var.brain.review() }));
  app.post('/v1/review', async (c) => { await c.var.brain.decide(await body(c, z.any())); return c.json(ok); });
  app.get('/v1/entities/:id/merged', async (c) => c.json({ merged: await c.var.brain.merged(c.req.param('id')) }));
  app.post('/v1/entities/:id/separate', async (c) => { await c.var.brain.separate(c.req.param('id')); return c.json(ok); });
  app.post('/v1/tend', async (c) => c.json(await c.var.brain.tend().catch((e: Error) => { throw e instanceof BrainError ? e : new BrainError('conflict', `Not finished: ${e.message}`); })));
  app.get('/v1/export', async (c) => c.json({ files: await c.var.brain.export() }));

  // -- who belongs to this brain

  const owner = (c: Context<Env>): Caller => { need(c.var.brain.caller, 'owner'); return c.var.brain.caller; };
  app.patch('/v1/brain', async (c) => { await c.var.brain.update(await body(c, z.object({ name: z.string().optional(), purpose: z.string().optional(), domains: z.array(z.string()).optional() }))); return c.json(ok); });
  app.get('/v1/members', async (c) => c.json({ members: await listMembers(o.db, c.var.brain.caller.brain.id) }));
  app.post('/v1/members', async (c) => { const b = await body(c, z.object({ name: z.string().min(1).max(100), role: Role })); return c.json(await addMember(o.db, owner(c).brain.id, b.name, b.role)); });
  app.delete('/v1/members/:id', async (c) => { await removeMember(o.db, owner(c).brain.id, c.req.param('id')); return c.json(ok); });
  /** Another key for yourself, one per agent or computer. */
  app.post('/v1/keys', async (c) => c.json({ key: await addKey(o.db, c.var.brain.caller.member.id, (await body(c, z.object({ label: z.string().max(100) }))).label) }));
  app.all('/v1/*', () => { throw new BrainError('not_found', 'No such address.'); });

  // -- MCP, for agents

  const mcp = createMcpHandler(({ authInfo }) => mcpServer(new Brain(o.db, o.models, authInfo!.extra!.caller as Caller)), { onerror: (e) => o.log?.(`mcp: ${e.message}`) });
  app.all('/mcp', async (c) => {
    const key = bearer(c);
    const caller = await authenticate(o.db, key).catch((e: unknown) => { if (e instanceof BrainError) return null; throw e; });
    if (!caller) return c.json({ error: { code: 'unauthorized', message: 'Send a key for this brain: Authorization: Bearer ab_...' } }, 401, { 'www-authenticate': 'Bearer' });
    // A browser page on another site must not drive a local server through someone's key.
    const from = c.req.header('origin');
    if (from && from !== o.origin) return c.json({ error: { code: 'forbidden', message: 'This request came from another site.' } }, 403);
    const authInfo: AuthInfo = { token: key!, clientId: caller.member.id, scopes: ['brain'], extra: { caller } };
    return mcp.fetch(c.req.raw, { authInfo });
  });

  // -- the dashboard: a fixed set of files, read once, so no request path ever reaches the disk

  const files = await loadWeb(o.webDir);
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
