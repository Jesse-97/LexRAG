"""Retrieval eval for LexRAG: BM25 vs BGE+FAISS vs BGE+FAISS+MiniLM rerank.

  python eval/run_eval.py                      # all systems, both scopes
  python eval/run_eval.py --systems bm25       # BM25 only (no model downloads)
  python eval/run_eval.py --update-md          # also rewrite the table in RESULTS.md

Scopes:
  contract  each query searches only the chunks of the contract it is about
            (the "upload a contract, ask about it" case)
  global    each query searches all chunks of all 20 contracts; only chunks
            from the target contract count as relevant, so this is strict

Writes eval/results.json and prints a markdown table.
"""

import argparse
import hashlib
import json
import math
import os
import platform
import re
import sys
import time
from collections import defaultdict
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "backend"))

KS = (1, 5, 10)
CACHE = HERE / ".cache"


def load_jsonl(path):
    with open(path, encoding="utf-8") as f:
        return [json.loads(line) for line in f]


def tokenize(text):
    return re.findall(r"\w+", text.lower())


# ---------------------------------------------------------------- metrics

def score_ranking(ranked_ids, relevant):
    rel = set(relevant)
    out = {}
    for k in KS:
        out[f"R@{k}"] = len(rel.intersection(ranked_ids[:k])) / len(rel)
    rr = 0.0
    for i, cid in enumerate(ranked_ids[:10]):
        if cid in rel:
            rr = 1.0 / (i + 1)
            break
    out["MRR@10"] = rr
    dcg = sum(1.0 / math.log2(i + 2) for i, cid in enumerate(ranked_ids[:10]) if cid in rel)
    idcg = sum(1.0 / math.log2(i + 2) for i in range(min(len(rel), 10)))
    out["nDCG@10"] = dcg / idcg
    return out


# ---------------------------------------------------------------- systems

class BM25System:
    name = "BM25 (rank_bm25)"

    def __init__(self, pools):
        from rank_bm25 import BM25Okapi
        self.pools = pools
        self.index = {p: BM25Okapi([tokenize(c["text"]) for c in chunks])
                      for p, chunks in pools.items()}

    def retrieve(self, query, pool, k):
        scores = self.index[pool].get_scores(tokenize(query))
        top = np.argsort(-scores)[:k]
        return [(self.pools[pool][i]["chunk_id"], float(scores[i])) for i in top]


def _backend_tag():
    from app.config import MODEL_BACKEND
    return "" if MODEL_BACKEND == "torch" else f" [{MODEL_BACKEND}]"


class DenseSystem:
    def __init__(self, pools, corpus):
        import faiss
        from app.config import EMBED_MODEL
        from app.models.embedding_model import embedding_model
        short = EMBED_MODEL.split("/")[-1].replace("-en-v1.5", "").replace("bge-", "BGE-")
        self.name = f"{short} + FAISS{_backend_tag()}"
        self.cache_tag = EMBED_MODEL.split("/")[-1] + _backend_tag().replace(" [", "-").rstrip("]")
        self.embedder = embedding_model
        self.pools = pools
        emb = self._embed_corpus(corpus)
        row = {c["chunk_id"]: i for i, c in enumerate(corpus)}
        self.index = {}
        for p, chunks in pools.items():
            vecs = emb[[row[c["chunk_id"]] for c in chunks]]
            idx = faiss.IndexFlatIP(vecs.shape[1])
            idx.add(vecs)
            self.index[p] = idx

    def _embed_corpus(self, corpus):
        # Same as embed_chunk() (no prefix, normalized), just batched.
        h = hashlib.sha1("".join(c["text"] for c in corpus).encode()).hexdigest()[:12]
        path = CACHE / f"{self.cache_tag}-{h}.npy"
        if path.exists():
            return np.load(path)
        t0 = time.perf_counter()
        emb = np.asarray(self.embedder.embed_chunks([c["text"] for c in corpus]), dtype="float32")
        print(f"embedded {len(corpus)} chunks in {time.perf_counter() - t0:.1f}s")
        CACHE.mkdir(exist_ok=True)
        np.save(path, emb)
        return emb

    def retrieve(self, query, pool, k):
        q = self.embedder.embed_query(query).astype("float32").reshape(1, -1)
        k = min(k, self.index[pool].ntotal)
        scores, ids = self.index[pool].search(q, k)
        return [(self.pools[pool][i]["chunk_id"], float(s)) for s, i in zip(scores[0], ids[0])]


class RerankSystem:
    def __init__(self, dense, depth):
        from app.models.reranker_model import reranker_model
        self.dense = dense
        self.reranker = reranker_model
        self.depth = depth
        self.text = {c["chunk_id"]: c["text"] for chunks in dense.pools.values() for c in chunks}
        self.name = f"BGE + FAISS top-{depth} -> MiniLM rerank{_backend_tag()}"

    def retrieve(self, query, pool, k):
        cands = self.dense.retrieve(query, pool, self.depth)
        scores = self.reranker.score(query, [self.text[cid] for cid, _ in cands])
        ranked = sorted(zip([cid for cid, _ in cands], scores), key=lambda x: x[1], reverse=True)
        return [(cid, float(s)) for cid, s in ranked[:k]]


# ---------------------------------------------------------------- runner

def evaluate(system, queries, scope):
    totals = defaultdict(float)
    latencies = []
    per_query = []
    for q in queries:
        pool = q["contract_id"] if scope == "contract" else "all"
        t0 = time.perf_counter()
        ranked = system.retrieve(q["query"], pool, 10)
        latencies.append((time.perf_counter() - t0) * 1000)
        m = score_ranking([cid for cid, _ in ranked], q["relevant"])
        for key, v in m.items():
            totals[key] += v
        per_query.append({"query_id": q["query_id"], **m})
    n = len(queries)
    metrics = {key: v / n for key, v in totals.items()}
    metrics["latency_ms_mean"] = float(np.mean(latencies))
    metrics["latency_ms_p50"] = float(np.median(latencies))
    return metrics, per_query


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--systems", nargs="+", default=["bm25", "dense", "rerank"],
                    choices=["bm25", "dense", "rerank"])
    ap.add_argument("--scopes", nargs="+", default=["contract", "global"],
                    choices=["contract", "global"])
    ap.add_argument("--rerank-depth", type=int, default=30)
    ap.add_argument("--update-md", action="store_true",
                    help="rewrite the results table in eval/RESULTS.md")
    args = ap.parse_args()

    corpus = load_jsonl(HERE / "data" / "corpus.jsonl")
    queries = load_jsonl(HERE / "data" / "eval_set.jsonl")
    pools = defaultdict(list)
    for c in corpus:
        pools[c["contract_id"]].append(c)
    pools["all"] = list(corpus)
    pools = dict(pools)

    systems = {}
    if "bm25" in args.systems:
        systems["bm25"] = BM25System(pools)
    if "dense" in args.systems or "rerank" in args.systems:
        dense = DenseSystem(pools, corpus)
        if "dense" in args.systems:
            systems["dense"] = dense
        if "rerank" in args.systems:
            systems["rerank"] = RerankSystem(dense, args.rerank_depth)

    # warm-up so first-call model init isn't counted as query latency
    for s in systems.values():
        s.retrieve(queries[0]["query"], queries[0]["contract_id"], 10)

    results = {
        "n_queries": len(queries),
        "n_chunks": len(corpus),
        "n_contracts": len(pools) - 1,
        "machine": f"{platform.machine()}, {platform.system()}, python {platform.python_version()}",
        "runs": [],
    }
    for scope in args.scopes:
        for key, s in systems.items():
            metrics, per_query = evaluate(s, queries, scope)
            results["runs"].append({"system": s.name, "scope": scope, **metrics,
                                    "per_query": per_query})

    results["cpu_count"] = os.cpu_count()
    with open(HERE / "results.json", "w") as f:
        json.dump(results, f, indent=1)

    table = ["| Scope | System | R@1 | R@5 | R@10 | MRR@10 | nDCG@10 | Latency (ms/query) |",
             "|---|---|---|---|---|---|---|---|"]
    for r in results["runs"]:
        table.append(f"| {r['scope']} | {r['system']} | {r['R@1']:.3f} | {r['R@5']:.3f} "
                     f"| {r['R@10']:.3f} | {r['MRR@10']:.3f} | {r['nDCG@10']:.3f} "
                     f"| {r['latency_ms_mean']:.1f} |")
    table = "\n".join(table)

    if args.update_md:
        md_path = HERE / "RESULTS.md"
        md = md_path.read_text(encoding="utf-8")
        start, end = "<!-- results:start -->", "<!-- results:end -->"
        head, rest = md.split(start, 1)
        _, tail = rest.split(end, 1)
        note = (f"_{len(queries)} queries, {len(corpus)} chunks, {results['n_contracts']} contracts. "
                f"Latency is mean wall-clock per query on {results['cpu_count']} CPU cores "
                f"({results['machine']}), index build and chunk embedding excluded._")
        md_path.write_text(f"{head}{start}\n{table}\n\n{note}\n{end}{tail}", encoding="utf-8")

    print(f"\n{len(queries)} queries, {len(corpus)} chunks, {results['n_contracts']} contracts, "
          f"{results['cpu_count']} CPUs\n")
    print(table)


if __name__ == "__main__":
    main()
