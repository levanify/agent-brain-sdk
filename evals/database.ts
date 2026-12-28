/** Keep runs separate on an explicitly provided, disposable Postgres test server.
 * As with the test suite, these databases live until the test server is discarded. */
import { randomBytes } from 'node:crypto';
import pg from 'pg';

export async function benchmarkDatabase(): Promise<string> {
  const target = process.env.AGENT_BRAIN_TEST_DB;
  if (!target) return 'memory:';
  const name = 'brain_bench_' + randomBytes(8).toString('hex');
  const admin = new pg.Client({ connectionString: target });
  await admin.connect();
  try { await admin.query('create database ' + name); }
  finally { await admin.end(); }
  const url = new URL(target);
  url.pathname = '/' + name;
  return url.href;
}
