"""Pydantic schemas for grounded RAG topic explanations."""

from typing import List, Literal, Optional

from pydantic import BaseModel, Field

from backend.schemas.quiz import CitationSchema


class ExplainTurn(BaseModel):
    """Prior turn in an Explain Topic study conversation."""

    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=4000)


class ExplainRequest(BaseModel):
    """Request to explain a concept strictly from uploaded study materials."""

    question: str = Field(..., min_length=2, max_length=2000)
    topic_id: Optional[int] = Field(
        default=None,
        description="Optional topic filter for targeted chunk retrieval.",
    )
    document_id: Optional[int] = Field(
        default=None,
        description="Optional document filter for targeted chunk retrieval.",
    )
    history: List[ExplainTurn] = Field(default_factory=list, max_length=10)


class ExplainResponse(BaseModel):
    """Strictly grounded explanation with mandatory source citations."""

    answer: str
    key_takeaways: List[str] = []
    citations: List[CitationSchema]
    retrieved_chunk_count: int
    topic_name: Optional[str] = None
