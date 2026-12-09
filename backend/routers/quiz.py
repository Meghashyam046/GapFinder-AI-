"""FastAPI router for grounded RAG quiz generation, submission, and results."""

from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from backend.authentication.dependencies import get_current_user
from backend.database.session import get_db
from backend.gap_analysis.analyzer import gap_analyzer
from backend.models.gap_report import GapReport
from backend.models.quiz import QuizAttempt, QuizQuestion, QuizStatus
from backend.models.topic import Topic
from backend.models.user import User
from backend.quiz.evaluator import quiz_evaluator
from backend.quiz.generator import quiz_generator
from backend.schemas.quiz import (
    CitationSchema,
    QuizAttemptSummaryOut,
    QuizAttemptTakeOut,
    QuizGenerateRequest,
    QuizHistoryResponse,
    QuizQuestionResultOut,
    QuizQuestionTakeOut,
    QuizResultResponse,
    QuizSubmitRequest,
)
from backend.utils.exceptions import ResourceNotFoundError, ValidationError

router = APIRouter(prefix="/quiz", tags=["Quiz"])


def _topic_name_map(db: Session, user_id: int) -> Dict[int, str]:
    topics = db.query(Topic).filter(Topic.user_id == user_id).all()
    return {t.id: t.name for t in topics}


def _build_take_out(db: Session, attempt: QuizAttempt) -> QuizAttemptTakeOut:
    topic_names = _topic_name_map(db, attempt.user_id)
    questions = (
        db.query(QuizQuestion)
        .filter(QuizQuestion.attempt_id == attempt.id)
        .order_by(QuizQuestion.question_order)
        .all()
    )
    q_items: List[QuizQuestionTakeOut] = [
        QuizQuestionTakeOut(
            id=q.id,
            topic_id=q.topic_id,
            topic_name=topic_names.get(q.topic_id) if q.topic_id else None,
            question_order=q.question_order,
            question_type=q.question_type,
            question_text=q.question_text,
            options=q.options_json,
            citations=[CitationSchema.model_validate(c) for c in (q.citations_json or [])],
        )
        for q in questions
    ]
    return QuizAttemptTakeOut(
        id=attempt.id,
        title=attempt.title,
        topic_id=attempt.topic_id,
        difficulty=attempt.difficulty,
        total_questions=attempt.total_questions,
        status=attempt.status,
        started_at=attempt.started_at,
        questions=q_items,
    )


def _build_result_response(
    db: Session,
    attempt: QuizAttempt,
    gap_report_id: Optional[int] = None,
) -> QuizResultResponse:
    if attempt.status != QuizStatus.COMPLETED:
        raise ValidationError("Quiz attempt has not been submitted yet.")

    topic_names = _topic_name_map(db, attempt.user_id)
    questions = (
        db.query(QuizQuestion)
        .filter(QuizQuestion.attempt_id == attempt.id)
        .order_by(QuizQuestion.question_order)
        .all()
    )

    if gap_report_id is None:
        linked_report = (
            db.query(GapReport)
            .filter(
                GapReport.user_id == attempt.user_id,
                GapReport.attempt_id == attempt.id,
            )
            .order_by(GapReport.created_at.desc())
            .first()
        )
        gap_report_id = linked_report.id if linked_report else None

    results: List[QuizQuestionResultOut] = []
    for q in questions:
        ans = q.answer
        results.append(
            QuizQuestionResultOut(
                question_id=q.id,
                question_order=q.question_order,
                topic_id=q.topic_id,
                topic_name=topic_names.get(q.topic_id) if q.topic_id else None,
                question_type=q.question_type,
                question_text=q.question_text,
                options=q.options_json,
                student_answer=ans.student_answer if ans else "",
                correct_answer=q.correct_answer,
                is_correct=ans.is_correct if ans else False,
                score=ans.score if ans else 0.0,
                max_score=ans.max_score if ans else 1.0,
                evaluation_reason=ans.evaluation_reason if ans else "Not evaluated.",
                citation_summary=ans.citation_summary if ans else "Uploaded study material",
                citations=[CitationSchema.model_validate(c) for c in (q.citations_json or [])],
            )
        )

    return QuizResultResponse(
        attempt=QuizAttemptSummaryOut.model_validate(attempt),
        results=results,
        gap_report_id=gap_report_id,
    )


@router.post(
    "/generate",
    response_model=QuizAttemptTakeOut,
    status_code=status.HTTP_201_CREATED,
)
def generate_quiz(
    payload: QuizGenerateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> QuizAttemptTakeOut:
    """Generate a grounded MCQ & Short Answer diagnostic quiz from uploaded materials."""
    attempt = quiz_generator.generate_quiz(
        db=db,
        user_id=current_user.id,
        topic_id=payload.topic_id,
        num_questions=payload.num_questions,
        difficulty=payload.difficulty,
        include_short_answer=payload.include_short_answer,
    )
    return _build_take_out(db=db, attempt=attempt)


@router.get("/history", response_model=QuizHistoryResponse)
def get_quiz_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> QuizHistoryResponse:
    """Return all quiz attempts for the authenticated student."""
    attempts = (
        db.query(QuizAttempt)
        .filter(QuizAttempt.user_id == current_user.id)
        .order_by(QuizAttempt.started_at.desc())
        .all()
    )
    return QuizHistoryResponse(
        attempts=[QuizAttemptSummaryOut.model_validate(a) for a in attempts],
        total_count=len(attempts),
    )


@router.get("/{attempt_id}", response_model=QuizAttemptTakeOut)
def get_quiz_attempt(
    attempt_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> QuizAttemptTakeOut:
    """Retrieve questions for a quiz attempt without exposing answers."""
    attempt = (
        db.query(QuizAttempt)
        .filter(QuizAttempt.id == attempt_id, QuizAttempt.user_id == current_user.id)
        .first()
    )
    if attempt is None:
        raise ResourceNotFoundError("Quiz attempt was not found.")
    return _build_take_out(db=db, attempt=attempt)


@router.post("/{attempt_id}/submit", response_model=QuizResultResponse)
def submit_quiz(
    attempt_id: int,
    payload: QuizSubmitRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> QuizResultResponse:
    """Submit quiz answers, evaluate with RAG citations, and generate a Gap Report."""
    attempt = quiz_evaluator.submit_and_evaluate(
        db=db,
        user_id=current_user.id,
        attempt_id=attempt_id,
        answers_payload=payload.answers,
        study_minutes=payload.study_minutes,
    )
    report = gap_analyzer.generate_gap_report(
        db=db,
        user_id=current_user.id,
        attempt_id=attempt.id,
    )
    return _build_result_response(db=db, attempt=attempt, gap_report_id=report.id)


@router.get("/{attempt_id}/results", response_model=QuizResultResponse)
def get_quiz_results(
    attempt_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> QuizResultResponse:
    """Return evaluated question breakdown and citations for a completed quiz."""
    attempt = (
        db.query(QuizAttempt)
        .filter(QuizAttempt.id == attempt_id, QuizAttempt.user_id == current_user.id)
        .first()
    )
    if attempt is None:
        raise ResourceNotFoundError("Quiz attempt was not found.")
    return _build_result_response(db=db, attempt=attempt)
