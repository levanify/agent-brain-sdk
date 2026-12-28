"""Small loader check only. This selects by expected ID and must never count as full retrieval."""
import json
import sys
from pathlib import Path

directory = Path(sys.argv[1])
expected = {doc for line in (directory / 'questions.jsonl').open(encoding='utf8')
            for doc in json.loads(line)['expected_doc_ids']}
with (directory / 'documents.jsonl').open('rb') as data, \
        (directory / 'pilot.jsonl').open('xb') as pilot, \
        (directory / 'refs.jsonl').open('xb') as refs:
    for i, line in enumerate(data):
        # prepare.py puts doc_id first. Avoid decoding the entire collection again.
        key = json.loads(line.split(b',', 1)[0] + b'}')['doc_id']
        if i < 4000:
            pilot.write(line)
        elif key in expected:
            refs.write(line)
        expected.discard(key)
if expected:
    raise ValueError('Missing evidence IDs')
