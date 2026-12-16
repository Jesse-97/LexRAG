"""Token-based chunking shared by ingestion and the offline eval.

Kept free of model / database imports so it can be used without loading
BGE or connecting to MongoDB.
"""

import tiktoken
from langchain_text_splitters import RecursiveCharacterTextSplitter

CHUNK_SIZE = 300
CHUNK_OVERLAP = 50

tokenizer = tiktoken.get_encoding("cl100k_base")


def token_length(text: str) -> int:
    return len(tokenizer.encode(text))


splitter = RecursiveCharacterTextSplitter(
    chunk_size=CHUNK_SIZE,
    chunk_overlap=CHUNK_OVERLAP,
    length_function=token_length,
    separators=["\n\n", "\n", ". ", " ", ""]
)


def chunk_blocks(blocks: list[dict]) -> list[dict]:
    # Chunk each hierarchy block separately so a chunk never straddles two
    # sections, and propagate the block's hierarchy tags onto every chunk.
    all_chunks = []
    for block in blocks:
        text_chunks = splitter.split_text(block["text"])
        for chunk_text in text_chunks:
            all_chunks.append({
                "text": chunk_text,
                "page": block["page"],
                "section": block["section"],
                "clause": block["clause"],
                "subclause": block["subclause"],
            })
    return all_chunks
