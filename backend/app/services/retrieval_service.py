import threading
import time

import faiss
import numpy as np
from app.db import chunks_collection
from app.models.embedding_model import embedding_model
from app.models.reranker_model import reranker_model
from app.services import synthesis_service
from app.services import extraction_service

# The FAISS index is cached in memory and rebuilt only when the chunk count
# changes (i.e. after an upload), instead of reloading every embedding from
# MongoDB on each query.
_index_lock = threading.Lock()
_cached = {"count": None, "index": None, "chunks": []}


def build_faiss_index():
    all_chunks = list(chunks_collection.find({}))

    if not all_chunks:
        return None, []

    embeddings = np.array(
        [chunk["embedding"] for chunk in all_chunks]
    ).astype("float32")

    dimension = embeddings.shape[1]  
    index = faiss.IndexFlatIP(dimension)
    index.add(embeddings)

    return index, all_chunks


def get_index():
    count = chunks_collection.count_documents({})
    with _index_lock:
        if _cached["count"] != count:
            index, chunks = build_faiss_index()
            _cached.update(count=count, index=index, chunks=chunks)
        return _cached["index"], _cached["chunks"]


def invalidate_index():
    with _index_lock:
        _cached["count"] = None


def _public(chunk, **scores):
    return {
        "text": chunk["text"],
        "filename": chunk["filename"],
        "page": chunk["page"],
        "section": chunk.get("section"),
        "clause": chunk.get("clause"),
        "subclause": chunk.get("subclause"),
        **scores,
    }


def search_detailed(query: str, top_k_retrieve: int = 10, top_k_rerank: int = 3, synthesize: bool = True):
    """Run the full pipeline and return the answer plus the evidence behind it.

    Returns {"response", "sources", "dense_candidates", "timings_ms"} where
    sources are the reranked top chunks and dense_candidates are the FAISS
    results in their original (pre-rerank) order.
    """
    timings = {}
    t0 = time.perf_counter()
    index, all_chunks = get_index()
    if index is None:
        response = synthesis_service.synthesize(query, []) if synthesize else None
        return {"response": response, "sources": [], "dense_candidates": [], "timings_ms": timings}

    # Embedding query WITH prefix
    query_vector = embedding_model.embed_query(query).astype("float32").reshape(1, -1)

    # Cosine similarity search in FAISS
    actual_k = min(top_k_retrieve, index.ntotal)
    similarity_scores, indices = index.search(query_vector, actual_k)
    candidates = [all_chunks[i] for i in indices[0]]
    dense_scores = [float(s) for s in similarity_scores[0]]
    timings["retrieve"] = (time.perf_counter() - t0) * 1000

    # Reranking
    t1 = time.perf_counter()
    passages = [c["text"] for c in candidates]
    rerank_scores = reranker_model.score(query, passages)
    timings["rerank"] = (time.perf_counter() - t1) * 1000

    dense_candidates = [
        _public(c, dense_score=ds, dense_rank=i + 1, relevance_score=float(rs))
        for i, (c, ds, rs) in enumerate(zip(candidates, dense_scores, rerank_scores))
    ]

    # Taking top_k_rerank results
    ranked = sorted(dense_candidates, key=lambda x: x["relevance_score"], reverse=True)
    top_chunks = ranked[:top_k_rerank]

    response = None
    if synthesize:
        t2 = time.perf_counter()
        extracted_chunks = extraction_service.extract(query, top_chunks)
        response = synthesis_service.synthesize(query, extracted_chunks)
        timings["synthesis"] = (time.perf_counter() - t2) * 1000

    timings["total"] = (time.perf_counter() - t0) * 1000
    return {
        "response": response,
        "sources": top_chunks,
        "dense_candidates": dense_candidates,
        "timings_ms": {k: round(v, 1) for k, v in timings.items()},
    }


def search(query: str, top_k_retrieve: int = 10, top_k_rerank: int = 3, synthesize: bool = True):
    result = search_detailed(query, top_k_retrieve, top_k_rerank, synthesize)
    return result["response"] if synthesize else result["sources"]
