"""Persistent ChromaDB vector store manager with strict user-scoped filtering."""

from dataclasses import dataclass
from typing import Any, Dict, List, Optional

import chromadb
from chromadb.api.models.Collection import Collection

from backend.config import get_settings


@dataclass(frozen=True)
class VectorSearchHit:
    """Single similarity search hit returned by ChromaDB."""

    chroma_id: str
    content: str
    similarity: float
    metadata: Dict[str, Any]


class ChromaVectorStore:
    """Manages persistent ChromaDB collections for study document chunks."""

    def __init__(self) -> None:
        self._settings = get_settings()
        self._client: Optional[chromadb.PersistentClient] = None
        self._collection: Optional[Collection] = None

    def _get_collection(self) -> Collection:
        if self._client is None:
            self._settings.ensure_directories()
            self._client = chromadb.PersistentClient(path=self._settings.chroma_persist_dir)
        if self._collection is None:
            self._collection = self._client.get_or_create_collection(
                name=self._settings.chroma_collection_name,
                metadata={"hnsw:space": "cosine"},
            )
        return self._collection

    @staticmethod
    def _build_where_filter(
        user_id: int,
        document_id: Optional[int] = None,
        topic_id: Optional[int] = None,
        document_type: Optional[str] = None,
    ) -> Dict[str, Any]:
        conditions: List[Dict[str, Any]] = [{"user_id": int(user_id)}]
        if document_id is not None:
            conditions.append({"document_id": int(document_id)})
        if topic_id is not None:
            conditions.append({"topic_id": int(topic_id)})
        if document_type is not None:
            conditions.append({"document_type": str(document_type)})

        if len(conditions) == 1:
            return conditions[0]
        return {"$and": conditions}

    def add_chunks(
        self,
        ids: List[str],
        embeddings: List[List[float]],
        documents: List[str],
        metadatas: List[Dict[str, Any]],
    ) -> None:
        """Upsert embedded study chunks and sanitized metadata into ChromaDB."""
        if not ids:
            return
        collection = self._get_collection()
        sanitized_meta = [
            {k: v for k, v in meta.items() if v is not None}
            for meta in metadatas
        ]
        collection.upsert(
            ids=ids,
            embeddings=embeddings,
            documents=documents,
            metadatas=sanitized_meta,
        )

    def update_chunk_topic_metadata(
        self,
        chroma_ids: List[str],
        topic_id: int,
        topic_name: str,
        subtopic_name: Optional[str] = None,
    ) -> None:
        """Attach mapped topic/subtopic metadata to existing vectors."""
        if not chroma_ids:
            return
        collection = self._get_collection()
        existing = collection.get(ids=chroma_ids, include=["metadatas"])
        found_ids = existing.get("ids") or []
        found_metas = existing.get("metadatas") or []
        if not found_ids:
            return

        updated_metas: List[Dict[str, Any]] = []
        for meta in found_metas:
            merged = dict(meta or {})
            merged["topic_id"] = int(topic_id)
            merged["topic_name"] = topic_name
            if subtopic_name:
                merged["subtopic_name"] = subtopic_name
            updated_metas.append(merged)

        collection.update(ids=found_ids, metadatas=updated_metas)

    def query_chunks(
        self,
        query_embedding: List[float],
        user_id: int,
        top_k: int = 6,
        document_id: Optional[int] = None,
        topic_id: Optional[int] = None,
        document_type: Optional[str] = None,
    ) -> List[VectorSearchHit]:
        """Search user-owned chunks by cosine similarity."""
        collection = self._get_collection()
        where_filter = self._build_where_filter(
            user_id=user_id,
            document_id=document_id,
            topic_id=topic_id,
            document_type=document_type,
        )

        # Count matching records to avoid ChromaDB n_results > collection subset errors.
        matching = collection.get(where=where_filter, include=[])
        available_count = len(matching.get("ids") or [])
        if available_count == 0:
            return []

        n_results = min(max(1, top_k), available_count)
        results = collection.query(
            query_embeddings=[query_embedding],
            n_results=n_results,
            where=where_filter,
            include=["documents", "metadatas", "distances"],
        )

        ids_batch = (results.get("ids") or [[]])[0]
        docs_batch = (results.get("documents") or [[]])[0]
        metas_batch = (results.get("metadatas") or [[]])[0]
        distances_batch = (results.get("distances") or [[]])[0]

        hits: List[VectorSearchHit] = []
        for cid, doc, meta, dist in zip(ids_batch, docs_batch, metas_batch, distances_batch):
            similarity = max(0.0, min(1.0, 1.0 - float(dist)))
            hits.append(
                VectorSearchHit(
                    chroma_id=str(cid),
                    content=str(doc or ""),
                    similarity=similarity,
                    metadata=dict(meta or {}),
                )
            )
        return hits

    def delete_document_chunks(self, user_id: int, document_id: int) -> None:
        """Delete all vectors belonging to a specific user document."""
        collection = self._get_collection()
        where_filter = self._build_where_filter(user_id=user_id, document_id=document_id)
        existing = collection.get(where=where_filter, include=[])
        ids_to_delete = existing.get("ids") or []
        if ids_to_delete:
            collection.delete(ids=ids_to_delete)


vector_store = ChromaVectorStore()
