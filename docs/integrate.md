# Integrate

## An agent platform of your own

A brain is one more MCP server: `<url>/mcp` over streamable HTTP, with `Authorization: Bearer ab_...`. Use the key of the person the conversation belongs to, so what they feed and correct carries their name.

Give a reader's key where agents should only ask: they are then not offered `feed` or `correct`. With several brains, add one server each and name them for their topic, like `brain_emerging_tech`.

**With [agent-memory-sdk](https://github.com/levanify/agent-memory-sdk):** mount both. Memory is what one person's agents picked up by themselves. The brain is what the team chose to keep. Nothing moves between them by itself.

## Claude Agent SDK

```ts
query({ prompt, options: {
  mcpServers: { brain: { type: 'http', url: `${url}/mcp`, headers: { Authorization: `Bearer ${key}` } } },
  allowedTools: ['mcp__brain__*'],
} });
```

## HTTP

Every request takes `Authorization: Bearer ab_...`. Errors are `{"error":{"code","message"}}`.

| Request | What it does | Who |
|---|---|---|
| `GET /v1/overview` | numbers, latest sources, skills | reader |
| `POST /v1/search` `{query, history?, limit?}` | entities, claims, passages, and `more`: the next best originals in a line each | reader |
| `GET /v1/open/:id` | an id or a name | reader |
| `GET /v1/related?from=&to=&hops=` | links, or a path | reader |
| `GET /v1/entities` `/sources` `/skills` `/graph` `/gaps` `/terms` `/rules` `/members` `/export` | lists | reader |
| `POST /v1/feed` `{key, kind, title, text, author?, people?, at?, url?, external?, why?}` | one source | editor |
| `POST /v1/files?name=&external=` with the file as the body | one file | editor |
| `POST /v1/claims/:id/correct` `{text}` or `{wrong: true}` | correct a claim | editor |
| `POST /v1/rules`, `DELETE /v1/rules/:id`, `DELETE /v1/gaps/:id` | feeding | editor |
| `DELETE /v1/sources/:id` | erase | whoever fed it, or an owner |
| `POST /v1/tend` | organise now | editor |
| `GET /v1/review`, `POST /v1/review` `{id, approve}` | what is waiting, and decide | owner |
| `POST /v1/terms`, `PATCH /v1/brain`, `POST /v1/members`, `DELETE /v1/members/:id`, `POST /v1/entities/:id/separate` | look after it | owner |
| `POST /v1/keys` `{label}` | another key for yourself | reader |

A connector of your own only needs `/v1/feed` with a stable `key`. Feeding the same thing twice does nothing, so it can simply start over after a failure.

## In your own code

```ts
import { Brain, createBrain, openDb, organiserFrom } from 'agent-brain-sdk';

const db = await openDb('./data');                      // or postgres://...
const { brain, member } = await createBrain(db, { slug: 'robotics', name: 'Robotics' }, 'Mei');
const mine = new Brain(db, { organiser: organiserFrom('claude/haiku'), embedder: null }, { brain, member });

await mine.feed({ key: 'note:1', kind: 'note', title: 'Call with Priya', text: '...' });
await mine.tend();
const found = await mine.search({ query: 'What did Priya say?' });
```

Only one process can open a folder. Use a Postgres server with the `vector` extension to share one.
