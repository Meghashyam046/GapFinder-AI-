"""FastAPI router for diagnostic Gap Reports."""

from fastapi import APIRouter, Body, Depends, status
from sqlalchemy.orm import Session

from backend.authentication.dependencies import get_current_user
from backend.database.session import get_db
from backend.gap_analysis.analyzer import gap_analyzer
from backend.models.gap_report import GapReport
from backend.models.user import User
from backend.schemas.gap_report import (
    GapReportGenerateRequest,
    GapReportListResponse,
    GapReportOut,
    GapTopicItem,
)
from backend.utils.exceptions import ResourceNotFoundError

router = APIRouter(prefix="/gap-reports", tags=["Gap Reports"])


def _serialize_report(report: GapReport) -> GapReportOut:
    items = [GapTopicItem.model_validate(item) for item in (report.topics_breakdown_json or [])]
    return GapReportOut(
        id=report.id,
        attempt_id=report.attempt_id,
        overall_accuracy=report.overall_accuracy,
        weak_count=report.weak_count,
        medium_count=report.medium_count,
        strong_count=report.strong_count,
        topics_breakdown=items,
        summary_recommendation=report.summary_recommendation,
        created_at=report.created_at,
    )


@router.post(
    "/generate",
    response_model=GapReportOut,
    status_code=status.HTTP_201_CREATED,
)
def generate_gap_report(
    payload: GapReportGenerateRequest = Body(default_factory=GapReportGenerateRequest),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GapReportOut:
    """Compute and persist a new diagnostic Gap Report."""
    report = gap_analyzer.generate_gap_report(
        db=db,
        user_id=current_user.id,
        attempt_id=payload.attempt_id,
    )
    return _serialize_report(report)


@router.get("/latest", response_model=GapReportOut)
def get_latest_gap_report(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GapReportOut:
    """Return the authenticated student's most recent Gap Report."""
    report = (
        db.query(GapReport)
        .filter(GapReport.user_id == current_user.id)
        .order_by(GapReport.created_at.desc())
        .first()
    )
    if report is None:
        raise ResourceNotFoundError(
            "No Gap Report found yet. Complete a diagnostic quiz to generate your first report."
        )
    return _serialize_report(report)


@router.get("", response_model=GapReportListResponse)
def list_gap_reports(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GapReportListResponse:
    """List all historical Gap Reports for the authenticated student."""
    reports = (
        db.query(GapReport)
        .filter(GapReport.user_id == current_user.id)
        .order_by(GapReport.created_at.desc())
        .all()
    )
    return GapReportListResponse(
        reports=[_serialize_report(r) for r in reports],
        total_count=len(reports),
    )


@router.get("/{report_id}", response_model=GapReportOut)
def get_gap_report(
    report_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GapReportOut:
    """Return a specific Gap Report by ID."""
    report = (
        db.query(GapReport)
        .filter(GapReport.id == report_id, GapReport.user_id == current_user.id)
        .first()
    )
    if report is None:
        raise ResourceNotFoundError("Gap Report was not found.")
    return _serialize_report(report)
