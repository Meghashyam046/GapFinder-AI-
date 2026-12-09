"""FastAPI router for strictly grounded RAG topic explanations."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from backend.authentication.dependencies import get_current_user
from backend.database.session import get_db
from backend.models.user import User
from backend.schemas.explain import ExplainRequest, ExplainResponse
from backend.services.explain_service import explain_service

router = APIRouter(prefix="/explain", tags=["Explain Topic"])


@router.post("", response_model=ExplainResponse)
def explain_topic(
    payload: ExplainRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ExplainResponse:
    """Explain a study topic strictly from retrieved uploaded document chunks."""
    return explain_service.explain_topic(
        db=db,
        user_id=current_user.id,
        payload=payload,
    )
