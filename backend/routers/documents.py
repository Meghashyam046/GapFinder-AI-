"""FastAPI router for study material upload, inspection, and deletion."""

from fastapi import APIRouter, Depends, File, Form, UploadFile, status
from sqlalchemy.orm import Session

from backend.authentication.dependencies import get_current_user
from backend.database.session import get_db
from backend.models.document import DocumentType
from backend.models.user import User
from backend.schemas.document import (
    DeleteDocumentResponse,
    DocumentChunkOut,
    DocumentChunksResponse,
    DocumentListResponse,
    DocumentOut,
)
from backend.services.document_service import document_service

router = APIRouter(prefix="/documents", tags=["Documents"])


@router.post(
    "/upload",
    response_model=DocumentOut,
    status_code=status.HTTP_201_CREATED,
)
async def upload_document(
    file: UploadFile = File(...),
    document_type: DocumentType = Form(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DocumentOut:
    """Upload, parse, chunk, embed, and index a PDF or TXT study document."""
    doc = await document_service.upload_and_index(
        db=db,
        user_id=current_user.id,
        file=file,
        document_type=document_type,
    )
    return DocumentOut.model_validate(doc)


@router.get("", response_model=DocumentListResponse)
def list_documents(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DocumentListResponse:
    """List all study documents belonging to the authenticated student."""
    docs = document_service.list_documents(db=db, user_id=current_user.id)
    return DocumentListResponse(
        documents=[DocumentOut.model_validate(d) for d in docs],
        total_count=len(docs),
    )


@router.get("/{document_id}/chunks", response_model=DocumentChunksResponse)
def get_document_chunks(
    document_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DocumentChunksResponse:
    """Return a document and its indexed chunks with citation metadata."""
    doc, chunks = document_service.get_document_with_chunks(
        db=db,
        user_id=current_user.id,
        document_id=document_id,
    )
    return DocumentChunksResponse(
        document=DocumentOut.model_validate(doc),
        chunks=[DocumentChunkOut.model_validate(c) for c in chunks],
    )


@router.delete("/{document_id}", response_model=DeleteDocumentResponse)
def delete_document(
    document_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DeleteDocumentResponse:
    """Delete an uploaded document, its SQLite chunks, and its ChromaDB vectors."""
    deleted_chunks = document_service.delete_document(
        db=db,
        user_id=current_user.id,
        document_id=document_id,
    )
    return DeleteDocumentResponse(
        deleted_document_id=document_id,
        deleted_chunks_count=deleted_chunks,
        message="Document and associated vector embeddings deleted successfully.",
    )
