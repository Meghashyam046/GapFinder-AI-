"""Strictly grounded RAG service for explaining study topics with citations."""

from typing import List, Optional

from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from backend.models.topic import Topic
from backend.rag.generator import grounded_generator, resolve_citations
from backend.rag.retriever import strict_retriever
from backend.schemas.explain import ExplainRequest, ExplainResponse
from backend.utils.exceptions import ResourceNotFoundError


class _GroundedExplanationPayload(BaseModel):
    answer: str
    key_takeaways: List[str] = Field(default_factory=list)
    cited_chunk_ids: List[int] = Field(default_factory=list, min_length=1)


class ExplainService:
    """Provides strictly document-grounded topic explanations with mandatory citations."""

    def explain_topic(
        self,
        db: Session,
        user_id: int,
        payload: ExplainRequest,
    ) -> ExplainResponse:
        """Retrieve relevant study chunks and generate a citation-backed explanation."""
        topic_name: Optional[str] = None
        search_query = payload.question.strip()

        if payload.topic_id is not None:
            topic = (
                db.query(Topic)
                .filter(Topic.id == payload.topic_id, Topic.user_id == user_id)
                .first()
            )
            if topic is None:
                raise ResourceNotFoundError("Selected topic was not found.")
            topic_name = topic.name
            search_query = f"{topic.name}: {search_query}"

        retrieved_chunks = strict_retriever.retrieve(
            db=db,
            user_id=user_id,
            query=search_query,
            document_id=payload.document_id,
            topic_id=payload.topic_id,
            require_non_empty=True,
        )

        history_lines = [
            f"{turn.role.upper()}: {turn.content.strip()}"
            for turn in payload.history[-6:]
        ]
        history_block = (
            "CONVERSATION CONTEXT:\n" + "\n".join(history_lines) + "\n\n"
            if history_lines
            else ""
        )

        prompt = (
            f"{history_block}"
            f"STUDENT QUESTION: {payload.question.strip()}\n\n"
            "Instructions:\n"
            "1. Explain the concept clearly like a diagnostic tutor using ONLY the retrieved chunks.\n"
            "2. Cite supporting sources inline (e.g., [filename, p. X]) and list their integer CHUNK_IDs in 'cited_chunk_ids'.\n"
            "3. Provide 2 to 4 concise 'key_takeaways' directly grounded in the text.\n"
            "4. If part of the question is not covered in the retrieved chunks, explicitly state that gap."
        )

        generated = grounded_generator.generate_structured(
            chunks=retrieved_chunks,
            prompt=prompt,
            response_schema=_GroundedExplanationPayload,
        )

        citations = resolve_citations(generated.cited_chunk_ids, retrieved_chunks)

        return ExplainResponse(
            answer=generated.answer.strip(),
            key_takeaways=[item.strip() for item in generated.key_takeaways if item.strip()],
            citations=citations,
            retrieved_chunk_count=len(retrieved_chunks),
            topic_name=topic_name,
        )


explain_service = ExplainService()
