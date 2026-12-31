import { createServer, type Server } from 'node:http';
import { buffer } from 'node:stream/consumers';
import type { App } from '../src/index.js';

/** An app on a port of this computer, for agents and commands that need a real address. */
export const listen = ({ fetch }: Pick<App, 'fetch'>, port: number): Server => createServer((req, res) => {
  void buffer(req).then(async (body) => {
    const headers = Object.entries(req.headers).flatMap(([name, value]): [string, string][] => (value === undefined ? [] : [[name, String(value)]]));
    const r = await fetch(new Request(`http://127.0.0.1:${port}${req.url ?? '/'}`, { method: req.method ?? 'GET', headers, ...(body.length > 0 && { body: new Uint8Array(body) }) }));
    res.writeHead(r.status, Object.fromEntries(r.headers)).end(Buffer.from(await r.arrayBuffer()));
  });
}).listen(port, '127.0.0.1');
