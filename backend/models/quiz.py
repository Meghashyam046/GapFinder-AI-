"""QuizAttempt, QuizQuestion, and QuizAnswer ORM models."""

import enum
from datetime import datetime
from typing import TYPE_CHECKING, Any, Dict, List, Optional

from sqlalchemy import JSON, Boolean, DateTime
from sqlalchemy import Enum as SAEnum
from sqlalchemy import Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.database.base import Base, TimestampMixin, utc_now

if TYPE_CHECKING:
    from backend.models.gap_report import GapReport
    from backend.models.progress import ProgressHistory
    from backend.models.topic import Topic
    from backend.models.user import User


class QuizDifficulty(str, enum.Enum):
    """Diagnostic quiz generation modes."""

    DIAGNOSTIC = "diagnostic"
    TARGETED = "targeted"
    MIXED = "mixed"


class QuizStatus(str, enum.Enum):
    """Lifecycle status of a quiz attempt."""

    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"


class QuestionType(str, enum.Enum):
    """Supported diagnostic question formats."""

    MCQ = "mcq"
    SHORT_ANSWER = "short_answer"


class QuizAttempt(Base, TimestampMixin):
    """Represents a student's diagnostic quiz session."""

    __tablename__ = "quiz_attempts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    topic_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey("topics.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    difficulty: Mapped[QuizDifficulty] = mapped_column(
        SAEnum(QuizDifficulty, values_callable=lambda x: [e.value for e in x]),
        default=QuizDifficulty.DIAGNOSTIC,
        nullable=False,
    )
    total_questions: Mapped[int] = mapped_column(Integer, nullable=False)
    score: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    max_score: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    accuracy_pct: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    status: Mapped[QuizStatus] = mapped_column(
        SAEnum(QuizStatus, values_callable=lambda x: [e.value for e in x]),
        default=QuizStatus.IN_PROGRESS,
        nullable=False,
    )
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        nullable=False,
    )
    completed_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="quiz_attempts")
    topic: Mapped[Optional["Topic"]] = relationship("Topic", back_populates="quiz_attempts")
    questions: Mapped[List["QuizQuestion"]] = relationship(
        "QuizQuestion",
        back_populates="attempt",
        cascade="all, delete-orphan",
        order_by="QuizQuestion.question_order",
    )
    answers: Mapped[List["QuizAnswer"]] = relationship(
        "QuizAnswer",
        back_populates="attempt",
        cascade="all, delete-orphan",
    )
    gap_reports: Mapped[List["GapReport"]] = relationship(
        "GapReport",
        back_populates="attempt",
    )
    progress_records: Mapped[List["ProgressHistory"]] = relationship(
        "ProgressHistory",
        back_populates="attempt",
    )


class QuizQuestion(Base, TimestampMixin):
    """Represents a grounded MCQ or short-answer question inside a quiz attempt."""

    __tablename__ = "quiz_questions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    attempt_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("quiz_attempts.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    topic_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey("topics.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    question_order: Mapped[int] = mapped_column(Integer, nullable=False)
    question_type: Mapped[QuestionType] = mapped_column(
        SAEnum(QuestionType, values_callable=lambda x: [e.value for e in x]),
        nullable=False,
    )
    question_text: Mapped[str] = mapped_column(Text, nullable=False)
    options_json: Mapped[Optional[List[str]]] = mapped_column(JSON, nullable=True)
    correct_answer: Mapped[str] = mapped_column(Text, nullable=False)
    rubric: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    citations_json: Mapped[List[Dict[str, Any]]] = mapped_column(
        JSON,
        default=list,
        nullable=False,
    )

    # Relationships
    attempt: Mapped["QuizAttempt"] = relationship("QuizAttempt", back_populates="questions")
    topic: Mapped[Optional["Topic"]] = relationship("Topic", back_populates="quiz_questions")
    answer: Mapped[Optional["QuizAnswer"]] = relationship(
        "QuizAnswer",
        back_populates="question",
        uselist=False,
        cascade="all, delete-orphan",
    )


class QuizAnswer(Base, TimestampMixin):
    """Represents a student's submitted answer and its grounded evaluation."""

    __tablename__ = "quiz_answers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    attempt_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("quiz_attempts.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    question_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("quiz_questions.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )
    student_answer: Mapped[str] = mapped_column(Text, nullable=False)
    is_correct: Mapped[bool] = mapped_column(Boolean, nullable=False)
    score: Mapped[float] = mapped_column(Float, nullable=False)
    max_score: Mapped[float] = mapped_column(Float, default=1.0, nullable=False)
    evaluation_reason: Mapped[str] = mapped_column(Text, nullable=False)
    citation_summary: Mapped[str] = mapped_column(Text, nullable=False)
    answered_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        nullable=False,
    )

    # Relationships
    attempt: Mapped["QuizAttempt"] = relationship("QuizAttempt", back_populates="answers")
    question: Mapped["QuizQuestion"] = relationship("QuizQuestion", back_populates="answer")
