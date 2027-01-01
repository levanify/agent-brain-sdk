# Changes

## 0.7.1

Released on 1 January 2027. Fixed: when a program that serves Brain itself closes it while a change is under way, whoever sent the change now hears that it may have been saved. Before, they heard "Try again soon". An agent gets a proper answer to its call, and the log has a line for each request that was cut off. Nothing has to be set, and nothing that is stored changes.

## 0.7.0

Released on 1 January 2027. Agent Brain is written anew with [Effect](https://effect.website). The tools, the documented addresses, the commands, the settings, the stored data and what a model is asked are the same.

**To upgrade:** update Agent Access to 0.5.1 first, because it repairs a security fault. Then stop 0.6.0 and start this version with the same database. This version brings the part of that repair that belongs in a product. Make a backup, as before every upgrade. To go back, stop it and start 0.6.0 with the same database.

**What can break, for whoever runs a server**

- An installed package takes about 190 MB, not 94 MB, because it brings Effect.
- A path has to be written as documented: `/v1/brains/<id>/%6fverview` is not found, where `%6f` was read as `o` before. Encoded parts of ids and queries are read as before.
- Over MCP, a tool that does not exist answers with an error of a tool, and not with one of the protocol. Answers come as JSON, not as a stream of events.
- At the start, Node says once that `stripTypeScriptTypes` is experimental. That is about the pages, and changes nothing.

**What can break, in programs of your own**

- `createApp` gives an object with `fetch`, `request` and `routes`. It is no app of Hono any more, so routes of your own go into an app of yours that calls its `fetch`.
- `mcpServer` gives a small object with `connect` and `close`, and nothing else of the class that it was. Schemas have no `.shape` any more.
- An input that does not fit is always a `BrainError` with the code `invalid`. It was a `ZodError` in some places. A database that is not there gives an error with the code `unavailable`.
- A model of your own has to give its token counts as whole numbers. Text such as `'12'` is refused, and the source keeps waiting. It was counted before.
- The types of inputs, such as `FeedInput`, have `readonly` fields. An object that you fill field by field needs a type of your own. Lists in them are as before.
- `db.close()` ends the upkeep, takes nothing new, and gives what is under way eight seconds. On a Postgres server it could wait for ever before.

**What is better**

- When the server stops, what is still being written gets eight seconds in all. Whoever waits for it hears after three that the server stopped and that it may have been saved. Their connection was cut before.
- After a call to a model fails in the middle of a long document, no further part of it is asked. Embeddings that came back are kept when another request for them fails. Both cost less than before.
- An answer of Claude Code that has only text, and no fields, is taken as such.
- If the database fails in the background, the dashboard names the code, and only the log has the statement.
- A wrong option of a command, such as `--limt 3`, says what is wrong in one line. It printed a stack trace before.
- New for programs with Effect: `agent-brain-sdk/effect` has the same as Effects and layers. Take exactly `effect` 4.2.3 with it. What `agent-brain-sdk` exports keeps its names, arguments and promises.

**Known limits**

- What waits for a locked database for longer than those eight seconds when the server stops is not saved. Whoever waited has been told that the server stopped.
- The server needs a little more of the processor than 0.6.0, because Effect itself takes time: about 4.3 ms in place of 3.5 to add a short text, and 5.0 in place of 3.8 for the overview of a brain. A search takes 27 ms as before. At the end of that measurement it had 413 MB of memory, and 0.6.0 had 358.

## 0.6.0

For whoever runs a server:

- A server opens at most 5 connections to Postgres, no longer 10. Set `AGENT_BRAIN_DB_POOL` if it needs more. In code it is `openDb(url, { pool })`.
- A connection to Postgres that is lost in the middle of the work fails that work only. It stopped the whole server before, for example when the database or a pooler restarted.
- The database login needs no special rights. It has to own its database and have `CREATEROLE`. Where pgvector is left to an admin, they run `create extension vector` once. A pooler such as PgBouncer in transaction mode works too. This is now tested, and described under [Host it for a team](README.md#host-it-for-a-team).
- **Fixed: two containers could open the same built-in database at once and destroy it**, for example during an update. The second is refused now. This does not hold for a folder of a Mac or Windows computer that Docker Desktop gives to two containers.

The tools, the addresses and the stored data are as they were in 0.5.0. There is nothing to do.

## 0.5.0

For people:

- The Brain panel now comes with this server. A chat app that shows MCP Apps opens it for `search`, `open` and `related`, with or without Agent Kit.
- The dashboard says what is wrong with a malformed address. It stayed empty before.
- `agent-brain open` and `agent-brain search` fail when the brain refuses, so that a script does not go on with nothing. A command that does not exist names those that do.
- An old Office or RTF file (`.doc`, `.xls`, `.ppt`, `.rtf`) whose text cannot be read says what to do: save it in the newer format or as PDF. The document parser never could read these, yet a file was blamed for it. Those are read again, with a parser set up.
- An archive that has the name of a document, like `.docx`, is unpacked.
- A file that the document parser does not finish is tried 5 times, over about two days or more, and then says so. The waits between grow from 10 minutes to a day and a half. A try counts only if the parser could read another file since the last one, of any brain on the server, so a parser that reads nothing gives up no file. The original stays, and feeding the file again starts over.
- Nobody can harm what a colleague brought. An email from outside with the Message-ID of one of the team no longer replaces it, and a file that came with it is no more trusted than that email, even if whoever feeds it names the id that both have. A copy that a filter must look at first no longer takes the place of what everybody reads: it is listed under Left out. With a filter in plain words that also holds for a corrected copy of an email that is already in: let it in there and feed it again. The same text brought by two people is two sources, so yours stays when theirs changes. An older version that is yours does not let you remove the newer one of somebody else.
- When the model gives no usable answer for a new version of a document, what was known from it still stands, and the settings page says so.
- After an email is removed, Review no longer quotes it, and a name that only it gave is forgotten.
- An email that waits for a filter is seen by whoever brought it and by owners. Its title is no longer named to others, nor its text sent along with another email of the conversation.
- What a fixed rule of the brain keeps out, only an owner can let in. An editor could.
- Removing the second of three letters that each replaced the one before brings back no old fact beside the new one. Nor does an owner's decision about a fact that was replaced since. A fact that only an outsider still supports is marked as said by an outsider again.
- "Ian Tan" no longer finds the mail of Brian Tan.
- "Date: 02/03/2026" in a Markdown file or a transcript is two days, so it counts as none, as in other files.
- In the dashboard, a note or rule that is half written stays when something beside it is pressed.
- An export holds everything. It stopped at 1,000 things.

For whoever runs a server:

- What an agent does is reported to Agent Access, whether through a tool, `/v1` or a link to a file: each action once, with how it ended, how long it took and the id of what it was about. Never with a title, a question or an answer. What people do in the dashboard is not in that list.
- When a tool fails inside the server, the agent is told only that. The reason is in the log of the server, where it was missing before.
- It works with Agent Doc Parser 0.3.0. A parser that is down no longer holds up the brains of a server, and a file it cannot finish no longer holds up the files behind it.
- An answer of the model that was cut off or is not JSON counts for `AGENT_BRAIN_MONTHLY_TOKENS`, since the provider bills it. A person who pays with credits is not charged for it.
- A filter that gives no usable answer holds up nothing else. Those emails wait 10 minutes, then an hour, then longer, instead of being asked about, and paid for, every round.
- A server that is asked to stop does so in under ten seconds, whatever is still open: requests get three. A reading that is under way ends at once and frees its brain, which stayed closed for ten minutes before.
- One original that the file store refuses no longer stops the reading of a brain. A store that has no file for a while, such as a folder that is not mounted, no longer marks files as missing for good.
- When the file store fails while a brain is deleted, the brain stays, and deleting it again finishes the work.
- When the parser refuses, for a wrong address or key, the log and `agent-brain tend` say that someone has to change it. The files wait, and are read once it is right. An address or key that can never work stops the server at the start, with the name of the setting.
- Node.js 26 is needed. The image has it.

The names, inputs and answers of the tools, the addresses and the stored data are as they were in 0.4.0, except that feeding also tells the `key` something is kept under, for `attachedTo`. The database gets a few new columns, which the server adds at its first start. Copy the database before you upgrade: 0.4.0 does not open it afterwards.
