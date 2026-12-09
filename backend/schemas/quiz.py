"""Pydantic schemas for grounded RAG quiz generation, submission, and evaluation."""

from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, Field

from backend.models.quiz import QuestionType, QuizDifficulty, QuizStatus


class CitationSchema(BaseModel):
    """Grounded citation referencing an indexed study chunk."""

    chunk_id: int
    filename: str
    page_number: int
    document_type: str
    excerpt: str


class QuizGenerateRequest(BaseModel):
    """Parameters to generate a diagnostic or topic-targeted quiz."""

    topic_id: Optional[int] = Field(
        default=None,
        description="Target topic ID; omit for a cross-syllabus diagnostic quiz.",
    )
    num_questions: int = Field(default=8, ge=3, le=25)
    difficulty: QuizDifficulty = QuizDifficulty.DIAGNOSTIC
    include_short_answer: bool = True


class QuizQuestionTakeOut(BaseModel):
    """Question payload served to the student while taking a quiz (no answer key)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    topic_id: Optional[int] = None
    topic_name: Optional[str] = None
    question_order: int
    question_type: QuestionType
    question_text: str
    options: Optional[List[str]] = None
    citations: List[CitationSchema] = []


class QuizAttemptTakeOut(BaseModel):
    """Active quiz attempt served to the Quiz runner page."""

    id: int
    title: str
    topic_id: Optional[int] = None
    difficulty: QuizDifficulty
    total_questions: int
    status: QuizStatus
    started_at: datetime
    questions: List[QuizQuestionTakeOut]


class QuizAnswerSubmitItem(BaseModel):
    """Single student response for a quiz question."""

    question_id: int
    student_answer: str = Field(..., max_length=4000)


class QuizSubmitRequest(BaseModel):
    """Complete quiz submission payload."""

    answers: List[QuizAnswerSubmitItem] = Field(..., min_length=1)
    study_minutes: int = Field(default=10, ge=1, le=300)


class QuizQuestionResultOut(BaseModel):
    """Evaluated question result with correctness, score, reason, and citations."""

    question_id: int
    question_order: int
    topic_id: Optional[int] = None
    topic_name: Optional[str] = None
    question_type: QuestionType
    question_text: str
    options: Optional[List[str]] = None
    student_answer: str
    correct_answer: str
    is_correct: bool
    score: float
    max_score: float
    evaluation_reason: str
    citation_summary: str
    citations: List[CitationSchema] = []


class QuizAttemptSummaryOut(BaseModel):
    """Compact summary of a quiz attempt for history lists and dashboards."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    topic_id: Optional[int] = None
    difficulty: QuizDifficulty
    total_questions: int
    score: float
    max_score: float
    accuracy_pct: float
    status: QuizStatus
    started_at: datetime
    completed_at: Optional[datetime] = None


class QuizResultResponse(BaseModel):
    """Full diagnostic result after submitting or viewing a completed quiz."""

    attempt: QuizAttemptSummaryOut
    results: List[QuizQuestionResultOut]
    gap_report_id: Optional[int] = None


class QuizHistoryResponse(BaseModel):
    """List of student quiz attempts ordered newest-first."""

    attempts: List[QuizAttemptSummaryOut]
    total_count: int
