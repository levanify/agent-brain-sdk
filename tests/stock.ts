/** A brain that has one of everything, brought by an editor, and what it looked like before and after. */
import type { SearchResult } from '../src/types.js';
import { answer } from './helpers.js';
import type { Office } from './office.js';

export type Stock = Awaited<ReturnType<typeof stock>>;
const CRANES = 'Kestrel supplies the cranes. Osprey tests them. Skylark repairs the engines.';
export const eml = (n: number, more = '', from = 'pat@kestrel.example') => new TextEncoder().encode(`From: Pat <${from}>\r\nTo: mei@acme.example\r\nSubject: Quote ${n}\r\nMessage-ID: <q${n}@kestrel>\r\n${more}\r\nQuote ${n} is S$9,000.\r\n`);

/** Mei owns it, Arjun brought what is in it, Olga may edit too, Sofia may look. */
export async function stock({ db, files, model, acme, mei, arjun, olga, sofia, as, send, made }: Office) {
  const id = await made(mei, { name: 'Stock', purpose: 'Suppliers', domains: ['acme.example'], facts: true });
  await db.admin.query(`insert into shares (brain_id, principal, role) values ($1, $2, 'editor'), ($1, $3, 'editor'), ($1, $4, 'viewer')`, [id, arjun.in(acme), olga.in(acme), sofia.in(acme)]);
  const at = (path: string) => `/v1/brains/${id}${path}`;
  const ask = async <T>(who: { cookie: string }, method: string, path: string, body?: unknown): Promise<T> => {
    const r = await send(method, at(path), as(who), body);
    if (r.status !== 200) throw new Error(`${method} ${path}: ${r.status} ${await r.text()}`);
    return await r.json() as T;
  };
  const note = await ask<{ id: string }>(arjun, 'POST', '/feed', { key: 'cranes', kind: 'note', title: 'Cranes', text: CRANES, at: '2026-03-01' });
  const file = await ask<{ id: string }>(arjun, 'POST', '/files?name=1.eml', eml(1));
  const reply = await ask<{ id: string }>(arjun, 'POST', '/files?name=2.eml', eml(2, 'In-Reply-To: <q1@kestrel>\r\nReferences: <q1@kestrel>\r\n'));
  model.next.length = 0;
  model.say((prompt: string) => {
    const source = /ref="(S\d+)"[^]*?Kestrel supplies/.exec(prompt)?.[1] ?? 'S1';
    return answer([{ ref: 'E1', name: 'Kestrel' }, { ref: 'E2', name: 'Osprey' }, { ref: 'E3', name: 'Skylark' }, { ref: 'E4', name: 'cranes', type: 'product' }], [
      { source, ref: 'C1', subject: 'E1', relation: 'supplies', object: 'E4', text: 'Kestrel supplies the cranes.', quote: 'Kestrel supplies the cranes' },
      { source, ref: 'C2', subject: 'E2', text: 'Osprey tests the cranes.', quote: 'Osprey tests them' },
      { source, ref: 'C3', subject: 'E3', text: 'Skylark repairs the engines.', quote: 'Skylark repairs the engines' },
    ]);
  });
  await ask(arjun, 'POST', '/tend');
  model.next.length = 0;
  const { entities } = await ask<{ entities: { id: string; name: string }[] }>(mei, 'GET', '/entities');
  const entity = (name: string) => entities.find((e) => e.name === name)?.id ?? `no ${name} in ${JSON.stringify(entities)}`;
  const [kestrel, osprey, skylark] = [entity('Kestrel'), entity('Osprey'), entity('Skylark')];
  // One question an owner answered, and one that is open.
  const merge = (m: string, a: string, b: string) => db.admin.query(`insert into merges (brain_id, id, a, b, reason) values ($1, $2, $3, $4, 'alike')`, [id, m, a, b]);
  await merge('m_00000000000000aa', kestrel, osprey);
  await ask(mei, 'POST', '/review', { id: 'm_00000000000000aa', approve: true });
  await merge('m_00000000000000bb', kestrel, skylark);
  await db.admin.query(`insert into skills (brain_id, id, name, version, description, body, sources, status) values ($1, 'k_00000000000000aa', 'check-a-crane', 1, 'Use when a crane arrives.', 'Look at it.', array[$2], 'approved')`, [id, note.id]);
  await ask(arjun, 'PUT', '/policies/mine', { filters: [{ do: 'leave_out', from: ['spam.example'] }] });
  await ask(arjun, 'POST', '/files?name=3.eml', eml(3, '', 'win@spam.example'));
  const { id: rule } = await ask<{ id: string }>(arjun, 'POST', '/rules', { name: 'Cranes', instructions: 'Bring mail about cranes.' });
  await ask(arjun, 'POST', '/search', { query: 'zebra migration' });
  const gap = (await ask<{ gaps: { id: string }[] }>(arjun, 'GET', '/gaps')).gaps[0]!.id;
  const claims = (await ask<SearchResult>(mei, 'POST', '/search', { query: 'Kestrel supplies cranes' })).claims;
  const claim = claims.find((c) => c.text === 'Kestrel supplies the cranes.')!.id;

  const { rows: tables } = await db.admin.query<{ name: string }>(`select c.table_name as name from information_schema.columns c join information_schema.tables t using (table_schema, table_name) where c.table_schema = 'public' and c.column_name = 'brain_id' and t.table_type = 'BASE TABLE' order by 1`);
  const parts = [['brains', 'id'], ...tables.map(({ name }) => [name, 'brain_id'])] as [string, string][];
  /** All that the database holds about it, to see whether a request changed anything. */
  const holds = async () => (await db.admin.query<{ t: string; row: string }>(`${parts.map(([t, brain]) => `select '${t}' as t, to_jsonb(x)::text as row from ${t} x where ${brain} = $1`).join(' union all ')} order by 1, 2`, [id])).rows.map((r) => `${r.t} ${r.row}`);
  const first = await holds();
  const originals = await Promise.all([file.id, reply.id].map(async (f) => [`${id}/${f}`, (await files.get(`${id}/${f}`))!] as const));
  // What the database works out by itself cannot be put in.
  const columns = Object.fromEntries((await db.admin.query<{ t: string; names: string }>(`select table_name as t, string_agg(quote_ident(column_name), ', ') as names from information_schema.columns where table_schema = 'public' and is_generated = 'NEVER' group by 1`)).rows.map((r) => [r.t, r.names]));
  /** Puts everything back as it was, which is much faster than bringing it all again. */
  const back = async () => {
    await db.adminTx(async (sql) => {
      await sql.query('set local session_replication_role = replica');
      for (const [t, brain] of parts) {
        await sql.query(`delete from ${t} where ${brain} = $1`, [id]);
        const rows = first.filter((r) => r.startsWith(`${t} `)).map((r) => r.slice(t.length + 1));
        if (rows.length) await sql.query(`insert into ${t} (${columns[t]}) select ${columns[t]} from jsonb_populate_recordset(null::${t}, $1::jsonb)`, [`[${rows.join(',')}]`]);
      }
    });
    for (const [key, bytes] of originals) await files.put(key, bytes, 'message/rfc822');
    model.next.length = 0;
  };
  return { id, at, ask, holds, back, ids: { note: note.id, file: file.id, reply: reply.id, kestrel, osprey, skylark, claim, gap, rule, open: 'm_00000000000000bb', skill: 'k_00000000000000aa' }, leftOut: 'mail:q3@kestrel' };
}
