from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.config import CORS_ORIGINS, LLM_PROVIDER, ALLOW_UPLOADS, MODEL_BACKEND, EMBED_MODEL
from app.routes import upload_routes, query_routes

app = FastAPI(title="LexRAG", description="Legal Document Intelligence System")

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

app.include_router(upload_routes.router, prefix="/api")
app.include_router(query_routes.router, prefix="/api")

@app.get("/")
def root():
    return {"status": "LexRAG backend running"}


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "llm_provider": LLM_PROVIDER,
        "uploads_enabled": ALLOW_UPLOADS,
        "model_backend": MODEL_BACKEND,
        "embed_model": EMBED_MODEL,
    }
