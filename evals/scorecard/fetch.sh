#!/usr/bin/env bash
# Run from the repo root. Download only into a new directory.
set -euo pipefail
target=${2:?Usage: bash evals/scorecard/fetch.sh SUITE NEW_DIRECTORY}
mkdir "$target"
cd "$target"
download() {
  curl --retry 3 --fail --location --silent --show-error "$1" --output "$2"
  printf '%s  %s\n' "$3" "$2" | shasum -a 256 -c -
}
case "$1" in
  multi)
    base=https://huggingface.co/datasets/yixuantt/MultiHopRAG/resolve/71ac0d0bd1f951d2d6b70311f7d2ae404e1ffa82
    download "$base/corpus.json" corpus.json 20b61b5ab84de84a927420c5d265b7ec8d859ae49980699958a787ade9e4d28f
    download "$base/MultiHopRAG.json" MultiHopRAG.json 03cfb4926461f868684903aadc8024447bdda5bb3f6804741424cce338515bff
    ;;
  scifact)
    download https://public.ukp.informatik.tu-darmstadt.de/thakur/BEIR/datasets/scifact.zip scifact.zip 536e14446a0ba56ed1398ab1055f39fe852686ecad24a6306c80c490fa8e0165
    unzip -q scifact.zip
    ;;
  ever)
    base=https://huggingface.co/datasets/EverMind-AI/EverMemBench-Dynamic/resolve/a6b210a32248e841967b7b64a64281d2ff3f669d
    mkdir 01 02 03 04
    download "$base/01/dialogue.json" 01/dialogue.json 16e4fc66c47eb742cc75097ab5ea6d95e1fae8963841391e58a8e4ec35ace2dc
    download "$base/01/qa_01.json" 01/qa_01.json 358e22d138e24c5e655fc2c09e7f63e22e25603a065d65c946ab30ed57884d3c
    download "$base/02/dialogue.json" 02/dialogue.json 37008035d1f7804a12079e4475f612a2b194b3c1c321c7a674e50d8ee57f4e0f
    download "$base/02/qa_02.json" 02/qa_02.json 46ac2dbe2e88b0752f9777feae4c430b033137dd84f1fe1bd749338dc4b1b446
    download "$base/03/dialogue.json" 03/dialogue.json eeb18a989e6b4f59ae23d91fcc69d8ddbee8c917793c81ae623ecee9388dc8b5
    download "$base/03/qa_03.json" 03/qa_03.json 81b35a8349bdbfb0f5232dfb00a48779170f3eaa2b499ad5b09de5704c19d9e7
    download "$base/04/dialogue.json" 04/dialogue.json 3870ce44dfef56cebdc0236c19825eb0c5ea84e028b466e9f9fdb59349cbd56c
    download "$base/04/qa_04.json" 04/qa_04.json 47579156659cdedab6419d5ffa2f3030ca2a917bd3c3f134eaf16db318769797
    ;;
  *) echo 'Choose multi, ever or scifact' >&2; exit 1 ;;
esac
