# Changes

## 0.5.0

For people:

- The Brain panel now comes with this server. A chat app that shows MCP Apps opens it for `search`, `open` and `related`, with or without Agent Kit.
- The dashboard says what is wrong with a malformed address. It stayed empty before.
- `agent-brain open` and `agent-brain search` fail when the brain refuses, so that a script does not go on with nothing. A command that does not exist names those that do.

For whoever runs a server:

- Every call of a tool is reported to Agent Access, with how it ended, how long it took and the id of what it was about. Never with a title, a question or an answer. Calls of `/v1` and links to files are not calls of a tool, and are not in the list.
- When a tool fails inside the server, the agent is told only that. The reason is in the log of the server, where it was missing before.
- Node.js 26 is needed. The image has it.

The names, inputs and answers of the tools, the addresses and the stored data are as they were in 0.4.0.
