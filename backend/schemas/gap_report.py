"""Pydantic schemas for diagnostic Gap Reports."""

from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, ConfigDict

from backend.schemas.quiz import CitationSchema

GapStatus = Literal["weak", "medium", "strong"]


class GapTopicItem(BaseModel):
    """Diagnostic gap entry for a single syllabus topic."""

    topic_id: Optional[int] = None
    topic_name: str
    accuracy: float
    status: GapStatus
    exam_weightage: float
    priority_score: float
    questions_answered: int = 0
    correct_count: int = 0
    reason: str
    citations: List[CitationSchema] = []


class GapReportGenerateRequest(BaseModel):
    """Optional parameters to trigger a Gap Report computation."""

    attempt_id: Optional[int] = None


class GapReportOut(BaseModel):
    """Complete diagnostic Gap Report returned to the client."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    attempt_id: Optional[int] = None
    overall_accuracy: float
    weak_count: int
    medium_count: int
    strong_count: int
    topics_breakdown: List[GapTopicItem]
    summary_recommendation: str
    created_at: datetime


class GapReportListResponse(BaseModel):
    """Historical list of Gap Reports."""

    reports: List[GapReportOut]
    total_count: int
