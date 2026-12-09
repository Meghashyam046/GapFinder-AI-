"""Gemini embedding service for document chunks and retrieval queries."""

from typing import List

from backend.utils.exceptions import ValidationError
from backend.utils.gemini_client import gemini_client


class GeminiEmbedder:
    """Generates vector embeddings via gemini-embedding-2."""

    def embed_documents(self, texts: List[str]) -> List[List[float]]:
        """Embed document chunk passages for ChromaDB indexing."""
        cleaned = [t.strip() for t in texts if t and t.strip()]
        if not cleaned:
            return []
        return gemini_client.embed_texts(cleaned, task_type="RETRIEVAL_DOCUMENT")

    def embed_query(self, query: str) -> List[float]:
        """Embed a student query or topic probe for vector similarity search."""
        cleaned = (query or "").strip()
        if not cleaned:
            raise ValidationError("Search query cannot be empty.")
        vectors = gemini_client.embed_texts([cleaned], task_type="RETRIEVAL_QUERY")
        if not vectors:
            raise ValidationError("Failed to generate query embedding.")
        return vectors[0]


gemini_embedder = GeminiEmbedder()
