"""FastAPI router for syllabus topic mapping and past-paper frequency."""

from fastapi import APIRouter, Body, Depends
from sqlalchemy.orm import Session

from backend.authentication.dependencies import get_current_user
from backend.database.session import get_db
from backend.models.user import User
from backend.schemas.topic import (
    TopicDetailResponse,
    TopicGenerateRequest,
    TopicMapResponse,
)
from backend.services.topic_service import topic_service

router = APIRouter(prefix="/topics", tags=["Topics"])


@router.post("/generate", response_model=TopicMapResponse)
def generate_topic_map(
    payload: TopicGenerateRequest = Body(default_factory=TopicGenerateRequest),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TopicMapResponse:
    """Extract syllabus topics/subtopics and compute past-paper frequencies."""
    return topic_service.generate_topic_map(
        db=db,
        user_id=current_user.id,
        document_ids=payload.document_ids,
        force_rebuild=payload.force_rebuild,
    )


@router.get("", response_model=TopicMapResponse)
def list_topics(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TopicMapResponse:
    """Return the authenticated student's hierarchical Topic Map."""
    return topic_service.get_topic_map(db=db, user_id=current_user.id)


@router.get("/{topic_id}", response_model=TopicDetailResponse)
def get_topic_detail(
    topic_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TopicDetailResponse:
    """Return details and supporting document passages for a specific topic."""
    return topic_service.get_topic_detail(
        db=db,
        user_id=current_user.id,
        topic_id=topic_id,
    )
