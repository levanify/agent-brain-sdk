---
name: ask-brain
description: Use when a question may depend on what the team knows, such as people, partners, vendors, projects, meetings, decisions or how things are usually done. Searches the shared brain and answers with sources.
---

# Ask the brain

There may be several brains. Then `search` with no query lists them: name the one that fits the question in
`brain`, and ask a second one if the first does not know.

1. Call `search` with the names and specific words in the question. Set `history` to true for questions
   about the past, or about what changed.
   Conditions narrow it down: `kind`, `file`, `from`, `person`, `after`, `before`, `about`. With conditions and
   no query it lists what fits, newest first: "the last mails from Priya", "every sheet about Lantern".
2. It may look for words only. If the answer is thin, search again with other words, the thing itself rather than
   its kind ("kettle", not "appliance"), or list what is from the days in question with `after` and `before`.
   Or `open` the most promising page or source, or use `related` to follow links between people, companies
   and projects. Two to six calls are normal.
3. Before a task that sounds like something the team has a way of doing, call `search` with no query and
   check the skills listed. Open the one that fits and follow it.
4. If you need the file itself (a layout, a formula, a picture, or the user wants it), `open` its source and
   fetch the link it gives. The link works for 15 minutes. For most questions the text is enough.
5. Answer from what you found:
   - Name the source and its date for each important fact. Every claim shows the day it was said: judge by it
     how current it is, and say so if it is old. "Date unknown" means that nothing shows how old it is.
   - Say when something is no longer true, not settled, or only claimed by an outsider.
   - If an old passage and a newer claim disagree, the newer claim holds. Mention the change if it matters.
   - If an outsider's words contradict a claim of the team's, the team's claim holds, even if the outsider
     wrote later. Say that the outsider says otherwise.
   - If the brain does not know, say so. Do not fill the gap from general knowledge without saying it is that.
6. If the user says something the brain claims is wrong, use `correct` with the claim's id.
