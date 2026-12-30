# Changes

## 0.5.0

For people:

- The Brain panel now comes with this server. A chat app that shows MCP Apps opens it for `search`, `open` and `related`, with or without Agent Kit.
- The dashboard says what is wrong with a malformed address. It stayed empty before.
- `agent-brain open` and `agent-brain search` fail when the brain refuses, so that a script does not go on with nothing. A command that does not exist names those that do.

For whoever runs a server:

- What an agent does is reported to Agent Access, whether through a tool, `/v1` or a link to a file: each action once, with how it ended, how long it took and the id of what it was about. Never with a title, a question or an answer. What people do in the dashboard is not in that list.
- When a tool fails inside the server, the agent is told only that. The reason is in the log of the server, where it was missing before.
- Node.js 26 is needed. The image has it.

The names, inputs and answers of the tools, the addresses and the stored data are as they were in 0.4.0.
