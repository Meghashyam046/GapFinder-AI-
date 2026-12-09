"""FastAPI router for personalized revision planning and task tracking."""

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from backend.authentication.dependencies import get_current_user
from backend.database.session import get_db
from backend.models.progress import RevisionPlan
from backend.models.user import User
from backend.revision_plan.planner import revision_planner
from backend.schemas.revision_plan import (
    RevisionPlanGenerateRequest,
    RevisionPlanOut,
    RevisionTaskItem,
    RevisionTaskToggleRequest,
)
from backend.utils.exceptions import ResourceNotFoundError

router = APIRouter(prefix="/revision-plan", tags=["Revision Plan"])


def _serialize_plan(plan: RevisionPlan) -> RevisionPlanOut:
    items = [RevisionTaskItem.model_validate(item) for item in (plan.schedule_json or [])]
    return RevisionPlanOut(
        id=plan.id,
        gap_report_id=plan.gap_report_id,
        days_remaining=plan.days_remaining,
        hours_per_day=plan.hours_per_day,
        total_hours=plan.total_hours,
        schedule=items,
        completion_pct=plan.completion_pct,
        is_active=plan.is_active,
        created_at=plan.created_at,
        updated_at=plan.updated_at,
    )


@router.post(
    "/generate",
    response_model=RevisionPlanOut,
    status_code=status.HTTP_201_CREATED,
)
def generate_revision_plan(
    payload: RevisionPlanGenerateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RevisionPlanOut:
    """Generate a personalized study schedule prioritizing Weak and high-weightage topics."""
    plan = revision_planner.generate_plan(
        db=db,
        user_id=current_user.id,
        days_remaining=payload.days_remaining,
        hours_per_day=payload.hours_per_day,
        gap_report_id=payload.gap_report_id,
    )
    return _serialize_plan(plan)


@router.get("/active", response_model=RevisionPlanOut)
def get_active_revision_plan(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RevisionPlanOut:
    """Return the authenticated student's active revision plan."""
    plan = (
        db.query(RevisionPlan)
        .filter(
            RevisionPlan.user_id == current_user.id,
            RevisionPlan.is_active.is_(True),
        )
        .order_by(RevisionPlan.created_at.desc())
        .first()
    )
    if plan is None:
        raise ResourceNotFoundError(
            "No active revision plan found. Enter your exam countdown and daily hours to create one."
        )
    return _serialize_plan(plan)


@router.patch("/{plan_id}/tasks/{task_id}", response_model=RevisionPlanOut)
def toggle_revision_task(
    plan_id: int,
    task_id: str,
    payload: RevisionTaskToggleRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RevisionPlanOut:
    """Mark a daily revision task complete/incomplete and update progress history."""
    plan = revision_planner.toggle_task(
        db=db,
        user_id=current_user.id,
        plan_id=plan_id,
        task_id=task_id,
        completed=payload.completed,
        study_minutes=payload.study_minutes,
    )
    return _serialize_plan(plan)
