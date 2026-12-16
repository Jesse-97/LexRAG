"""Build the LexRAG retrieval eval set from CUAD.

Labels come from CUAD (Contract Understanding Atticus Dataset, CC BY 4.0),
where lawyers highlighted the exact spans of each contract that answer 41
clause-category questions. Nothing here is hand-labelled or generated.

Steps (all deterministic):
  1. Chunk every contract in CUAD's test split (102 contracts) with LexRAG's own
     pipeline: hierarchy_parser.parse_pages on the contract's lines, then
     chunking.chunk_blocks (300 tokens, 50 overlap).
  2. Keep contracts with at least MIN_CHUNKS chunks (a top-10 metric is
     meaningless on a 5-chunk document) and sample N_CONTRACTS with seed 42.
  3. For every (contract, category) pair that has at least one lawyer-highlighted
     answer, the query is the first sentence of CUAD's "Details:" question for
     that category, e.g. "Which state/country's law governs the interpretation
     of the contract?". Metadata categories (document name, parties, dates) are
     skipped since they aren't clause lookups.
  4. A chunk is relevant if it overlaps a highlighted answer span by at least
     min(50% of the answer length, 200 characters).
  5. Sample N_QUERIES of the pairs (seed 42).

Usage:
  python eval/build_eval_set.py --cuad path/to/CUAD/test.json
(get test.json from data.zip in https://github.com/TheAtticusProject/cuad)
"""

import argparse
import json
import random
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from app.services.hierarchy_parser import parse_pages  # noqa: E402
from app.services.chunking import chunk_blocks  # noqa: E402

SEED = 42
N_CONTRACTS = 20
N_QUERIES = 100
MIN_CHUNKS = 20
SKIP_CATEGORIES = {"Document Name", "Parties", "Agreement Date", "Effective Date"}
OUT_DIR = Path(__file__).resolve().parent / "data"


def normalize_with_map(text):
    """Collapse whitespace runs to one space. Returns (norm, orig_to_norm)."""
    out, mapping = [], []
    prev_space = True
    for ch in text:
        if ch.isspace():
            mapping.append(len(out))
            if not prev_space:
                out.append(" ")
            prev_space = True
        else:
            mapping.append(len(out))
            out.append(ch)
            prev_space = False
    mapping.append(len(out))
    return "".join(out), mapping


def norm(text):
    return re.sub(r"\s+", " ", text).strip()


def chunk_contract(context):
    lines = [{"text": l, "size": None, "bold": False} for l in context.split("\n")]
    blocks = parse_pages([{"lines": lines, "page": None}])
    return chunk_blocks(blocks)


def locate_chunks(chunks, norm_context):
    """Find each chunk's [start, end) in the normalized contract text."""
    spans, cursor = [], 0
    for c in chunks:
        t = norm(c["text"])
        pos = norm_context.find(t, cursor)
        if pos < 0:
            pos = norm_context.find(t)
        if pos < 0:
            raise RuntimeError(f"could not align chunk: {t[:80]!r}")
        spans.append((pos, pos + len(t)))
        cursor = pos + 1
    return spans


def query_from_question(question):
    category = re.search(r'related to "([^"]+)"', question).group(1)
    details = question.split("Details:", 1)[1].replace(" ", " ")
    details = norm(details)
    first = re.split(r"(?<=[?.])\s", details, maxsplit=1)[0]
    return category, first


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cuad", required=True, help="path to CUAD test.json")
    args = ap.parse_args()

    data = json.load(open(args.cuad, encoding="utf-8"))["data"]
    data = sorted(data, key=lambda d: d["title"])
    chunked = {d["title"]: chunk_contract(d["paragraphs"][0]["context"]) for d in data}
    eligible = [d for d in data if len(chunked[d["title"]]) >= MIN_CHUNKS]
    contracts = random.Random(SEED).sample(eligible, N_CONTRACTS)

    corpus, candidates = [], []
    for ci, doc in enumerate(contracts):
        cid = f"c{ci:02d}"
        para = doc["paragraphs"][0]
        context = para["context"]
        norm_context, o2n = normalize_with_map(context)
        chunks = chunked[doc["title"]]
        spans = locate_chunks(chunks, norm_context)

        for k, (c, (s, e)) in enumerate(zip(chunks, spans)):
            corpus.append({
                "chunk_id": f"{cid}-{k:04d}",
                "contract_id": cid,
                "contract": doc["title"],
                "section": c["section"],
                "clause": c["clause"],
                "subclause": c["subclause"],
                "text": c["text"],
            })

        for qa in para["qas"]:
            if not qa["answers"]:
                continue
            category, query = query_from_question(qa["question"])
            if category in SKIP_CATEGORIES:
                continue
            rel = set()
            for ans in qa["answers"]:
                a0 = o2n[ans["answer_start"]]
                a1 = o2n[ans["answer_start"] + len(ans["text"])]
                need = min(0.5 * max(a1 - a0, 1), 200)
                for k, (s, e) in enumerate(spans):
                    if min(e, a1) - max(s, a0) >= need:
                        rel.add(f"{cid}-{k:04d}")
            if not rel:
                continue
            candidates.append({
                "contract_id": cid,
                "category": category,
                "query": query,
                "relevant": sorted(rel),
                "answers": [norm(a["text"])[:300] for a in qa["answers"]],
            })

    queries = random.Random(SEED).sample(candidates, min(N_QUERIES, len(candidates)))
    queries.sort(key=lambda q: (q["contract_id"], q["category"]))
    for i, q in enumerate(queries):
        q["query_id"] = f"q{i:03d}"

    OUT_DIR.mkdir(exist_ok=True)
    with open(OUT_DIR / "corpus.jsonl", "w", encoding="utf-8") as f:
        for c in corpus:
            f.write(json.dumps(c, ensure_ascii=False) + "\n")
    with open(OUT_DIR / "eval_set.jsonl", "w", encoding="utf-8") as f:
        for q in queries:
            f.write(json.dumps({"query_id": q.pop("query_id"), **q}, ensure_ascii=False) + "\n")

    print(f"eligible contracts: {len(eligible)}/{len(data)}  contracts: {len(contracts)}  chunks: {len(corpus)}  "
          f"candidate pairs: {len(candidates)}  queries written: {len(queries)}")


if __name__ == "__main__":
    main()
