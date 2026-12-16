"""Ingest every PDF/DOCX in a folder into MongoDB (for seeding a demo).

  cd backend && python scripts/seed.py path/to/contracts/
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.services.ingestion_service import ingest_document  # noqa: E402


def main():
    if len(sys.argv) != 2:
        sys.exit("usage: python scripts/seed.py <folder>")
    files = sorted(p for p in Path(sys.argv[1]).iterdir() if p.suffix.lower() in (".pdf", ".docx"))
    if not files:
        sys.exit("no .pdf or .docx files found")
    for p in files:
        result = ingest_document(str(p), p.name, p.suffix.lower().lstrip("."))
        print(f"{p.name}: {result['chunks_created']} chunks")


if __name__ == "__main__":
    main()
