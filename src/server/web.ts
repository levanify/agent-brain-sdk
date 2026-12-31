/** The dashboard: a fixed set of files, read once, so no request path ever reaches the disk. */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, extname, join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { route, type Route } from '@agent-kit/product/effect';
import { textFile } from '@agent-kit/product/effect/node';
import { Effect } from 'effect';

const SCRIPT = 'text/javascript; charset=utf-8';
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': SCRIPT, '.ts': SCRIPT, '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
const POLICY = "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

/** A folder that cannot be read, or is not there, has no page in it, and the rest works. */
const entries = (dir: string) => { try { return readdirSync(dir, { recursive: true, withFileTypes: true }); } catch { return []; } };
function found(dir: string): [path: string, file: string, type: string][] {
  return entries(dir).flatMap((e): [string, string, string][] => {
    const [type, file] = [TYPES[extname(e.name)], join(e.parentPath, e.name)];
    return e.isFile() && type ? [[`/${relative(dir, file).split(sep).join('/').replace(/\.ts$/, '.js')}`, file, type]] : [];
  });
}
export function pageIn(dir: string) {
  const own = found(dir);
  const client = dirname(fileURLToPath(import.meta.resolve('@agent-access/client/share-element')));
  const shared = ['share-element.js', 'share-words.js'].map((name): [string, string, string] => [`/access-client/${name}`, join(client, name), SCRIPT]);
  return new Map([...own, ...shared].map(([path, file, type]) => [path, { body: file.endsWith('.ts') ? new TextEncoder().encode(textFile(pathToFileURL(file))) : new Uint8Array(readFileSync(file)), type }]));
}

export const nothing = (said: string): Response => new Response(said, { status: 404, headers: { 'content-type': 'text/plain; charset=UTF-8' } });
export const pageRoute = (files: ReadonlyMap<string, { body: Uint8Array<ArrayBuffer>; type: string }>): Route => route('GET', '/*', ({ url }) => {
  const file = files.get(url.pathname === '/' ? '/index.html' : url.pathname);
  return Effect.succeed(file ? new Response(file.body, { headers: { 'content-type': file.type, 'cache-control': 'no-cache', 'content-security-policy': POLICY } }) : nothing('Not found'));
});
