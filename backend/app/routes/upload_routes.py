import os
import shutil
import tempfile

from fastapi import APIRouter, UploadFile, File, HTTPException
from app.config import ALLOW_UPLOADS, MAX_UPLOAD_MB
from app.services.ingestion_service import ingest_document
from app.services.retrieval_service import invalidate_index

router = APIRouter()

@router.post("/upload")
def upload_document(file: UploadFile = File(...)):
    if not ALLOW_UPLOADS:
        raise HTTPException(status_code=403, detail="Uploads are disabled on this demo")

    filename = os.path.basename(file.filename or "")
    file_ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""

    if file_ext not in ["pdf", "docx"]:
        raise HTTPException(status_code=400, detail="Only PDF and DOCX files are supported")

    fd, temp_path = tempfile.mkstemp(suffix=f".{file_ext}")
    try:
        with os.fdopen(fd, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)

        if os.path.getsize(temp_path) > MAX_UPLOAD_MB * 1024 * 1024:
            raise HTTPException(status_code=413, detail=f"File is larger than {MAX_UPLOAD_MB} MB")

        result = ingest_document(temp_path, filename, file_ext)
        invalidate_index()
        return result

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

    finally:
        if os.path.exists(temp_path):
            os.remove(temp_path)
