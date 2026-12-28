#!/usr/bin/env bash
# Run one pinned topic. Use test only for a frozen candidate.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
dir=evals/intelligence
data=${1:?Provide the EverMemBench topic folder}
split=${2:?Choose dev or test}
label=${3:?Provide a new run label}
case "$split" in dev) topic=${4:-1};; test) topic=${4:-2};; *) exit 2;; esac
[[ "$topic" =~ ^[1-4]$ ]] || exit 2
[[ "$label" =~ ^[a-zA-Z0-9_-]+$ ]] || exit 2
out="$dir/runs/$label"
node --import tsx "$dir/ever.ts" "$data" "$split" "$label" "0$topic"
node --import tsx "$dir/audit.ts" "$label" > "$out/audit.json"
status=0
node --import tsx "$dir/bounds.ts" "$data" "$label"
node --import tsx "$dir/events.ts" "$data" "$label" --bounds > "$out/events.json" || status=1
for variant in direct guarded targeted; do
  if [[ "$topic" -gt 2 && "$variant" != targeted ]]; then continue; fi
  node --import tsx "$dir/compare.ts" "$dir/results/topic$topic-$variant.json" "$out/$variant.json" \
    recall25 any10 recall10 all10 all25 > "$out/$variant-change.json" || status=1
  node --input-type=module - "$out/$variant-change.json" <<'JS'
import { readFileSync } from 'node:fs';
const result = JSON.parse(readFileSync(process.argv[2], 'utf8'));
console.log(result.after, result.verdict, result.drops);
console.table(result.overall.measures);
JS
done
echo "Reports in $out"
exit "$status"
