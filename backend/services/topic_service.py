"""Syllabus topic hierarchy extraction and past-paper frequency mapping service."""

from collections import defaultdict
from typing import Dict, List, Optional

from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from backend.models.document import Document, DocumentChunk, DocumentType, ProcessingStatus
from backend.models.topic import Topic
from backend.rag.generator import grounded_generator
from backend.rag.retriever import RetrievedChunk
from backend.rag.vector_store import vector_store
from backend.schemas.topic import (
    SubtopicOut,
    TopicCitationOut,
    TopicDetailResponse,
    TopicMapResponse,
    TopicNodeOut,
)
from backend.utils.exceptions import InsufficientContextError, ResourceNotFoundError


class _ExtractedSubtopic(BaseModel):
    name: str
    description: str
    supporting_chunk_ids: List[int] = Field(default_factory=list)


class _ExtractedTopic(BaseModel):
    name: str
    description: str
    subtopics: List[_ExtractedSubtopic] = Field(default_factory=list)
    supporting_chunk_ids: List[int] = Field(default_factory=list)


class _TopicExtractionPayload(BaseModel):
    topics: List[_ExtractedTopic] = Field(min_length=1)


class _PastPaperMappingItem(BaseModel):
    chunk_id: int
    matched_topic_names: List[str] = Field(default_factory=list)


class _PastPaperMappingPayload(BaseModel):
    mappings: List[_PastPaperMappingItem] = Field(default_factory=list)


def _to_retrieved(chunks: List[DocumentChunk]) -> List[RetrievedChunk]:
    return [
        RetrievedChunk(
            chunk_id=c.id,
            chroma_id=c.chroma_id,
            document_id=c.document_id,
            filename=c.filename,
            page_number=c.page_number,
            document_type=c.document_type,
            topic_name=c.topic_name,
            subtopic_name=c.subtopic_name,
            content=c.content,
            similarity=1.0,
        )
        for c in chunks
    ]


class TopicService:
    """Extracts syllabus hierarchies and maps past-paper question frequencies."""

    def generate_topic_map(
        self,
        db: Session,
        user_id: int,
        document_ids: Optional[List[int]] = None,
        force_rebuild: bool = True,
    ) -> TopicMapResponse:
        """Build a Topic -> Subtopic tree and compute past-paper exam weightages."""
        doc_query = db.query(Document).filter(
            Document.user_id == user_id,
            Document.processing_status == ProcessingStatus.INDEXED,
        )
        if document_ids:
            doc_query = doc_query.filter(Document.id.in_(document_ids))

        docs = doc_query.all()
        if not docs:
            raise InsufficientContextError(
                "Upload and index at least one study document before generating a Topic Map."
            )

        target_doc_ids = [d.id for d in docs]
        all_chunks = (
            db.query(DocumentChunk)
            .filter(
                DocumentChunk.user_id == user_id,
                DocumentChunk.document_id.in_(target_doc_ids),
            )
            .order_by(DocumentChunk.document_id, DocumentChunk.chunk_index)
            .all()
        )
        if not all_chunks:
            raise InsufficientContextError("No indexed text chunks were found for topic extraction.")

        # Prioritize syllabus chunks first, then notes & textbooks.
        syllabus_chunks = [c for c in all_chunks if c.document_type == DocumentType.SYLLABUS.value]
        core_chunks = [
            c
            for c in all_chunks
            if c.document_type in {DocumentType.NOTES.value, DocumentType.TEXTBOOK.value}
        ]
        past_paper_chunks = [
            c for c in all_chunks if c.document_type == DocumentType.PAST_PAPER.value
        ]

        extraction_pool = (syllabus_chunks + core_chunks + past_paper_chunks)[:18]
        retrieved_pool = _to_retrieved(extraction_pool)

        extraction_prompt = (
            "Analyze the retrieved study material chunks and extract a clean syllabus Topic -> Subtopic hierarchy.\n"
            "Requirements:\n"
            "1. Extract 3 to 10 distinct parent topics grounded ONLY in the retrieved chunks.\n"
            "2. Under each topic, list 2 to 5 concrete subtopics found in the chunks.\n"
            "3. Attach the exact integer CHUNK_ID(s) supporting each topic and subtopic in 'supporting_chunk_ids'.\n"
            "4. Write concise 1-sentence descriptions strictly based on the text."
        )
        extracted = grounded_generator.generate_structured(
            chunks=retrieved_pool,
            prompt=extraction_prompt,
            response_schema=_TopicExtractionPayload,
        )

        # Map past paper chunks to extracted topics when past papers exist.
        topic_names = [t.name.strip() for t in extracted.topics if t.name.strip()]
        frequency_by_topic: Dict[str, int] = defaultdict(int)

        if past_paper_chunks and topic_names:
            pp_pool = _to_retrieved(past_paper_chunks[:18])
            pp_prompt = (
                "Map each past-paper chunk below to one or more of these extracted syllabus topics:\n"
                f"{', '.join(topic_names)}\n\n"
                "For every chunk, return its integer CHUNK_ID and the matching topic name(s) from the list above "
                "ONLY if the chunk genuinely tests or references that topic."
            )
            pp_mapping = grounded_generator.generate_structured(
                chunks=pp_pool,
                prompt=pp_prompt,
                response_schema=_PastPaperMappingPayload,
            )
            valid_lookup = {name.lower(): name for name in topic_names}
            for item in pp_mapping.mappings:
                for raw_name in item.matched_topic_names:
                    canonical = valid_lookup.get(raw_name.strip().lower())
                    if canonical:
                        frequency_by_topic[canonical] += 1

        if force_rebuild:
            db.query(DocumentChunk).filter(DocumentChunk.user_id == user_id).update(
                {"topic_id": None, "topic_name": None, "subtopic_name": None}
            )
            db.query(Topic).filter(Topic.user_id == user_id).delete()
            db.flush()

        chunk_by_id: Dict[int, DocumentChunk] = {c.id: c for c in all_chunks}

        # Compute normalized exam_weightage from past-paper frequency + supporting chunk density.
        raw_scores: List[float] = []
        for t in extracted.topics:
            freq = frequency_by_topic.get(t.name.strip(), 0)
            support_count = max(1, len(t.supporting_chunk_ids) + sum(len(s.supporting_chunk_ids) for s in t.subtopics))
            raw_scores.append((freq * 3.0) + float(support_count))

        score_sum = sum(raw_scores) or 1.0

        for idx, topic_item in enumerate(extracted.topics):
            topic_name = topic_item.name.strip()
            freq = frequency_by_topic.get(topic_name, 0)
            weightage = round(max(0.05, raw_scores[idx] / score_sum), 4)

            topic_chunk_ids = [cid for cid in topic_item.supporting_chunk_ids if cid in chunk_by_id]
            source_doc_ids = sorted({chunk_by_id[cid].document_id for cid in topic_chunk_ids})
            if not source_doc_ids:
                source_doc_ids = target_doc_ids

            parent_topic = Topic(
                user_id=user_id,
                parent_topic_id=None,
                name=topic_name[:200],
                description=topic_item.description.strip(),
                past_paper_frequency=freq,
                exam_weightage=weightage,
                source_document_ids=source_doc_ids,
            )
            db.add(parent_topic)
            db.flush()

            parent_chroma_ids: List[str] = []
            for cid in topic_chunk_ids:
                chunk_row = chunk_by_id[cid]
                chunk_row.topic_id = parent_topic.id
                chunk_row.topic_name = parent_topic.name
                parent_chroma_ids.append(chunk_row.chroma_id)

            if parent_chroma_ids:
                vector_store.update_chunk_topic_metadata(
                    chroma_ids=parent_chroma_ids,
                    topic_id=parent_topic.id,
                    topic_name=parent_topic.name,
                )

            sub_count = max(1, len(topic_item.subtopics))
            sub_weightage = round(weightage / sub_count, 4)

            for sub_item in topic_item.subtopics:
                sub_name = sub_item.name.strip()
                sub_chunk_ids = [cid for cid in sub_item.supporting_chunk_ids if cid in chunk_by_id]
                sub_doc_ids = sorted({chunk_by_id[cid].document_id for cid in sub_chunk_ids}) or source_doc_ids

                sub_topic = Topic(
                    user_id=user_id,
                    parent_topic_id=parent_topic.id,
                    name=sub_name[:200],
                    description=sub_item.description.strip(),
                    past_paper_frequency=freq,
                    exam_weightage=sub_weightage,
                    source_document_ids=sub_doc_ids,
                )
                db.add(sub_topic)
                db.flush()

                sub_chroma_ids: List[str] = []
                for cid in sub_chunk_ids:
                    chunk_row = chunk_by_id[cid]
                    chunk_row.topic_id = sub_topic.id
                    chunk_row.topic_name = parent_topic.name
                    chunk_row.subtopic_name = sub_topic.name
                    sub_chroma_ids.append(chunk_row.chroma_id)

                if sub_chroma_ids:
                    vector_store.update_chunk_topic_metadata(
                        chroma_ids=sub_chroma_ids,
                        topic_id=sub_topic.id,
                        topic_name=parent_topic.name,
                        subtopic_name=sub_topic.name,
                    )

        db.commit()
        return self.get_topic_map(db=db, user_id=user_id)

    def get_topic_map(self, db: Session, user_id: int) -> TopicMapResponse:
        """Return nested Topic -> Subtopic tree with chunk counts and past-paper stats."""
        all_topics = (
            db.query(Topic)
            .filter(Topic.user_id == user_id)
            .order_by(Topic.exam_weightage.desc(), Topic.id)
            .all()
        )
        chunk_counts_rows = (
            db.query(DocumentChunk.topic_id)
            .filter(DocumentChunk.user_id == user_id, DocumentChunk.topic_id.isnot(None))
            .all()
        )
        counts_by_topic: Dict[int, int] = defaultdict(int)
        for (tid,) in chunk_counts_rows:
            if tid is not None:
                counts_by_topic[tid] += 1

        children_by_parent: Dict[int, List[SubtopicOut]] = defaultdict(list)
        total_subtopics = 0
        for t in all_topics:
            if t.parent_topic_id is not None:
                total_subtopics += 1
                children_by_parent[t.parent_topic_id].append(
                    SubtopicOut(
                        id=t.id,
                        parent_topic_id=t.parent_topic_id,
                        name=t.name,
                        description=t.description,
                        past_paper_frequency=t.past_paper_frequency,
                        exam_weightage=t.exam_weightage,
                        source_document_ids=t.source_document_ids or [],
                        chunk_count=counts_by_topic.get(t.id, 0),
                        created_at=t.created_at,
                    )
                )

        parent_nodes: List[TopicNodeOut] = []
        for t in all_topics:
            if t.parent_topic_id is None:
                subs = children_by_parent.get(t.id, [])
                total_topic_chunks = counts_by_topic.get(t.id, 0) + sum(s.chunk_count for s in subs)
                parent_nodes.append(
                    TopicNodeOut(
                        id=t.id,
                        parent_topic_id=None,
                        name=t.name,
                        description=t.description,
                        past_paper_frequency=t.past_paper_frequency,
                        exam_weightage=t.exam_weightage,
                        source_document_ids=t.source_document_ids or [],
                        chunk_count=total_topic_chunks,
                        subtopics=subs,
                        created_at=t.created_at,
                    )
                )

        past_papers_count = (
            db.query(Document)
            .filter(
                Document.user_id == user_id,
                Document.document_type == DocumentType.PAST_PAPER,
                Document.processing_status == ProcessingStatus.INDEXED,
            )
            .count()
        )

        return TopicMapResponse(
            topics=parent_nodes,
            total_topics=len(parent_nodes),
            total_subtopics=total_subtopics,
            past_papers_analyzed=past_papers_count,
        )

    def get_topic_detail(
        self,
        db: Session,
        user_id: int,
        topic_id: int,
    ) -> TopicDetailResponse:
        """Return a single topic node with supporting document citations."""
        topic_map = self.get_topic_map(db=db, user_id=user_id)
        matched_node = next((t for t in topic_map.topics if t.id == topic_id), None)
        if matched_node is None:
            topic_row = (
                db.query(Topic)
                .filter(Topic.id == topic_id, Topic.user_id == user_id)
                .first()
            )
            if topic_row is None:
                raise ResourceNotFoundError("Topic was not found.")
            matched_node = TopicNodeOut(
                id=topic_row.id,
                parent_topic_id=topic_row.parent_topic_id,
                name=topic_row.name,
                description=topic_row.description,
                past_paper_frequency=topic_row.past_paper_frequency,
                exam_weightage=topic_row.exam_weightage,
                source_document_ids=topic_row.source_document_ids or [],
                chunk_count=0,
                subtopics=[],
                created_at=topic_row.created_at,
            )

        target_ids = [matched_node.id] + [s.id for s in matched_node.subtopics]
        chunks = (
            db.query(DocumentChunk)
            .filter(
                DocumentChunk.user_id == user_id,
                DocumentChunk.topic_id.in_(target_ids),
            )
            .order_by(DocumentChunk.document_id, DocumentChunk.page_number)
            .limit(8)
            .all()
        )
        passages = [
            TopicCitationOut(
                chunk_id=c.id,
                filename=c.filename,
                page_number=c.page_number,
                document_type=c.document_type,
                excerpt=(c.content[:240].rstrip() + "...") if len(c.content) > 240 else c.content,
            )
            for c in chunks
        ]
        return TopicDetailResponse(topic=matched_node, supporting_passages=passages)


topic_service = TopicService()
