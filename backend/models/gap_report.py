"""GapReport ORM model for diagnostic knowledge gap assessments."""

from typing import TYPE_CHECKING, Any, Dict, List, Optional

from sqlalchemy import JSON, Float, ForeignKey, Integer, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.database.base import Base, TimestampMixin

if TYPE_CHECKING:
    from backend.models.progress import RevisionPlan
    from backend.models.quiz import QuizAttempt
    from backend.models.user import User


class GapReport(Base, TimestampMixin):
    """Represents a diagnostic Gap Report generated from student quiz performance."""

    __tablename__ = "gap_reports"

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

    overall_accuracy: Mapped[float] = mapped_column(Float, nullable=False)
    weak_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    medium_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    strong_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    # List of {topic_id, topic_name, accuracy, status, exam_weightage, priority_score, reason, citations}
    topics_breakdown_json: Mapped[List[Dict[str, Any]]] = mapped_column(
        JSON,
        default=list,
        nullable=False,
    )
    summary_recommendation: Mapped[str] = mapped_column(Text, nullable=False)

    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="gap_reports")
    attempt: Mapped[Optional["QuizAttempt"]] = relationship(
        "QuizAttempt",
        back_populates="gap_reports",
    )
    revision_plans: Mapped[List["RevisionPlan"]] = relationship(
        "RevisionPlan",
        back_populates="gap_report",
    )
