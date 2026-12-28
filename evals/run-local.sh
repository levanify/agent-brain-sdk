#!/usr/bin/env bash
# Local retrieval and synthesis controls. No model calls or downloads.
set -euo pipefail
unset AGENT_BRAIN_LOCAL_OCR AGENT_DOC_PARSER_URL AGENT_DOC_PARSER_KEY AGENT_BRAIN_EMBED AGENT_BRAIN_LLM AGENT_BRAIN_LABEL
cd "$(dirname "$0")/.."
label=${1:?Use evals/run-local.sh LABEL DATA_DIRECTORY}
data=${2:?Specify the data directory}
[[ "$label" =~ ^[a-zA-Z0-9_-]+$ ]] || exit 2
out="evals/synthesis/runs/$label-suite"
mkdir -p evals/synthesis/runs
mkdir "$out"
run() { node --import tsx "$@"; }
if [[ -e .git ]] && git rev-parse HEAD > "$out/revision" 2>/dev/null; then
  git status --short >> "$out/revision"
else
  echo 'Source archive without a Git revision' > "$out/revision"
fi
for suite in harbour handoffs multi ever scifact; do
  folder="$data/$suite"
  if [[ "$suite" = scifact ]]; then folder="$data/beir/scifact"; fi
  run evals/scorecard/run.ts "$suite" dev "$label" "$folder"
  reference=$suite
  # readFileAs now carries additional file metadata. Keep the older fixture hash intact.
  if [[ "$suite" = harbour ]]; then reference=harbour-reader; fi
  run evals/scorecard/compare.ts "evals/scorecard/baselines/$reference.json" "evals/scorecard/runs/$suite-dev-$label.json" > "$out/$suite.txt"
done
for i in {0..9}; do
  run evals/synthesis/run.ts "$data/hay$i.json" "$label-hay$i" one
done
for mode in one plan scan full; do
  run evals/synthesis/run.ts dev "$label-$mode" "$mode"
done
run evals/synthesis/reconcile.ts > "$out/portfolios.jsonl"
run evals/synthesis/mail.ts > "$out/mail.json"
run evals/synthesis/anchors.ts > "$out/anchors.json"
if [[ -d evals/data/messy ]]; then run evals/messy/run.ts > "$out/files.txt"; fi
run evals/speed.ts > "$out/speed.txt"
echo "Results are in $out, evals/synthesis/runs and evals/scorecard/runs"
