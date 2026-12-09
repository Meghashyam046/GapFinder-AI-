"""FastAPI router for Dashboard analytics and longitudinal progress history."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from backend.authentication.dependencies import get_current_user
from backend.database.session import get_db
from backend.models.user import User
from backend.schemas.dashboard import (
    DashboardOverviewResponse,
    ProgressHistoryResponse,
)
from backend.services.dashboard_service import dashboard_service

router = APIRouter(tags=["Dashboard & Progress"])


@router.get("/dashboard/overview", response_model=DashboardOverviewResponse)
def get_dashboard_overview(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DashboardOverviewResponse:
    """Return unified study KPIs, topic accuracy chart data, and recent quizzes."""
    return dashboard_service.get_overview(db=db, user_id=current_user.id)


@router.get("/progress/history", response_model=ProgressHistoryResponse)
def get_progress_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProgressHistoryResponse:
    """Return chronological accuracy and study-time progress series."""
    return dashboard_service.get_progress_history(db=db, user_id=current_user.id)
