#!/usr/bin/env bash
# Run the keyless comparisons with previously fetched data. Use a fresh FIRM_RUN.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
data=${1:?Specify a directory with the scorecard, SummHay and EnterpriseRAG inputs}
: "${FIRM_RUN:?Specify a fresh FIRM_RUN}"
[[ "$FIRM_RUN" =~ ^[a-zA-Z0-9_-]+$ ]] || exit 2
unset AGENT_BRAIN_LOCAL_OCR AGENT_DOC_PARSER_URL AGENT_DOC_PARSER_KEY AGENT_BRAIN_EMBED AGENT_BRAIN_LLM AGENT_BRAIN_LABEL
out=evals/portfolio/runs/$FIRM_RUN
mkdir -p evals/portfolio/runs
mkdir "$out"
ts() { node --import tsx "$@"; }
if [[ ! -e evals/firm/runs/fixture0.json ]]; then ts evals/firm/run.ts fixtures; fi
for name in gate group; do
  if [[ ! -e evals/more/runs/$name.json ]]; then ts evals/more/run.ts fixtures "$name" "evals/data/$name"; fi
done
if [[ -e .git ]] && git rev-parse HEAD > "$out/revision" 2>/dev/null; then
  git status --short >> "$out/revision"
else
  echo 'Source archive without a Git revision' > "$out/revision"
fi
POLICY_DEPTH=3 POLICY_LABEL=measure ts evals/portfolio/measure.ts "$data" handoffs harbour meridian meridian-test org-medium hay{0..9} scifact multi ever
POLICY_DEPTH=5 POLICY_LABEL=expanded ts evals/portfolio/measure.ts "$data" handoffs org-small firm{1..4} firm0 handoffs-test enterprise-check enron wix
ts evals/portfolio/diagnostics.ts links planted corners every longmem gate group
OUT="$out/people.json" ts evals/people.ts fixtures
ts evals/portfolio/sources.ts
ts evals/portfolio/aggregate.ts measure expanded > "$out/results.json"
echo "Saved $out/results.json"
