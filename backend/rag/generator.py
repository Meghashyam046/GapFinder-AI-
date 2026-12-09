"""Strictly grounded Gemini generator requiring retrieved study chunks."""

from typing import List, Optional, Type, TypeVar

from pydantic import BaseModel

from backend.rag.retriever import RetrievedChunk
from backend.schemas.quiz import CitationSchema
from backend.utils.exceptions import InsufficientContextError
from backend.utils.gemini_client import gemini_client

T = TypeVar("T", bound=BaseModel)

STRICT_GROUNDED_SYSTEM_INSTRUCTION = (
    "You are GapFinder AI, a clinical diagnostic study assistant. "
    "You MUST rely EXCLUSIVELY on the provided retrieved study material chunks. "
    "NEVER use outside knowledge, internet facts, or unstated assumptions. "
    "If the retrieved passages do not contain enough evidence to answer a point, "
    "explicitly state that the uploaded materials do not cover it. "
    "Every claim, question, evaluation, or explanation MUST cite the exact supporting chunk_id(s)."
)


def format_retrieved_context(chunks: List[RetrievedChunk]) -> str:
    """Format retrieved chunks into an explicit, citable context block."""
    if not chunks:
        raise InsufficientContextError()

    sections: List[str] = []
    for chunk in chunks:
        topic_label = chunk.topic_name or "General"
        sections.append(
            f"[CHUNK_ID={chunk.chunk_id} | Source: {chunk.filename} | "
            f"Page: {chunk.page_number} | Type: {chunk.document_type} | Topic: {topic_label}]\n"
            f"{chunk.content}"
        )
    return "\n\n---\n\n".join(sections)


def resolve_citations(
    cited_chunk_ids: List[int],
    available_chunks: List[RetrievedChunk],
) -> List[CitationSchema]:
    """Map cited chunk IDs to verified CitationSchema objects from retrieved chunks."""
    if not available_chunks:
        raise InsufficientContextError()

    chunk_map = {chunk.chunk_id: chunk for chunk in available_chunks}
    citations: List[CitationSchema] = []
    seen_ids: set[int] = set()

    for cid in cited_chunk_ids:
        if cid in chunk_map and cid not in seen_ids:
            citations.append(chunk_map[cid].to_citation())
            seen_ids.add(cid)

    # Guarantee at least the highest-ranked retrieved chunk citation is attached.
    if not citations:
        citations.append(available_chunks[0].to_citation())

    return citations


class GroundedGenerator:
    """Executes Gemini generation strictly over verified retrieved chunks."""

    def generate_structured(
        self,
        chunks: List[RetrievedChunk],
        prompt: str,
        response_schema: Type[T],
        extra_system_instruction: Optional[str] = None,
    ) -> T:
        """Run structured JSON generation bound strictly to retrieved chunks."""
        context_block = format_retrieved_context(chunks)
        system_prompt = STRICT_GROUNDED_SYSTEM_INSTRUCTION
        if extra_system_instruction:
            system_prompt = f"{system_prompt}\n\n{extra_system_instruction}"

        full_prompt = (
            f"RETRIEVED STUDY MATERIAL CHUNKS:\n\n{context_block}\n\n"
            f"---\n\nTASK:\n{prompt}"
        )
        return gemini_client.generate_json(
            prompt=full_prompt,
            response_schema=response_schema,
            system_instruction=system_prompt,
        )

    def generate_text(
        self,
        chunks: List[RetrievedChunk],
        prompt: str,
        extra_system_instruction: Optional[str] = None,
    ) -> str:
        """Run plain-text generation bound strictly to retrieved chunks."""
        context_block = format_retrieved_context(chunks)
        system_prompt = STRICT_GROUNDED_SYSTEM_INSTRUCTION
        if extra_system_instruction:
            system_prompt = f"{system_prompt}\n\n{extra_system_instruction}"

        full_prompt = (
            f"RETRIEVED STUDY MATERIAL CHUNKS:\n\n{context_block}\n\n"
            f"---\n\nTASK:\n{prompt}"
        )
        return gemini_client.generate_text(
            prompt=full_prompt,
            system_instruction=system_prompt,
        )


grounded_generator = GroundedGenerator()
