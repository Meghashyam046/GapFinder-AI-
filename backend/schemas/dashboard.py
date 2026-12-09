"""Pydantic schemas for Dashboard analytics and longitudinal progress tracking."""

from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel

from backend.schemas.quiz import QuizAttemptSummaryOut


class DashboardKpis(BaseModel):
    """Top-level clinical study KPIs."""

    average_score_pct: float
    total_quizzes: int
    total_documents: int
    total_topics: int
    weak_topics_count: int
    medium_topics_count: int
    strong_topics_count: int
    revision_completion_pct: float
    total_study_minutes: int


class TopicAccuracyPoint(BaseModel):
    """Per-topic accuracy entry for Recharts bar/radar visualizations."""

    topic_id: Optional[int] = None
    topic_name: str
    accuracy: float
    status: str
    exam_weightage: float
    priority_score: float


class ImprovementPoint(BaseModel):
    """Time-series progress point for Recharts improvement graphs."""

    date_label: str
    recorded_at: datetime
    accuracy: float
    study_minutes: int
    revision_completion_pct: float
    topic_name: Optional[str] = None


class DashboardOverviewResponse(BaseModel):
    """Unified Dashboard overview payload."""

    kpis: DashboardKpis
    topic_accuracies: List[TopicAccuracyPoint]
    improvement_series: List[ImprovementPoint]
    recent_quizzes: List[QuizAttemptSummaryOut]
    latest_gap_report_id: Optional[int] = None
    active_revision_plan_id: Optional[int] = None


class ProgressHistoryResponse(BaseModel):
    """Longitudinal progress history series."""

    history: List[ImprovementPoint]
    total_study_minutes: int
    average_accuracy: float
