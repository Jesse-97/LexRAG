import os

import numpy as np

from app.config import EMBED_MODEL, MODEL_BACKEND, MODEL_THREADS

QUERY_PREFIX = "Represent this sentence for searching relevant passages: "


class EmbeddingModel:
    _instance = None

    def __new__(cls):
        if cls._instance is None:
            cls._instance = super().__new__(cls)
            print(f"Loading {EMBED_MODEL} ({MODEL_BACKEND})... (this happens only once)")
            if MODEL_BACKEND == "onnx":
                from fastembed import TextEmbedding
                cls._instance.model = TextEmbedding(
                    EMBED_MODEL,
                    threads=MODEL_THREADS,
                    local_files_only=os.getenv("HF_HUB_OFFLINE") == "1",
                )
            else:
                from sentence_transformers import SentenceTransformer
                cls._instance.model = SentenceTransformer(EMBED_MODEL)
        return cls._instance

    def embed_chunks(self, texts: list[str], batch_size: int = 32):
        # Normalized embeddings, no prefix (passages)
        if MODEL_BACKEND == "onnx":
            return np.array(list(self.model.embed(texts, batch_size=batch_size)), dtype="float32")
        return self.model.encode(texts, normalize_embeddings=True, batch_size=batch_size)

    def embed_chunk(self, text: str):
        # Document chunks get embedded directly ie no prefixing
        return self.embed_chunks([text])[0]

    def embed_query(self, text: str):
        # User queries chunks get prefixed
        return self.embed_chunks([QUERY_PREFIX + text])[0]


embedding_model = EmbeddingModel()
