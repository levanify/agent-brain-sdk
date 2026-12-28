"""Export Onyx's public Parquet release to the existing SDK benchmark format."""
import argparse
import json
import subprocess
from pathlib import Path

import pyarrow.parquet as pq

REV = "69916e31c68aa5963c00248fd7f0bc12d04fd235"
ROOT = f"https://huggingface.co/datasets/onyx-dot-app/EnterpriseRAG-Bench/resolve/{REV}/data"


def batches(directory, name):
    path = directory / f"{name}.parquet"
    if not path.exists():
        temp = path.with_suffix(".partial")
        subprocess.run(["curl", "-fsSL", "--retry", "3", f"{ROOT}/{name}/test.parquet",
                        "-o", str(temp)], check=True)
        temp.rename(path)
    for batch in pq.ParquetFile(path).iter_batches(batch_size=1024):
        yield from batch.to_pylist()


def export(directory, questions_only):
    directory.mkdir(parents=True, exist_ok=True)
    split = json.loads(Path(__file__).with_name("split.json").read_text())
    questions = list(batches(directory, "questions"))
    ids = [q["question_id"] for q in questions]
    if sorted(ids) != sorted(split["dev"] + split["test"]):
        raise ValueError("Question IDs differ from the SDK split")
    expected = {doc for q in questions for doc in q["expected_doc_ids"]}
    with (directory / "questions.jsonl").open("w", encoding="utf8") as out:
        for q in questions:
            print(json.dumps(q, ensure_ascii=False), file=out)
    print(len(ids), "questions,", len(expected), "unique evidence IDs")
    if questions_only:
        return
    seen = set()
    temp = directory / "documents.partial.jsonl"
    with temp.open("w", encoding="utf8") as out:
        for doc in batches(directory, "documents"):
            key = doc["doc_id"]
            if key in seen or not (doc["content"] or "").strip():
                continue
            seen.add(key)
            print(json.dumps(doc, ensure_ascii=False), file=out)
    if expected - seen or len(seen) < 500000:
        raise ValueError(f"Check release, {len(seen)} documents, {len(expected - seen)} missing references")
    temp.rename(directory / "documents.jsonl")
    print(len(seen), "unique nonempty documents")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--questions-only", action="store_true")
    args = parser.parse_args()
    export(args.directory, args.questions_only)
