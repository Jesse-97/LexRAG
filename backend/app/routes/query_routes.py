from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from app.services.retrieval_service import search_detailed

router = APIRouter()

class QueryRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=1000)

@router.post("/query")
def query_documents(request: QueryRequest):
    question = request.question.strip()
    if not question:
        raise HTTPException(status_code=400, detail="Question is empty")
    result = search_detailed(question, synthesize=True)
    return {"query": question, **result}
