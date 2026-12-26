# Prototype: a context line, a "holds" line and labels on each part

December 2026. This is the experiment behind [labels](../../../docs/experiments.md#11-could-labels-and-context-lines-replace-facts). Labels were then built into the product in another way. Context and holds were left out. **Do not merge this.** It is kept so that the numbers can be checked and the idea tried again, for example with reranking.

It fits commit `54e8a4d` and nothing later.

```bash
git worktree add ../brain-lab 54e8a4d
cp research_notes/prototypes/chunk_notes/lab-*.ts ../brain-lab/
git -C ../brain-lab apply "$PWD/research_notes/prototypes/chunk_notes/prototype.patch"
cd ../brain-lab && pnpm install
```

Feed a brain for search only, with `none` as the organiser ([evals/README.md](../../../evals/README.md)). Then, on a **copy** of its folder:

```bash
pnpm tsx lab-label.ts /tmp/mail claude/claude-haiku-5-5       # writes all three for each part, into the table chunk_notes
LAB_NOTES=l pnpm tsx lab-index.ts /tmp/mail                   # puts them into the index: c context, h holds, l labels
pnpm tsx lab-recall.ts /tmp/mail labels                       # is the right email found? needs the Enron set in evals/data
```

| Setting | What it does |
|---|---|
| `LAB_PER_SOURCE=3` | up to three parts of one document. It was 1 |
| `LAB_FILTER=1` | gives agents the filter `labels` |
| `LAB_ALIASES="Project Falcon=Veridane Diagnostics"` | a list of names that mean the same |

## Search by meaning without an outside service

[embed_server.py](embed_server.py) works with the product too. Only for tests: it has no key and no limits.

```bash
python3 embed_server.py &
export AGENT_BRAIN_EMBED=openai/bge-small-en-v1.5 OPENAI_EMBED_BASE_URL=http://127.0.0.1:4800/v1 OPENAI_EMBED_API_KEY=x
export NO_PROXY="$NO_PROXY,127.0.0.1"      # add to it; replacing it cuts off the model
pnpm tsx evals/embed.ts /tmp/mail
```
