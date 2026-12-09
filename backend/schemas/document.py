"""Pydantic schemas for uploaded study materials and document chunks."""

from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, ConfigDict

from backend.models.document import DocumentType, ProcessingStatus


class DocumentOut(BaseModel):
    """Serialized uploaded document metadata."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    filename: str
    file_type: str
    document_type: DocumentType
    file_size_bytes: int
    page_count: int
    chunk_count: int
    processing_status: ProcessingStatus
    error_message: Optional[str] = None
    created_at: datetime


class DocumentListResponse(BaseModel):
    """List of documents belonging to the authenticated student."""

    documents: List[DocumentOut]
    total_count: int


class DocumentChunkOut(BaseModel):
    """Serialized chunk with grounded citation metadata."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    document_id: int
    topic_id: Optional[int] = None
    chroma_id: str
    filename: str
    page_number: int
    document_type: str
    topic_name: Optional[str] = None
    subtopic_name: Optional[str] = None
    chunk_index: int
    content: str
    token_count: int


class DocumentChunksResponse(BaseModel):
    """Paginated or full chunk inspection response for a document."""

    document: DocumentOut
    chunks: List[DocumentChunkOut]


class DeleteDocumentResponse(BaseModel):
    """Confirmation payload after deleting a document and its vectors."""

    deleted_document_id: int
    deleted_chunks_count: int
    message: str
