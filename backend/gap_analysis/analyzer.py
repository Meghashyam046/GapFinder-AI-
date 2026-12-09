"""Diagnostic Gap Analysis engine computing Weak/Medium/Strong classifications and priority scores."""

from collections import defaultdict
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from backend.models.gap_report import GapReport
from backend.models.quiz import QuizAnswer, QuizAttempt, QuizQuestion, QuizStatus
from backend.models.topic import Topic
from backend.utils.exceptions import ValidationError


def classify_gap_status(accuracy_pct: float) -> str:
    """Classify topic accuracy into weak (<50%), medium (50-79%), or strong (>=80%)."""
    if accuracy_pct < 50.0:
        return "weak"
    if accuracy_pct < 80.0:
        return "medium"
    return "strong"


def compute_priority_score(accuracy_pct: float, exam_weightage: float) -> float:
    """Compute Priority Score = (1 - Accuracy) * Exam Weightage."""
    accuracy_ratio = max(0.0, min(1.0, accuracy_pct / 100.0))
    weightage = max(0.05, min(1.0, exam_weightage))
    return round((1.0 - accuracy_ratio) * weightage, 4)


class GapAnalyzer:
    """Generates diagnostic Gap Reports from evaluated quiz answers and topic weightages."""

    def generate_gap_report(
        self,
        db: Session,
        user_id: int,
        attempt_id: Optional[int] = None,
    ) -> GapReport:
        """Compute and persist a GapReport for a specific attempt or cumulative history."""
        attempt_query = db.query(QuizAttempt).filter(
            QuizAttempt.user_id == user_id,
            QuizAttempt.status == QuizStatus.COMPLETED,
        )
        if attempt_id is not None:
            attempt_query = attempt_query.filter(QuizAttempt.id == attempt_id)

        attempts = attempt_query.order_by(QuizAttempt.completed_at.desc()).all()
        if not attempts:
            raise ValidationError(
                "Complete at least one diagnostic quiz before generating a Gap Report."
            )

        target_attempt_ids = [a.id for a in attempts]
        rows = (
            db.query(QuizQuestion, QuizAnswer)
            .join(QuizAnswer, QuizAnswer.question_id == QuizQuestion.id)
            .filter(QuizQuestion.attempt_id.in_(target_attempt_ids))
            .all()
        )
        if not rows:
            raise ValidationError("No evaluated quiz answers were found to analyze.")

        topics_by_id: Dict[int, Topic] = {
            t.id: t for t in db.query(Topic).filter(Topic.user_id == user_id).all()
        }

        grouped: Dict[Optional[int], List[tuple[QuizQuestion, QuizAnswer]]] = defaultdict(list)
        for question, answer in rows:
            # Roll subtopics up to parent topic when parent exists for cleaner diagnostic buckets.
            bucket_topic_id = question.topic_id
            if bucket_topic_id in topics_by_id and topics_by_id[bucket_topic_id].parent_topic_id:
                bucket_topic_id = topics_by_id[bucket_topic_id].parent_topic_id
            grouped[bucket_topic_id].append((question, answer))

        breakdown: List[Dict[str, Any]] = []
        weak_count = 0
        medium_count = 0
        strong_count = 0
        total_score = 0.0
        total_max = 0.0

        for topic_id, qa_pairs in grouped.items():
            topic = topics_by_id.get(topic_id) if topic_id is not None else None
            topic_name = topic.name if topic else "Core Study Material"
            exam_weightage = round(topic.exam_weightage, 4) if topic else 0.25

            topic_score = sum(ans.score for _, ans in qa_pairs)
            topic_max = sum(ans.max_score for _, ans in qa_pairs)
            total_score += topic_score
            total_max += topic_max

            accuracy_pct = round((topic_score / topic_max) * 100.0, 2) if topic_max > 0 else 0.0
            status = classify_gap_status(accuracy_pct)
            priority_score = compute_priority_score(accuracy_pct, exam_weightage)
            correct_count = sum(1 for _, ans in qa_pairs if ans.is_correct)

            if status == "weak":
                weak_count += 1
            elif status == "medium":
                medium_count += 1
            else:
                strong_count += 1

            missed_reasons = [
                ans.evaluation_reason
                for _, ans in qa_pairs
                if not ans.is_correct and ans.evaluation_reason
            ]
            if status == "weak":
                lead = (
                    f"Critical knowledge gap ({accuracy_pct:.0f}% accuracy across "
                    f"{len(qa_pairs)} question(s), exam weightage {exam_weightage * 100:.0f}%)."
                )
            elif status == "medium":
                lead = (
                    f"Partial mastery ({accuracy_pct:.0f}% accuracy across "
                    f"{len(qa_pairs)} question(s)); targeted review recommended."
                )
            else:
                lead = (
                    f"Strong command ({accuracy_pct:.0f}% accuracy across "
                    f"{len(qa_pairs)} question(s)); light spaced reinforcement only."
                )

            reason = f"{lead} Key diagnostic note: {missed_reasons[0]}" if missed_reasons else lead

            # Collect deduplicated citations from questions in this topic bucket.
            citations_map: Dict[int, Dict[str, Any]] = {}
            for q, _ in qa_pairs:
                for cit in q.citations_json or []:
                    cid = int(cit.get("chunk_id") or 0)
                    if cid not in citations_map:
                        citations_map[cid] = cit

            breakdown.append(
                {
                    "topic_id": topic.id if topic else None,
                    "topic_name": topic_name,
                    "accuracy": accuracy_pct,
                    "status": status,
                    "exam_weightage": exam_weightage,
                    "priority_score": priority_score,
                    "questions_answered": len(qa_pairs),
                    "correct_count": correct_count,
                    "reason": reason,
                    "citations": list(citations_map.values())[:4],
                }
            )

        # Sort highest urgency (priority_score) first, then lowest accuracy.
        breakdown.sort(key=lambda item: (-item["priority_score"], item["accuracy"]))

        overall_accuracy = round((total_score / total_max) * 100.0, 2) if total_max > 0 else 0.0
        top_priorities = [item["topic_name"] for item in breakdown if item["status"] != "strong"][:3]
        if top_priorities:
            summary = (
                f"Overall diagnostic accuracy is {overall_accuracy:.1f}% "
                f"({weak_count} Weak, {medium_count} Medium, {strong_count} Strong). "
                f"Immediate study prescription: prioritize {', '.join(top_priorities)}."
            )
        else:
            summary = (
                f"Overall diagnostic accuracy is {overall_accuracy:.1f}% across all evaluated topics. "
                "Maintain mastery with short retrieval-practice reviews."
            )

        report = GapReport(
            user_id=user_id,
            attempt_id=attempt_id if attempt_id is not None else attempts[0].id,
            overall_accuracy=overall_accuracy,
            weak_count=weak_count,
            medium_count=medium_count,
            strong_count=strong_count,
            topics_breakdown_json=breakdown,
            summary_recommendation=summary,
        )
        db.add(report)
        db.commit()
        db.refresh(report)
        return report


gap_analyzer = GapAnalyzer()
