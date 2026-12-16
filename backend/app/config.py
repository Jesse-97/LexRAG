from dotenv import load_dotenv
import os

load_dotenv()

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")

# Synthesis provider:
#   ollama  - local Ollama (default, same as before)
#   openai  - any OpenAI-compatible chat API (Groq, OpenRouter, Together, ...)
#   none    - retrieval only, no LLM call (cheapest demo mode)
LLM_PROVIDER = os.getenv("LLM_PROVIDER", "ollama").lower()

OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434/api/generate")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "qwen2.5:1.5b")

LLM_BASE_URL = os.getenv("LLM_BASE_URL", "https://api.groq.com/openai/v1")
LLM_API_KEY = os.getenv("LLM_API_KEY")
LLM_MODEL = os.getenv("LLM_MODEL", "llama-3.1-8b-instant")
LLM_TIMEOUT = float(os.getenv("LLM_TIMEOUT", "60"))

# Model runtime:
#   torch - sentence-transformers + PyTorch (default, what the eval numbers use)
#   onnx  - fastembed + ONNX Runtime, no torch. Same model families, int8
#           BGE weights, roughly a third of the RAM. For small free hosts.
# Chunks must be embedded and queried with the same backend and model, so
# reseed the database after changing either.
MODEL_BACKEND = os.getenv("MODEL_BACKEND", "torch").lower()
EMBED_MODEL = os.getenv("EMBED_MODEL", "BAAI/bge-base-en-v1.5")
RERANK_MODEL = os.getenv("RERANK_MODEL", "cross-encoder/ms-marco-MiniLM-L-6-v2")
# ONNX Runtime threads (0 = library default). Keep low on shared vCPUs.
MODEL_THREADS = int(os.getenv("MODEL_THREADS", "0")) or None

# Comma-separated list of allowed frontend origins.
CORS_ORIGINS = [
    o.strip()
    for o in os.getenv(
        "CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,https://lexrag.greeman.in",
    ).split(",")
    if o.strip()
]

# Set to "false" on a public demo so visitors can only query the seeded docs.
ALLOW_UPLOADS = os.getenv("ALLOW_UPLOADS", "true").lower() == "true"
MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "15"))
