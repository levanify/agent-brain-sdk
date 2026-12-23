/** Print what a brain built by build.ts understood. */
import { openDb } from '../src/core/db.js';
const db = await openDb(process.argv[2] ?? '.agent-brain/eval');
const q = async (sql: string) => (await db.admin.query<Record<string, unknown>>(sql)).rows;
console.log('ENTITIES'); for (const e of await q(`select e.type, e.name, e.id, (select string_agg(n.name, ' | ') from names n where n.entity_id = e.id) as names from entities e order by type, name`)) console.log(` ${e.type}: ${e.name} {${e.names}}`);
console.log('MERGE?'); for (const m of await q(`select a.name as a, b.name as b, m.reason from merges m join entities a on a.id = m.a join entities b on b.id = m.b`)) console.log(` ${m.a} ~ ${m.b}: ${m.reason}`);
console.log('TERMS?', (await q(`select kind, name, wanted from terms where status = 'proposed'`)).map((t) => `${t.kind}:${t.name}x${t.wanted}`).join(', '));
for (const status of ['past', 'disputed', 'current']) {
  console.log(status.toUpperCase());
  for (const c of await q(`select c.relation, c.text, c.trust, to_char(c.valid_from, 'YYYY-MM-DD') as f, r.text as by, d.text as against from claims c left join claims r on r.id = c.replaced_by left join claims d on d.id = c.disputes where c.status = '${status}' order by c.relation, c.text`)) console.log(` [${c.relation}${c.trust === 1 ? ' OUT' : ''}] ${c.text}${c.f ? ` (${c.f})` : ''}${c.by ? `\n      <- ${c.by}` : ''}${c.against ? `\n      vs ${c.against}` : ''}`);
}
await db.close();
