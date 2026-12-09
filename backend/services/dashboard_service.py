"""Dashboard analytics and longitudinal progress aggregation service."""

from typing import Dict, List

from sqlalchemy.orm import Session

from backend.models.document import Document
from backend.models.gap_report import GapReport
from backend.models.progress import ProgressHistory, RevisionPlan
from backend.models.quiz import QuizAttempt, QuizStatus
from backend.models.topic import Topic
from backend.schemas.dashboard import (
    DashboardKpis,
    DashboardOverviewResponse,
    ImprovementPoint,
    ProgressHistoryResponse,
    TopicAccuracyPoint,
)
from backend.schemas.quiz import QuizAttemptSummaryOut


class DashboardService:
    """Computes Dashboard KPIs, chart data, and progress timelines."""

    def get_progress_history(
        self,
        db: Session,
        user_id: int,
    ) -> ProgressHistoryResponse:
        """Return chronological progress snapshots and aggregate study metrics."""
        records = (
            db.query(ProgressHistory)
            .filter(ProgressHistory.user_id == user_id)
            .order_by(ProgressHistory.recorded_at.asc())
            .all()
        )
        topics_map: Dict[int, str] = {
            t.id: t.name for t in db.query(Topic).filter(Topic.user_id == user_id).all()
        }

        history: List[ImprovementPoint] = []
        total_minutes = 0
        accuracy_sum = 0.0

        for rec in records:
            total_minutes += int(rec.study_minutes or 0)
            accuracy_sum += float(rec.recorded_accuracy or 0.0)
            history.append(
                ImprovementPoint(
                    date_label=rec.recorded_at.strftime("%b %d"),
                    recorded_at=rec.recorded_at,
                    accuracy=round(float(rec.recorded_accuracy), 2),
                    study_minutes=int(rec.study_minutes),
                    revision_completion_pct=round(float(rec.revision_completion_pct), 2),
                    topic_name=topics_map.get(rec.topic_id) if rec.topic_id else None,
                )
            )

        avg_accuracy = round(accuracy_sum / len(records), 2) if records else 0.0
        return ProgressHistoryResponse(
            history=history,
            total_study_minutes=total_minutes,
            average_accuracy=avg_accuracy,
        )

    def get_overview(
        self,
        db: Session,
        user_id: int,
    ) -> DashboardOverviewResponse:
        """Build unified Dashboard overview payload for the authenticated student."""
        total_documents = (
            db.query(Document).filter(Document.user_id == user_id).count()
        )
        total_topics = (
            db.query(Topic)
            .filter(Topic.user_id == user_id, Topic.parent_topic_id.is_(None))
            .count()
        )

        completed_attempts = (
            db.query(QuizAttempt)
            .filter(
                QuizAttempt.user_id == user_id,
                QuizAttempt.status == QuizStatus.COMPLETED,
            )
            .order_by(QuizAttempt.completed_at.desc(), QuizAttempt.started_at.desc())
            .all()
        )
        avg_score = (
            round(
                sum(a.accuracy_pct for a in completed_attempts) / len(completed_attempts),
                2,
            )
            if completed_attempts
            else 0.0
        )

        latest_gap = (
            db.query(GapReport)
            .filter(GapReport.user_id == user_id)
            .order_by(GapReport.created_at.desc())
            .first()
        )
        topic_accuracies: List[TopicAccuracyPoint] = []
        weak_count = 0
        medium_count = 0
        strong_count = 0

        if latest_gap:
            weak_count = latest_gap.weak_count
            medium_count = latest_gap.medium_count
            strong_count = latest_gap.strong_count
            for item in latest_gap.topics_breakdown_json or []:
                topic_accuracies.append(
                    TopicAccuracyPoint(
                        topic_id=item.get("topic_id"),
                        topic_name=str(item.get("topic_name") or "Topic"),
                        accuracy=round(float(item.get("accuracy", 0.0)), 2),
                        status=str(item.get("status") or "medium"),
                        exam_weightage=round(float(item.get("exam_weightage", 0.0)), 4),
                        priority_score=round(float(item.get("priority_score", 0.0)), 4),
                    )
                )

        active_plan = (
            db.query(RevisionPlan)
            .filter(RevisionPlan.user_id == user_id, RevisionPlan.is_active.is_(True))
            .order_by(RevisionPlan.created_at.desc())
            .first()
        )
        revision_pct = round(active_plan.completion_pct, 2) if active_plan else 0.0

        progress = self.get_progress_history(db=db, user_id=user_id)

        recent_attempts = (
            db.query(QuizAttempt)
            .filter(QuizAttempt.user_id == user_id)
            .order_by(QuizAttempt.started_at.desc())
            .limit(6)
            .all()
        )

        return DashboardOverviewResponse(
            kpis=DashboardKpis(
                average_score_pct=avg_score,
                total_quizzes=len(completed_attempts),
                total_documents=total_documents,
                total_topics=total_topics,
                weak_topics_count=weak_count,
                medium_topics_count=medium_count,
                strong_topics_count=strong_count,
                revision_completion_pct=revision_pct,
                total_study_minutes=progress.total_study_minutes,
            ),
            topic_accuracies=topic_accuracies,
            improvement_series=progress.history,
            recent_quizzes=[
                QuizAttemptSummaryOut.model_validate(a) for a in recent_attempts
            ],
            latest_gap_report_id=latest_gap.id if latest_gap else None,
            active_revision_plan_id=active_plan.id if active_plan else None,
        )


dashboard_service = DashboardService()
