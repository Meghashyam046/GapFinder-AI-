"""Document ingestion, chunking, indexing, and lifecycle service."""

import uuid
from pathlib import Path
from typing import List

from fastapi import UploadFile
from sqlalchemy.orm import Session

from backend.config import get_settings
from backend.embeddings.gemini_embedder import gemini_embedder
from backend.models.document import (
    Document,
    DocumentChunk,
    DocumentType,
    ProcessingStatus,
)
from backend.rag.vector_store import vector_store
from backend.uploads.chunker import chunk_pages
from backend.uploads.parser import parse_document
from backend.uploads.validator import validate_upload_file
from backend.utils.exceptions import ResourceNotFoundError, ValidationError


class DocumentService:
    """Manages uploaded study materials across SQLite, disk storage, and ChromaDB."""

    async def upload_and_index(
        self,
        db: Session,
        user_id: int,
        file: UploadFile,
        document_type: DocumentType,
    ) -> Document:
        """Validate, store, parse, chunk, embed, and index an uploaded document."""
        settings = get_settings()
        safe_filename, file_type, raw_bytes = await validate_upload_file(file)

        user_dir = Path(settings.upload_dir) / f"user_{user_id}"
        user_dir.mkdir(parents=True, exist_ok=True)
        unique_name = f"{uuid.uuid4().hex}_{safe_filename}"
        stored_path = user_dir / unique_name
        stored_path.write_bytes(raw_bytes)

        document = Document(
            user_id=user_id,
            filename=safe_filename,
            stored_path=str(stored_path),
            file_type=file_type,
            document_type=document_type,
            file_size_bytes=len(raw_bytes),
            page_count=0,
            chunk_count=0,
            processing_status=ProcessingStatus.PENDING,
        )
        db.add(document)
        db.commit()
        db.refresh(document)

        try:
            pages = parse_document(str(stored_path), file_type)
            chunks = chunk_pages(
                pages=pages,
                filename=safe_filename,
                document_type=document_type.value,
            )
            if not chunks:
                raise ValidationError("No indexable text chunks could be extracted from file.")

            chunk_texts = [chunk.content for chunk in chunks]
            embeddings = gemini_embedder.embed_documents(chunk_texts)
            if len(embeddings) != len(chunks):
                raise ValidationError("Embedding count mismatch during document indexing.")

            chroma_ids: List[str] = []
            metadatas = []
            db_chunk_rows: List[DocumentChunk] = []

            for chunk in chunks:
                chroma_id = f"u{user_id}_d{document.id}_c{chunk.chunk_index}_{uuid.uuid4().hex[:8]}"
                chroma_ids.append(chroma_id)
                metadatas.append(
                    {
                        "user_id": int(user_id),
                        "document_id": int(document.id),
                        "filename": chunk.filename,
                        "page_number": int(chunk.page_number),
                        "document_type": chunk.document_type,
                        "chunk_index": int(chunk.chunk_index),
                    }
                )
                db_chunk_rows.append(
                    DocumentChunk(
                        document_id=document.id,
                        user_id=user_id,
                        chroma_id=chroma_id,
                        filename=chunk.filename,
                        page_number=chunk.page_number,
                        document_type=chunk.document_type,
                        topic_name=chunk.topic_name,
                        subtopic_name=chunk.subtopic_name,
                        chunk_index=chunk.chunk_index,
                        content=chunk.content,
                        token_count=chunk.token_count,
                    )
                )

            vector_store.add_chunks(
                ids=chroma_ids,
                embeddings=embeddings,
                documents=chunk_texts,
                metadatas=metadatas,
            )

            db.add_all(db_chunk_rows)
            document.page_count = max(p.page_number for p in pages)
            document.chunk_count = len(db_chunk_rows)
            document.processing_status = ProcessingStatus.INDEXED
            document.error_message = None
            db.commit()
            db.refresh(document)
            return document

        except Exception as exc:
            document.processing_status = ProcessingStatus.FAILED
            document.error_message = str(exc)[:1000]
            db.commit()
            raise

    def list_documents(self, db: Session, user_id: int) -> List[Document]:
        """Return all uploaded documents for the authenticated student."""
        return (
            db.query(Document)
            .filter(Document.user_id == user_id)
            .order_by(Document.created_at.desc())
            .all()
        )

    def get_document_with_chunks(
        self,
        db: Session,
        user_id: int,
        document_id: int,
    ) -> tuple[Document, List[DocumentChunk]]:
        """Return a document and its ordered extracted chunks."""
        document = (
            db.query(Document)
            .filter(Document.id == document_id, Document.user_id == user_id)
            .first()
        )
        if document is None:
            raise ResourceNotFoundError("Document was not found.")

        chunks = (
            db.query(DocumentChunk)
            .filter(
                DocumentChunk.document_id == document.id,
                DocumentChunk.user_id == user_id,
            )
            .order_by(DocumentChunk.chunk_index)
            .all()
        )
        return document, chunks

    def delete_document(self, db: Session, user_id: int, document_id: int) -> int:
        """Delete a document from ChromaDB, local disk, and SQLite."""
        document = (
            db.query(Document)
            .filter(Document.id == document_id, Document.user_id == user_id)
            .first()
        )
        if document is None:
            raise ResourceNotFoundError("Document was not found.")

        chunk_count = (
            db.query(DocumentChunk)
            .filter(
                DocumentChunk.document_id == document.id,
                DocumentChunk.user_id == user_id,
            )
            .count()
        )

        vector_store.delete_document_chunks(user_id=user_id, document_id=document.id)

        stored_file = Path(document.stored_path)
        if stored_file.exists() and stored_file.is_file():
            stored_file.unlink(missing_ok=True)

        db.delete(document)
        db.commit()
        return chunk_count


document_service = DocumentService()
