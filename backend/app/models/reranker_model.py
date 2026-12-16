import os

import numpy as np

from app.config import MODEL_BACKEND, MODEL_THREADS, RERANK_MODEL

# fastembed hosts the same cross-encoders under their ONNX export names.
ONNX_NAMES = {
    "cross-encoder/ms-marco-MiniLM-L-6-v2": "Xenova/ms-marco-MiniLM-L-6-v2",
    "cross-encoder/ms-marco-MiniLM-L-12-v2": "Xenova/ms-marco-MiniLM-L-12-v2",
}


class RerankerModel:
    _instance = None

    def __new__(cls):
        if cls._instance is None:
            cls._instance = super().__new__(cls)
            print(f"Loading {RERANK_MODEL} ({MODEL_BACKEND})... (this happens only once)")
            if MODEL_BACKEND == "onnx":
                from fastembed.rerank.cross_encoder import TextCrossEncoder
                cls._instance.model = TextCrossEncoder(
                    ONNX_NAMES.get(RERANK_MODEL, RERANK_MODEL),
                    threads=MODEL_THREADS,
                    local_files_only=os.getenv("HF_HUB_OFFLINE") == "1",
                )
            else:
                from sentence_transformers import CrossEncoder
                cls._instance.model = CrossEncoder(RERANK_MODEL)
        return cls._instance

    def score(self, query: str, passages: list[str]):
        # Raw logits from both backends (RELEVANCE_THRESHOLD is on this scale)
        if MODEL_BACKEND == "onnx":
            return np.array(list(self.model.rerank(query, passages)), dtype="float32")
        pairs = [[query, passage] for passage in passages]
        return self.model.predict(pairs)


reranker_model = RerankerModel()
