# Integrate

## An agent platform of your own

The brains are one more MCP server: `<url>/mcp` over streamable HTTP. An agent signs in there by itself, as [MCP describes](https://modelcontextprotocol.io/specification/latest/basic/authorization), and acts for the person who allowed it. Then what it feeds and corrects carries their name, and it opens what they can open.

One address holds all of the person's brains, so there is one sign-in, and a brain that is shared tomorrow is there tomorrow. Every tool takes `brain`, a name or an id, which is needed only when there are several. For an agent that needs one, use `<url>/mcp/<brain id>`: it then never has to say which. That is a shortcut and no limit: the same token opens the other brains at their own addresses.

An agent that was allowed only to read is not offered `feed` or `correct`.

A chat app that shows MCP Apps gets a panel with `search`, `open` and `related`.

What an agent does, through a tool, `/v1` or a link to a file, is reported to Agent Access, so that administrators can see it. In your own code, pass `record: (agent, done) => people.record(agent, done)` beside the models of `new Brain` for the same.

**If your app has its own people**, set `HOST_APP_URL` and `HOST_APP_SECRET`, and they need no second account. The [Agent Access documentation](https://github.com/levanify/agent-access-sdk) says what your app has to answer.

**With [agent-memory-sdk](https://github.com/levanify/agent-memory-sdk):** mount both. Memory is what one person's agents picked up by themselves. The brain is what the team chose to keep. Nothing moves between them by itself.

## Claude Agent SDK

`token` is what the agent got when its person allowed it, or the agent key that `agent-brain connect` prints.

```ts
query({ prompt, options: {
  mcpServers: { brain: { type: 'http', url: `${url}/mcp`, headers: { Authorization: `Bearer ${token}` } } },
  allowedTools: ['mcp__brain__*'],
} });
```

## HTTP

Every request takes an agent's `Authorization: Bearer ...`, or the cookie of someone signed in. Errors are `{"error":{"code","message"}}`. A brain that is not shared with them answers 404, like one that does not exist.

| Request | What it does |
|---|---|
| `GET /v1/me` | who is asking, and their organisations |
| `GET /v1/brains` | the brains they can open, with their role |
| `POST /v1/brains` `{name, purpose?, domains?, organization?}` | create one. Someone in several organisations says for which. People only |

The rest is about one brain, under `/v1/brains/:brain`:

| Request | What it does | Who |
|---|---|---|
| `GET /overview` | numbers, latest sources, skills | viewer |
| `POST /search` `{query, history?, limit?, about?, within?, kind?, after?, before?, ...}` | entities, claims, passages with their labels, and `more`: the next best originals in a line each. `about` and `within` take one or several | viewer |
| `POST /every` `{query?, page?, limit?, ...}` | every document that holds all the words and fits the conditions, with `total`, and in `missing` why it may not be all. `OR` stands between other ways to say it | viewer |
| `GET /open/:id` | an id or a name | viewer |
| `GET /related?from=&to=&hops=` | links, or a path | viewer |
| `GET /look?show=&mine=&words=&offset=&limit=` | page by page through `all`, `emails`, `files`, `facts` or `left_out` | viewer |
| `GET /sources/:id/file` | the original file, as it was fed | viewer |
| `GET /sources/:id/linked` | what goes with it when it is removed | viewer |
| `GET /entities?type=&words=&offset=&limit=` | people and things, the most frequent first, with `total` | viewer |
| `GET /sources` `/skills` `/graph` `/gaps` `/terms` `/rules` `/export` | lists | viewer |
| `POST /feed` `{key, kind, title, text, author?, people?, at?, url?, external?, why?}` | one source. The answer has the `key` it is kept under, which can be another than yours: name that in `attachedTo` for its files | editor |
| `POST /files?name=&external=&attachedTo=` with the file as the body | one file of any type, and everything inside it. `attachedTo` is the key of the mail it came with | editor |
| `POST /claims/:id/correct` `{text}` or `{wrong: true}` | correct a claim | editor |
| `POST /rules`, `DELETE /rules/:id`, `DELETE /gaps/:id` | feeding | editor |
| `DELETE /sources/:id?linked=` | erase, with what is linked unless `linked=false` | whoever fed it, or an owner. Never an agent |
| `DELETE /claims/:id` | remove one fact | whoever fed what it rests on, or an owner. Never an agent |
| `GET /policies`, `PUT /policies/mine`, `POST /allow` `{key}` | rules and prompts for what they feed, and let in one that was left out | editor, never an agent |
| `PUT /policies/brain` | the same for the whole brain | owner, never an agent |
| `POST /tend` | do now what is waiting: read files, make the labels and facts that are on | editor |
| `GET /review`, `POST /review` `{id, approve}` | what is waiting, and decide | owner, never an agent |
| `POST /switches` `{labels?, facts?}` | make them or not. A new brain has both off, unless it was made with `{labels: true}` or `{facts: true}` | owner, never an agent |
| `POST /relabel` | put the labels on everything again, after `/terms` changed | owner, never an agent |
| `POST /terms`, `PATCH /` `{name?, purpose?, domains?}`, `POST /entities/:id/separate` | look after it | owner, never an agent |
| `DELETE /` | delete the brain and all in it | owner, never an agent |
| `GET`, `POST`, `DELETE /sharing` | what the `<agent-share>` element of Agent Access asks | to change it: owner, never an agent |

A connector of your own only needs `/feed` with a stable `key`. Feeding the same thing twice does nothing, so it can simply start over after a failure.

## In your own code

```ts
import { Brain, createBrain, openDb, organiserFrom, projectOf } from 'agent-brain-sdk';
import { readPeople } from '@agent-access/client';

const people = readPeople(process.env, projectOf('https://brain.example.com'));
const mei = await people.identity('usr_1');             // or people.who(request)
const db = await openDb('./data');                      // or postgres://...
const caller = await createBrain(db, mei, { name: 'Robotics' });   // later: openBrain(db, mei, id)
const mine = new Brain(db, { organiser: organiserFrom('claude/haiku'), embedder: null }, caller);

await mine.feed({ key: 'note:1', kind: 'note', title: 'Call with Priya', text: '...' });
await mine.turn({ facts: true });                       // or labels. Search needs neither
await mine.tend();
const found = await mine.search({ query: 'What did Priya say?' });
```

In a program with Effect, take the same from `agent-brain-sdk/effect`. The database is a layer, and what can go wrong stands in the type:

```ts
import { Effect } from 'effect';
import { brainFor, createBrain, databaseAt, organiserFrom, type Who } from 'agent-brain-sdk/effect';

const asked = Effect.fn('asked')(function* (mei: Who) {
  const caller = yield* createBrain(mei, { name: 'Robotics' });
  const mine = brainFor({ organiser: yield* Effect.fromResult(organiserFrom('claude/haiku')), embedder: null }, caller);
  yield* mine.feed({ key: 'note:1', kind: 'note', title: 'Call with Priya', text: '...' });
  return yield* mine.search({ query: 'What did Priya say?' });
}, Effect.provide(databaseAt('./data')));
```

`createApp({ db, models, people, origin, webDir })` is the whole server. Only one process can open a folder. Use a Postgres server with the `vector` extension to share one.
