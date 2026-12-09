"""RevisionPlan and ProgressHistory ORM models."""

from datetime import datetime
from typing import TYPE_CHECKING, Any, Dict, List, Optional

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Integer
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.database.base import Base, TimestampMixin, utc_now

if TYPE_CHECKING:
    from backend.models.gap_report import GapReport
    from backend.models.quiz import QuizAttempt
    from backend.models.topic import Topic
    from backend.models.user import User


class RevisionPlan(Base, TimestampMixin):
    """Represents a personalized exam-weighted revision schedule."""

    __tablename__ = "revision_plans"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    gap_report_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey("gap_reports.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    days_remaining: Mapped[int] = mapped_column(Integer, nullable=False)
    hours_per_day: Mapped[float] = mapped_column(Float, nullable=False)
    total_hours: Mapped[float] = mapped_column(Float, nullable=False)

    # List of daily task items:
    # {task_id, day, topic_id, topic_name, priority_score, allocated_hours, focus_mode, checklist, completed}
    schedule_json: Mapped[List[Dict[str, Any]]] = mapped_column(
        JSON,
        default=list,
        nullable=False,
    )
    completion_pct: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="revision_plans")
    gap_report: Mapped[Optional["GapReport"]] = relationship(
        "GapReport",
        back_populates="revision_plans",
    )


class ProgressHistory(Base, TimestampMixin):
    """Time-series progress snapshots tracking accuracy, study time, and completion."""

    __tablename__ = "progress_history"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    attempt_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey("quiz_attempts.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    topic_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey("topics.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    recorded_accuracy: Mapped[float] = mapped_column(Float, nullable=False)
    study_minutes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    revision_completion_pct: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        nullable=False,
        index=True,
    )

    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="progress_history")
    attempt: Mapped[Optional["QuizAttempt"]] = relationship(
        "QuizAttempt",
        back_populates="progress_records",
    )
    topic: Mapped[Optional["Topic"]] = relationship(
        "Topic",
        back_populates="progress_history",
    )
