"""Strict document-grounded retriever enforcing zero-hallucination RAG gating."""

from dataclasses import dataclass
from typing import List, Optional

from sqlalchemy.orm import Session

from backend.config import get_settings
from backend.embeddings.gemini_embedder import gemini_embedder
from backend.models.document import DocumentChunk
from backend.rag.vector_store import vector_store
from backend.schemas.quiz import CitationSchema
from backend.utils.exceptions import InsufficientContextError


@dataclass(frozen=True)
class RetrievedChunk:
    """Hydrated chunk with similarity score and citation metadata."""

    chunk_id: int
    chroma_id: str
    document_id: int
    filename: str
    page_number: int
    document_type: str
    topic_name: Optional[str]
    subtopic_name: Optional[str]
    content: str
    similarity: float

    def to_citation(self, max_excerpt_chars: int = 220) -> CitationSchema:
        """Convert this retrieved chunk into a structured API citation."""
        excerpt = self.content.strip().replace("\n", " ")
        if len(excerpt) > max_excerpt_chars:
            excerpt = excerpt[: max_excerpt_chars - 3].rstrip() + "..."
        return CitationSchema(
            chunk_id=self.chunk_id,
            filename=self.filename,
            page_number=self.page_number,
            document_type=self.document_type,
            excerpt=excerpt,
        )


class StrictRetriever:
    """Performs semantic retrieval strictly over a student's uploaded materials."""

    def retrieve(
        self,
        db: Session,
        user_id: int,
        query: str,
        top_k: Optional[int] = None,
        document_id: Optional[int] = None,
        topic_id: Optional[int] = None,
        document_type: Optional[str] = None,
        min_similarity: Optional[float] = None,
        require_non_empty: bool = True,
    ) -> List[RetrievedChunk]:
        """Retrieve top relevant chunks for a query; block generation if none qualify."""
        settings = get_settings()
        effective_k = top_k or settings.rag_top_k
        threshold = settings.rag_min_similarity if min_similarity is None else min_similarity

        # Ensure the student actually has indexed chunks in SQLite before embedding.
        chunk_query = db.query(DocumentChunk).filter(DocumentChunk.user_id == user_id)
        if document_id is not None:
            chunk_query = chunk_query.filter(DocumentChunk.document_id == document_id)
        if chunk_query.count() == 0:
            if require_non_empty:
                raise InsufficientContextError(
                    "You have not uploaded any indexed study materials yet. "
                    "Upload a syllabus, notes, textbook, or past paper first."
                )
            return []

        query_vector = gemini_embedder.embed_query(query)
        hits = vector_store.query_chunks(
            query_embedding=query_vector,
            user_id=user_id,
            top_k=effective_k,
            document_id=document_id,
            topic_id=topic_id,
            document_type=document_type,
        )

        # If a narrow topic_id metadata filter has not been tagged on vectors yet,
        # re-query across all user documents using the topic query string.
        if not hits and topic_id is not None:
            hits = vector_store.query_chunks(
                query_embedding=query_vector,
                user_id=user_id,
                top_k=effective_k,
                document_id=document_id,
                document_type=document_type,
            )

        filtered_hits = [h for h in hits if h.similarity >= threshold]
        if not filtered_hits:
            if require_non_empty:
                raise InsufficientContextError()
            return []

        chroma_ids = [h.chroma_id for h in filtered_hits]
        db_chunks = (
            db.query(DocumentChunk)
            .filter(
                DocumentChunk.user_id == user_id,
                DocumentChunk.chroma_id.in_(chroma_ids),
            )
            .all()
        )
        chunk_by_chroma_id = {c.chroma_id: c for c in db_chunks}

        retrieved: List[RetrievedChunk] = []
        for hit in filtered_hits:
            db_chunk = chunk_by_chroma_id.get(hit.chroma_id)
            if db_chunk is None:
                continue
            retrieved.append(
                RetrievedChunk(
                    chunk_id=db_chunk.id,
                    chroma_id=db_chunk.chroma_id,
                    document_id=db_chunk.document_id,
                    filename=db_chunk.filename,
                    page_number=db_chunk.page_number,
                    document_type=db_chunk.document_type,
                    topic_name=db_chunk.topic_name,
                    subtopic_name=db_chunk.subtopic_name,
                    content=db_chunk.content,
                    similarity=hit.similarity,
                )
            )

        if not retrieved and require_non_empty:
            raise InsufficientContextError()
        return retrieved


strict_retriever = StrictRetriever()
