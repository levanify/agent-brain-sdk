"""Export SummHay to local books. No gold fields, generated summaries or upstream retrieval in the sources."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess

import pyarrow.parquet as pq

REV = "583cbc533da98f1fa8a296a879c1dc86a626668d"
SHA = "45cfd5fb3fa76747024298369dc7ef3fb1804c4e83ce992516861f6d99e5c81f"
URL = f"https://huggingface.co/datasets/Salesforce/summary-of-a-haystack/resolve/{REV}/summhay.parquet"


def convert(row):
    documents = row["documents"]
    sources = []
    for i, doc in enumerate(documents, 1):
        sources.append(dict(id=f"H{i:03}", title="Archive entry", text=doc["document_text"],
                            kind="document", at="2024-01-01"))
    tasks = []
    for n, subtopic in enumerate(row["subtopics"], 1):
        points = []
        for j, insight in enumerate(subtopic["insights"], 1):
            refs = [s["id"] for s, d in zip(sources, documents)
                    if insight["insight_id"] in d["insights_included"]]
            if not refs:
                raise ValueError(f"No sources for {insight['insight_id']}")
            points.append(dict(id=f"I{j:02}", criterion=insight["insight"], weight=1, needs=[refs]))
        query = subtopic["query"]
        tasks.append(dict(id=f"Q{n:02}", searches=[query], points=points,
                          question=f"{query} Synthesize all distinct relevant insights across this collection. "
                                   "Group repeated accounts, explain differences, and cite support for each insight. "
                                   "The common archive date is a placeholder."))
    return dict(name=row["topic"], sources=sources, tasks=tasks)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    args = parser.parse_args()
    args.folder.mkdir(parents=True, exist_ok=True)
    path = args.folder / "summhay.parquet"
    if not path.exists():
        temp = path.with_suffix(".partial")
        subprocess.run(["curl", "-fsSL", "--retry", "3", URL, "-o", str(temp)], check=True)
        temp.rename(path)
    if hashlib.sha256(path.read_bytes()).hexdigest() != SHA:
        raise ValueError("Wrong SummHay release")
    table = pq.ParquetFile(path).read(columns=[
        "topic", "documents.list.item.document_text", "documents.list.item.insights_included",
        "subtopics.list.item.query", "subtopics.list.item.insights"])
    for i, row in enumerate(table.to_pylist()):
        book = convert(row)
        with (args.folder / f"hay{i}.json").open("w", encoding="utf8") as out:
            json.dump(book, out, ensure_ascii=False)
        print(i, len(book["tasks"]), "queries", sum(len(t["points"]) for t in book["tasks"]), "insights", book["name"])


if __name__ == "__main__":
    main()
