"""Topic ORM model supporting syllabus hierarchy and exam weightage."""

from typing import TYPE_CHECKING, List, Optional

from sqlalchemy import JSON, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.database.base import Base, TimestampMixin

if TYPE_CHECKING:
    from backend.models.document import DocumentChunk
    from backend.models.progress import ProgressHistory
    from backend.models.quiz import QuizAttempt, QuizQuestion
    from backend.models.user import User


class Topic(Base, TimestampMixin):
    """Represents a syllabus topic or subtopic with exam frequency metadata."""

    __tablename__ = "topics"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    parent_topic_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey("topics.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )

    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    past_paper_frequency: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    exam_weightage: Mapped[float] = mapped_column(Float, default=0.1, nullable=False)
    source_document_ids: Mapped[List[int]] = mapped_column(JSON, default=list, nullable=False)

    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="topics")
    parent: Mapped[Optional["Topic"]] = relationship(
        "Topic",
        remote_side="Topic.id",
        back_populates="subtopics",
    )
    subtopics: Mapped[List["Topic"]] = relationship(
        "Topic",
        back_populates="parent",
        cascade="all, delete-orphan",
    )
    chunks: Mapped[List["DocumentChunk"]] = relationship(
        "DocumentChunk",
        back_populates="topic",
    )
    quiz_attempts: Mapped[List["QuizAttempt"]] = relationship(
        "QuizAttempt",
        back_populates="topic",
    )
    quiz_questions: Mapped[List["QuizQuestion"]] = relationship(
        "QuizQuestion",
        back_populates="topic",
    )
    progress_history: Mapped[List["ProgressHistory"]] = relationship(
        "ProgressHistory",
        back_populates="topic",
    )
