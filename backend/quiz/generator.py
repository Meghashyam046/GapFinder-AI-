"""Grounded RAG diagnostic quiz generator."""

from typing import Dict, List, Literal, Optional

from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from backend.models.document import DocumentChunk
from backend.models.quiz import QuestionType, QuizAttempt, QuizDifficulty, QuizQuestion, QuizStatus
from backend.models.topic import Topic
from backend.rag.generator import grounded_generator, resolve_citations
from backend.rag.retriever import RetrievedChunk, strict_retriever
from backend.utils.exceptions import InsufficientContextError, ResourceNotFoundError


class _GeneratedQuestionItem(BaseModel):
    question_type: Literal["mcq", "short_answer"]
    question_text: str
    options: Optional[List[str]] = Field(
        default=None,
        description="Exactly 4 distinct choices for MCQ questions; null for short_answer.",
    )
    correct_answer: str
    rubric: Optional[str] = Field(
        default=None,
        description="Key grading criteria grounded in source chunks for short_answer.",
    )
    topic_name: Optional[str] = None
    cited_chunk_ids: List[int] = Field(default_factory=list, min_length=1)


class _GeneratedQuizPayload(BaseModel):
    title: str
    questions: List[_GeneratedQuestionItem] = Field(min_length=1)


class QuizGenerator:
    """Generates strictly grounded MCQ and Short Answer diagnostic quizzes."""

    def _gather_context_chunks(
        self,
        db: Session,
        user_id: int,
        topic: Optional[Topic],
        num_questions: int,
    ) -> List[RetrievedChunk]:
        """Retrieve diverse grounded chunks from ChromaDB for quiz generation."""
        top_k = min(14, max(6, num_questions * 2))

        if topic is not None:
            query_text = (
                f"{topic.name}: {topic.description or ''} "
                "key concepts, definitions, mechanisms, and exam questions"
            ).strip()
            chunks = strict_retriever.retrieve(
                db=db,
                user_id=user_id,
                query=query_text,
                top_k=top_k,
                topic_id=topic.id,
                min_similarity=0.15,
                require_non_empty=False,
            )
            if chunks:
                return chunks

            # Fall back to SQLite chunks directly linked to this topic or its subtopics.
            subtopic_ids = [st.id for st in topic.subtopics]
            target_topic_ids = [topic.id] + subtopic_ids
            db_chunks = (
                db.query(DocumentChunk)
                .filter(
                    DocumentChunk.user_id == user_id,
                    DocumentChunk.topic_id.in_(target_topic_ids),
                )
                .limit(top_k)
                .all()
            )
            if db_chunks:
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
                    for c in db_chunks
                ]

        # Cross-syllabus diagnostic retrieval across user's indexed materials.
        topics = db.query(Topic).filter(Topic.user_id == user_id).all()
        if topics:
            topic_summary = ", ".join(t.name for t in topics[:12])
            probe_query = f"Core concepts, definitions, principles, and past paper questions covering: {topic_summary}"
        else:
            probe_query = "Core concepts, definitions, theorems, examples, and key exam material"

        chunks = strict_retriever.retrieve(
            db=db,
            user_id=user_id,
            query=probe_query,
            top_k=top_k,
            min_similarity=0.1,
            require_non_empty=False,
        )
        if chunks:
            return chunks

        # Final deterministic check against SQLite chunks if vectors had low cosine overlap.
        fallback_chunks = (
            db.query(DocumentChunk)
            .filter(DocumentChunk.user_id == user_id)
            .order_by(DocumentChunk.document_id, DocumentChunk.chunk_index)
            .limit(top_k)
            .all()
        )
        if not fallback_chunks:
            raise InsufficientContextError(
                "No indexed study material chunks are available to generate a quiz. "
                "Please upload a PDF or TXT study document first."
            )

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
                similarity=0.5,
            )
            for c in fallback_chunks
        ]

    @staticmethod
    def _build_topic_lookup(db: Session, user_id: int) -> Dict[str, Topic]:
        topics = db.query(Topic).filter(Topic.user_id == user_id).all()
        return {t.name.strip().lower(): t for t in topics}

    def generate_quiz(
        self,
        db: Session,
        user_id: int,
        topic_id: Optional[int],
        num_questions: int,
        difficulty: QuizDifficulty,
        include_short_answer: bool,
    ) -> QuizAttempt:
        """Retrieve grounded chunks, generate questions via Gemini, and persist QuizAttempt."""
        target_topic: Optional[Topic] = None
        if topic_id is not None:
            target_topic = (
                db.query(Topic)
                .filter(Topic.id == topic_id, Topic.user_id == user_id)
                .first()
            )
            if target_topic is None:
                raise ResourceNotFoundError("Selected topic was not found.")

        chunks = self._gather_context_chunks(
            db=db,
            user_id=user_id,
            topic=target_topic,
            num_questions=num_questions,
        )

        topic_lookup = self._build_topic_lookup(db, user_id)
        available_topic_names = [t.name for t in topic_lookup.values()]

        if include_short_answer:
            short_count = max(1, num_questions // 3)
            mcq_count = max(1, num_questions - short_count)
            format_rule = (
                f"Generate exactly {num_questions} diagnostic questions: "
                f"{mcq_count} 'mcq' questions (each with exactly 4 concise options, where 'correct_answer' "
                f"matches one option text verbatim) and {short_count} 'short_answer' questions "
                f"(with 'options' set to null and a clear grading 'rubric')."
            )
        else:
            format_rule = (
                f"Generate exactly {num_questions} 'mcq' questions "
                "(each with exactly 4 distinct options, where 'correct_answer' matches one option text verbatim)."
            )

        topic_scope = (
            f"Focus strictly on topic '{target_topic.name}'."
            if target_topic
            else (
                f"Spread questions across these syllabus topics when supported by chunks: "
                f"{', '.join(available_topic_names)}."
                if available_topic_names
                else "Assign an accurate short topic_name to each question from the chunks."
            )
        )

        prompt = (
            f"Create a {difficulty.value} study diagnostic quiz.\n"
            f"{format_rule}\n"
            f"{topic_scope}\n"
            "STRICT RULES:\n"
            "1. Every question, option, correct_answer, and rubric MUST come ONLY from the retrieved chunks above.\n"
            "2. NEVER invent facts or use outside knowledge.\n"
            "3. Each question MUST include 'cited_chunk_ids' containing the exact integer CHUNK_ID(s) used.\n"
            "4. Set 'topic_name' to the closest matching syllabus topic name."
        )

        generated = grounded_generator.generate_structured(
            chunks=chunks,
            prompt=prompt,
            response_schema=_GeneratedQuizPayload,
        )

        questions_data = generated.questions[:num_questions]
        attempt_title = (
            f"{target_topic.name} Diagnostic"
            if target_topic
            else (generated.title.strip() or "Syllabus Diagnostic Quiz")
        )

        attempt = QuizAttempt(
            user_id=user_id,
            topic_id=target_topic.id if target_topic else None,
            title=attempt_title[:200],
            difficulty=difficulty,
            total_questions=len(questions_data),
            score=0.0,
            max_score=float(len(questions_data)),
            accuracy_pct=0.0,
            status=QuizStatus.IN_PROGRESS,
        )
        db.add(attempt)
        db.flush()

        for order_idx, item in enumerate(questions_data, start=1):
            q_type = (
                QuestionType.SHORT_ANSWER
                if item.question_type == "short_answer"
                else QuestionType.MCQ
            )
            options: Optional[List[str]] = None
            correct_answer = item.correct_answer.strip()

            if q_type == QuestionType.MCQ:
                raw_options = [opt.strip() for opt in (item.options or []) if opt and opt.strip()]
                if len(raw_options) < 2:
                    q_type = QuestionType.SHORT_ANSWER
                else:
                    options = raw_options[:4]
                    if correct_answer not in options:
                        options[0] = correct_answer

            resolved_topic_id: Optional[int] = target_topic.id if target_topic else None
            if resolved_topic_id is None and item.topic_name:
                matched = topic_lookup.get(item.topic_name.strip().lower())
                if matched:
                    resolved_topic_id = matched.id
                else:
                    # Substring fallback against existing syllabus topics.
                    lowered = item.topic_name.strip().lower()
                    for name_key, candidate in topic_lookup.items():
                        if lowered in name_key or name_key in lowered:
                            resolved_topic_id = candidate.id
                            break

            citations = [
                c.model_dump()
                for c in resolve_citations(item.cited_chunk_ids, chunks)
            ]

            question = QuizQuestion(
                attempt_id=attempt.id,
                topic_id=resolved_topic_id,
                question_order=order_idx,
                question_type=q_type,
                question_text=item.question_text.strip(),
                options_json=options,
                correct_answer=correct_answer,
                rubric=(item.rubric or "").strip() or None,
                citations_json=citations,
            )
            db.add(question)

        db.commit()
        db.refresh(attempt)
        return attempt


quiz_generator = QuizGenerator()
