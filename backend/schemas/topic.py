"""Pydantic schemas for syllabus topic mapping and past-paper frequency."""

from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, Field


class TopicGenerateRequest(BaseModel):
    """Optional parameters for rebuilding the student's topic map."""

    document_ids: Optional[List[int]] = Field(
        default=None,
        description="Optional subset of document IDs to analyze; defaults to all indexed documents.",
    )
    force_rebuild: bool = Field(
        default=True,
        description="Whether to replace existing extracted topics for a clean syllabus hierarchy.",
    )


class TopicCitationOut(BaseModel):
    """Supporting chunk snippet linked to a topic."""

    chunk_id: int
    filename: str
    page_number: int
    document_type: str
    excerpt: str


class SubtopicOut(BaseModel):
    """Serialized subtopic leaf node."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    parent_topic_id: Optional[int] = None
    name: str
    description: Optional[str] = None
    past_paper_frequency: int
    exam_weightage: float
    source_document_ids: List[int] = []
    chunk_count: int = 0
    created_at: datetime


class TopicNodeOut(BaseModel):
    """Serialized top-level syllabus topic with nested subtopics."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    parent_topic_id: Optional[int] = None
    name: str
    description: Optional[str] = None
    past_paper_frequency: int
    exam_weightage: float
    source_document_ids: List[int] = []
    chunk_count: int = 0
    subtopics: List[SubtopicOut] = []
    created_at: datetime


class TopicMapResponse(BaseModel):
    """Complete syllabus hierarchy and exam-weightage map."""

    topics: List[TopicNodeOut]
    total_topics: int
    total_subtopics: int
    past_papers_analyzed: int


class TopicDetailResponse(BaseModel):
    """Detailed view of a topic with supporting document passages."""

    topic: TopicNodeOut
    supporting_passages: List[TopicCitationOut]
