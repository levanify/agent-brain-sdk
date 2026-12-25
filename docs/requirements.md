# What this brain must do

What was asked for, in the order it came, and where it stands. A line is ticked only when a test shows it.
This is the list to check work against before calling it done.

## Facts and people

- [x] A fact can be about any number of people and things. (`claim_entities`, `tests/people.test.ts`)
- [x] The From, To and Cc of an email count as people, also when the text names nobody.
- [ ] The same fact said twice is one fact with two sources, also across the parts of a long document.
      Open: a long contract read in parts still gave two facts for one rent (scenario L01).
- [ ] Two people are never joined by a guess, and one person is never two. **The most important one: it decides how good
      the graph is.** Open: a scored test with known answers (precision and recall), not only single cases.
- [ ] A short reply ("Yes, I will do it.") is understood from the emails before it. Open: scenario E10.
- [ ] All 72 scenarios run again with a small model, with before and after.

## What can be fed

- [ ] A single email, a reply in a thread, a very long thread, an email with files.
- [ ] Files attached to an email are read too, each as a document of its own that is linked to the email.
- [ ] Pictures in an email are read, both those in its text and those attached.
- [ ] Any file type. One that cannot be read is still kept, found by its name, and says why it has no text.
- [ ] Any size. Nothing is cut without a word.
- [ ] Excel: every sheet, and the headings stay with each row.
- [ ] Messy, real input: a wide set of odd cases, for emails and for files.

## Documents

- [ ] Originals are kept in blob storage (S3), tested against a local S3.
- [ ] An agent finds content fast, by words and by meaning together, and can then get the original file.
- [ ] Every document is read for facts.
- [ ] Layout, tables, scans and pictures are read by Docling, in a service of its own: `agent-doc-parser-sdk`.
      Hosted apart, so its memory and CPU grow without the brain. Other products can use it.

## Finding

- [ ] Facts and documents: words and vectors together (pgvector), with filters by property.

## Control

- [ ] Removing an email or a file removes what is linked to it.
- [ ] A page where whoever fed something can look through every email, file and fact, and remove it.
- [ ] Rules for emails: let in, keep out, by sender, by words and so on.
- [ ] Each person can write a prompt that filters their emails, and one for which facts to take.
- [ ] An owner sets the rules and prompts that hold for the whole brain by default.
