"""User ORM model."""

from typing import TYPE_CHECKING, List, Optional

from sqlalchemy import Boolean, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.database.base import Base, TimestampMixin

if TYPE_CHECKING:
    from backend.models.document import Document, DocumentChunk
    from backend.models.gap_report import GapReport
    from backend.models.progress import ProgressHistory, RevisionPlan
    from backend.models.quiz import QuizAttempt
    from backend.models.topic import Topic


class User(Base, TimestampMixin):
    """Represents a registered or demo student account."""

    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)

    target_exam: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    study_goal: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    preferred_quiz_length: Mapped[int] = mapped_column(Integer, default=8, nullable=False)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    # Relationships
    documents: Mapped[List["Document"]] = relationship(
        "Document",
        back_populates="user",
        cascade="all, delete-orphan",
    )
    document_chunks: Mapped[List["DocumentChunk"]] = relationship(
        "DocumentChunk",
        back_populates="user",
        cascade="all, delete-orphan",
    )
    topics: Mapped[List["Topic"]] = relationship(
        "Topic",
        back_populates="user",
        cascade="all, delete-orphan",
    )
    quiz_attempts: Mapped[List["QuizAttempt"]] = relationship(
        "QuizAttempt",
        back_populates="user",
        cascade="all, delete-orphan",
    )
    gap_reports: Mapped[List["GapReport"]] = relationship(
        "GapReport",
        back_populates="user",
        cascade="all, delete-orphan",
    )
    revision_plans: Mapped[List["RevisionPlan"]] = relationship(
        "RevisionPlan",
        back_populates="user",
        cascade="all, delete-orphan",
    )
    progress_history: Mapped[List["ProgressHistory"]] = relationship(
        "ProgressHistory",
        back_populates="user",
        cascade="all, delete-orphan",
    )
