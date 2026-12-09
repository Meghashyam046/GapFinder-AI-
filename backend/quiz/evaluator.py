"""Grounded diagnostic quiz answer evaluator."""

from typing import Dict, List

from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from backend.database.base import utc_now
from backend.models.document import DocumentChunk
from backend.models.progress import ProgressHistory, RevisionPlan
from backend.models.quiz import (
    QuestionType,
    QuizAnswer,
    QuizAttempt,
    QuizQuestion,
    QuizStatus,
)
from backend.rag.generator import grounded_generator
from backend.rag.retriever import RetrievedChunk
from backend.schemas.quiz import QuizAnswerSubmitItem
from backend.utils.exceptions import ResourceNotFoundError, ValidationError


class _ShortAnswerGrade(BaseModel):
    score: float = Field(..., ge=0.0, le=1.0)
    is_correct: bool
    reason: str


class QuizEvaluator:
    """Evaluates MCQ and Short Answer submissions against cited study chunks."""

    @staticmethod
    def _format_citation_summary(citations: List[dict]) -> str:
        if not citations:
            return "Uploaded study material"
        labels = [
            f"{c.get('filename', 'Document')} (p. {c.get('page_number', 1)})"
            for c in citations
        ]
        # Preserve order while deduplicating.
        unique = list(dict.fromkeys(labels))
        return "; ".join(unique)

    def _load_cited_chunks(
        self,
        db: Session,
        user_id: int,
        question: QuizQuestion,
    ) -> List[RetrievedChunk]:
        chunk_ids = [
            int(c["chunk_id"])
            for c in (question.citations_json or [])
            if isinstance(c, dict) and c.get("chunk_id") is not None
        ]
        db_chunks = (
            db.query(DocumentChunk)
            .filter(
                DocumentChunk.user_id == user_id,
                DocumentChunk.id.in_(chunk_ids),
            )
            .all()
            if chunk_ids
            else []
        )
        if not db_chunks:
            # Synthesize from stored citation excerpts if the original chunk was deleted.
            synthesized: List[RetrievedChunk] = []
            for idx, c in enumerate(question.citations_json or [], start=1):
                synthesized.append(
                    RetrievedChunk(
                        chunk_id=int(c.get("chunk_id") or idx),
                        chroma_id=f"citation-{idx}",
                        document_id=0,
                        filename=str(c.get("filename") or "Study Material"),
                        page_number=int(c.get("page_number") or 1),
                        document_type=str(c.get("document_type") or "notes"),
                        topic_name=None,
                        subtopic_name=None,
                        content=str(c.get("excerpt") or question.correct_answer),
                        similarity=1.0,
                    )
                )
            return synthesized

        return [
            RetrievedChunk(
                chunk_id=c.id,
                chroma_id=c.chroma_id,
                document_id=c.document_id,
                filename=c.filename,
                page_number=c.page_number,
                document_type=c.document_type,
                topic_name=c.topic_name,
                subtopic_name=c.subtopic_name,
                content=c.content,
                similarity=1.0,
            )
            for c in db_chunks
        ]

    def _evaluate_mcq(
        self,
        question: QuizQuestion,
        student_answer: str,
        citation_summary: str,
    ) -> tuple[bool, float, str]:
        normalized_student = student_answer.strip().lower()
        normalized_correct = question.correct_answer.strip().lower()
        is_correct = bool(normalized_student) and normalized_student == normalized_correct

        excerpt = ""
        if question.citations_json:
            excerpt = str(question.citations_json[0].get("excerpt") or "").strip()

        if is_correct:
            reason = (
                f"Correct. Your selection '{question.correct_answer}' matches the source material "
                f"[{citation_summary}]."
            )
            return True, 1.0, reason

        if not student_answer.strip():
            reason = (
                f"No answer was submitted. According to [{citation_summary}], the correct answer is "
                f"'{question.correct_answer}'."
            )
        else:
            reason = (
                f"Incorrect. You answered '{student_answer.strip()}', whereas [{citation_summary}] "
                f"establishes '{question.correct_answer}'."
            )
        if excerpt:
            reason = f"{reason} Evidence: \"{excerpt}\""
        return False, 0.0, reason

    def _evaluate_short_answer(
        self,
        db: Session,
        user_id: int,
        question: QuizQuestion,
        student_answer: str,
        citation_summary: str,
    ) -> tuple[bool, float, str]:
        if not student_answer.strip():
            return (
                False,
                0.0,
                f"No answer was provided. Expected key concept from [{citation_summary}]: "
                f"{question.correct_answer}",
            )

        chunks = self._load_cited_chunks(db, user_id, question)
        if not chunks:
            # Deterministic overlap fallback when no citation chunks exist.
            expected_tokens = set(question.correct_answer.lower().split())
            student_tokens = set(student_answer.lower().split())
            overlap = len(expected_tokens & student_tokens) / max(1, len(expected_tokens))
            score = round(min(1.0, overlap * 1.4), 2)
            is_correct = score >= 0.7
            return (
                is_correct,
                score,
                f"Evaluated against model answer ({citation_summary}). Expected: {question.correct_answer}",
            )

        prompt = (
            "Evaluate the student's short-answer response strictly using the retrieved chunks above.\n"
            f"QUESTION: {question.question_text}\n"
            f"REFERENCE ANSWER: {question.correct_answer}\n"
            f"GRADING RUBRIC: {question.rubric or 'Verify factual alignment with the retrieved chunks.'}\n"
            f"STUDENT ANSWER: {student_answer.strip()}\n\n"
            "Scoring rules:\n"
            "- Return score between 0.0 and 1.0 (e.g., 0.0, 0.5, 1.0).\n"
            "- Set is_correct=true when score >= 0.7.\n"
            "- Explain clearly in 'reason' why the answer is correct, partially correct, or wrong, "
            "citing the source filename and page number."
        )
        graded = grounded_generator.generate_structured(
            chunks=chunks,
            prompt=prompt,
            response_schema=_ShortAnswerGrade,
        )
        clamped_score = round(max(0.0, min(1.0, graded.score)), 2)
        is_correct = clamped_score >= 0.7
        reason = f"{graded.reason.strip()} [Source: {citation_summary}]"
        return is_correct, clamped_score, reason

    def submit_and_evaluate(
        self,
        db: Session,
        user_id: int,
        attempt_id: int,
        answers_payload: List[QuizAnswerSubmitItem],
        study_minutes: int,
    ) -> QuizAttempt:
        """Grade all submitted answers for an attempt and record progress history."""
        attempt = (
            db.query(QuizAttempt)
            .filter(QuizAttempt.id == attempt_id, QuizAttempt.user_id == user_id)
            .first()
        )
        if attempt is None:
            raise ResourceNotFoundError("Quiz attempt was not found.")
        if attempt.status == QuizStatus.COMPLETED:
            raise ValidationError("This quiz attempt has already been submitted.")

        questions = (
            db.query(QuizQuestion)
            .filter(QuizQuestion.attempt_id == attempt.id)
            .order_by(QuizQuestion.question_order)
            .all()
        )
        if not questions:
            raise ValidationError("Quiz attempt contains no questions.")

        answer_by_qid: Dict[int, str] = {
            item.question_id: item.student_answer for item in answers_payload
        }

        total_score = 0.0
        max_score = float(len(questions))

        for question in questions:
            student_answer = answer_by_qid.get(question.id, "")
            citation_summary = self._format_citation_summary(question.citations_json or [])

            if question.question_type == QuestionType.MCQ:
                is_correct, score, reason = self._evaluate_mcq(
                    question=question,
                    student_answer=student_answer,
                    citation_summary=citation_summary,
                )
            else:
                is_correct, score, reason = self._evaluate_short_answer(
                    db=db,
                    user_id=user_id,
                    question=question,
                    student_answer=student_answer,
                    citation_summary=citation_summary,
                )

            total_score += score
            answer_record = QuizAnswer(
                attempt_id=attempt.id,
                question_id=question.id,
                student_answer=student_answer,
                is_correct=is_correct,
                score=score,
                max_score=1.0,
                evaluation_reason=reason,
                citation_summary=citation_summary,
                answered_at=utc_now(),
            )
            db.add(answer_record)

        accuracy_pct = round((total_score / max_score) * 100.0, 2) if max_score > 0 else 0.0
        attempt.score = round(total_score, 2)
        attempt.max_score = max_score
        attempt.accuracy_pct = accuracy_pct
        attempt.status = QuizStatus.COMPLETED
        attempt.completed_at = utc_now()

        # Snapshot active revision completion percentage for ProgressHistory.
        active_plan = (
            db.query(RevisionPlan)
            .filter(RevisionPlan.user_id == user_id, RevisionPlan.is_active.is_(True))
            .order_by(RevisionPlan.created_at.desc())
            .first()
        )
        revision_pct = active_plan.completion_pct if active_plan else 0.0

        progress = ProgressHistory(
            user_id=user_id,
            attempt_id=attempt.id,
            topic_id=attempt.topic_id,
            recorded_accuracy=accuracy_pct,
            study_minutes=study_minutes,
            revision_completion_pct=revision_pct,
            recorded_at=utc_now(),
        )
        db.add(progress)
        db.commit()
        db.refresh(attempt)
        return attempt


quiz_evaluator = QuizEvaluator()
