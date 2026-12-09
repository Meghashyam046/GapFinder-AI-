"""Pydantic schemas for personalized exam-weighted revision schedules."""

from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, Field


class RevisionPlanGenerateRequest(BaseModel):
    """Input budget to generate a prioritized revision schedule."""

    days_remaining: int = Field(..., ge=1, le=180)
    hours_per_day: float = Field(..., ge=0.5, le=16.0)
    gap_report_id: Optional[int] = Field(
        default=None,
        description="Optional Gap Report ID; defaults to the student's latest Gap Report.",
    )


class RevisionTaskItem(BaseModel):
    """Single prioritized study task inside the daily schedule."""

    task_id: str
    day: int
    topic_id: Optional[int] = None
    topic_name: str
    gap_status: str
    priority_score: float
    allocated_hours: float
    focus_mode: str
    checklist: List[str] = []
    completed: bool = False


class RevisionTaskToggleRequest(BaseModel):
    """Payload to mark a revision task complete or incomplete."""

    completed: bool
    study_minutes: Optional[int] = Field(default=None, ge=0, le=600)


class RevisionPlanOut(BaseModel):
    """Serialized active or generated revision schedule."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    gap_report_id: Optional[int] = None
    days_remaining: int
    hours_per_day: float
    total_hours: float
    schedule: List[RevisionTaskItem]
    completion_pct: float
    is_active: bool
    created_at: datetime
    updated_at: datetime
