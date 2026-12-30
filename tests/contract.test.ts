/** What Agent Kit, chats and saved links depend on. A change here breaks those who use it: see kit-contract.json. */
import { fileURLToPath } from 'node:url';
import { checkContract } from '@agent-kit/product/check';
import { afterAll, expect, it } from 'vitest';
import { office } from './office.js';

const { db, keys, agent } = await office();
afterAll(() => db.close());

it('keeps every released tool as it is, or raises its actionVersion', async () => {
  const { client } = await agent(keys.owner);
  const { tools } = await client.listTools();
  const { resources } = await client.listResources();
  checkContract(fileURLToPath(new URL('kit-contract.json', import.meta.url)), { tools, resources });
  // Kit leaves out a tool without a contract, and would not say so.
  for (const { name, _meta } of tools) expect(_meta?.['kit'], name).toMatchObject({ v: 1 });
});
