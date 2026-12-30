# Changes

## 0.5.0

For people:

- The Brain panel now comes with this server. A chat app that shows MCP Apps opens it for `search`, `open` and `related`, with or without Agent Kit.
- The dashboard says what is wrong with a malformed address. It stayed empty before.
- `agent-brain open` and `agent-brain search` fail when the brain refuses, so that a script does not go on with nothing. A command that does not exist names those that do.
- An old Office or RTF file (`.doc`, `.xls`, `.ppt`, `.rtf`) whose text cannot be read says what to do: save it in the newer format or as PDF. The document parser never could read these, yet a file was blamed for it. Those are read again, with a parser set up.
- An archive of documents that has the name of one document, like `.docx`, is unpacked.
- A file that the document parser does not finish is tried 5 times in about two days, and then says so. The original stays.

For whoever runs a server:

- What an agent does is reported to Agent Access, whether through a tool, `/v1` or a link to a file: each action once, with how it ended, how long it took and the id of what it was about. Never with a title, a question or an answer. What people do in the dashboard is not in that list.
- When a tool fails inside the server, the agent is told only that. The reason is in the log of the server, where it was missing before.
- It works with Agent Doc Parser 0.3.0. A parser that is down no longer holds up the brains of a server, and a file it cannot finish no longer holds up the files behind it.
- When the parser refuses, for a wrong address or key, the log and `agent-brain tend` say that someone has to change it. The files wait, and are read once it is right. An address or key that can never work stops the server at the start, with the name of the setting.
- Node.js 26 is needed. The image has it.

The names, inputs and answers of the tools, the addresses and the stored data are as they were in 0.4.0. The table of sources has one new column, which the server adds at its first start. Copy the database before you upgrade: 0.4.0 does not open it afterwards.
