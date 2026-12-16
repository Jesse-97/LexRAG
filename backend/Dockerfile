# MODEL_BACKEND=torch (default): sentence-transformers + CPU-only PyTorch, ~2 GB RAM.
# MODEL_BACKEND=onnx: fastembed + ONNX Runtime, no torch, fits a 512 MB-1 GB instance.
#   docker build --build-arg MODEL_BACKEND=onnx -t lexrag-backend:onnx .
# EMBED_MODEL picks the BGE size baked in (bge-small-en-v1.5 for 512 MB hosts).
FROM python:3.12-slim

ARG MODEL_BACKEND=torch
ENV MODEL_BACKEND=${MODEL_BACKEND} \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    HF_HOME=/app/.cache/huggingface \
    FASTEMBED_CACHE_PATH=/app/.cache/fastembed \
    TIKTOKEN_CACHE_DIR=/app/.cache/tiktoken \
    OMP_NUM_THREADS=2

WORKDIR /app

COPY requirements-base.txt requirements-torch.txt requirements-onnx.txt ./
RUN if [ "$MODEL_BACKEND" = "torch" ]; then \
      pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu torch==2.12.0; \
    fi \
 && pip install --no-cache-dir -r requirements-${MODEL_BACKEND}.txt \
 && useradd -m appuser && chown appuser /app

USER appuser

ARG EMBED_MODEL=BAAI/bge-base-en-v1.5
ENV EMBED_MODEL=${EMBED_MODEL}

# Bake the models into the image so cold starts don't download them.
COPY app/__init__.py app/config.py ./app/
COPY app/models ./app/models
RUN python -c "from app.models.embedding_model import embedding_model; \
from app.models.reranker_model import reranker_model; \
import tiktoken; tiktoken.get_encoding('cl100k_base')" \
 && find /app/.cache -name '*.lock' -delete

COPY app ./app
COPY scripts ./scripts

# Models are baked in; never reach out to the Hub at runtime.
ENV HF_HUB_OFFLINE=1 \
    TRANSFORMERS_OFFLINE=1 \
    PORT=8080
EXPOSE 8080
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT} --workers 1"]
