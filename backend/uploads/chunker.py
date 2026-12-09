"""Page-preserving overlapping text chunker for RAG indexing."""

from dataclasses import dataclass
from typing import List, Optional

from backend.config import get_settings
from backend.uploads.parser import ParsedPage


@dataclass(frozen=True)
class TextChunk:
    """Normalized chunk ready for embedding and metadata storage."""

    chunk_index: int
    filename: str
    page_number: int
    document_type: str
    content: str
    token_count: int
    topic_name: Optional[str] = None
    subtopic_name: Optional[str] = None


def _estimate_tokens(text: str) -> int:
    """Approximate LLM token count from word count."""
    return max(1, int(len(text.split()) * 1.3))


def _split_long_paragraph(
    paragraph: str,
    target_words: int,
    overlap_words: int,
) -> List[str]:
    """Split an oversized paragraph with a sliding word window."""
    words = paragraph.split()
    if len(words) <= target_words:
        return [paragraph]

    slices: List[str] = []
    step = max(1, target_words - overlap_words)
    for start in range(0, len(words), step):
        segment = " ".join(words[start : start + target_words]).strip()
        if segment:
            slices.append(segment)
        if start + target_words >= len(words):
            break
    return slices


def chunk_pages(
    pages: List[ParsedPage],
    filename: str,
    document_type: str,
) -> List[TextChunk]:
    """Convert parsed pages into overlapping chunks with full citation metadata."""
    settings = get_settings()
    target_words = settings.chunk_target_words
    overlap_words = min(settings.chunk_overlap_words, max(0, target_words // 3))

    chunks: List[TextChunk] = []
    global_index = 0

    for page in pages:
        paragraphs = [p.strip() for p in page.text.split("\n\n") if p.strip()]
        if not paragraphs:
            continue

        current_words: List[str] = []

        for paragraph in paragraphs:
            p_words = paragraph.split()
            if len(p_words) > target_words:
                if current_words:
                    chunk_text = " ".join(current_words).strip()
                    chunks.append(
                        TextChunk(
                            chunk_index=global_index,
                            filename=filename,
                            page_number=page.page_number,
                            document_type=document_type,
                            content=chunk_text,
                            token_count=_estimate_tokens(chunk_text),
                        )
                    )
                    global_index += 1
                    current_words = current_words[-overlap_words:] if overlap_words else []

                for sub_slice in _split_long_paragraph(paragraph, target_words, overlap_words):
                    chunks.append(
                        TextChunk(
                            chunk_index=global_index,
                            filename=filename,
                            page_number=page.page_number,
                            document_type=document_type,
                            content=sub_slice,
                            token_count=_estimate_tokens(sub_slice),
                        )
                    )
                    global_index += 1
                current_words = sub_slice.split()[-overlap_words:] if overlap_words else []
                continue

            if len(current_words) + len(p_words) > target_words and current_words:
                chunk_text = " ".join(current_words).strip()
                chunks.append(
                    TextChunk(
                        chunk_index=global_index,
                        filename=filename,
                        page_number=page.page_number,
                        document_type=document_type,
                        content=chunk_text,
                        token_count=_estimate_tokens(chunk_text),
                    )
                )
                global_index += 1
                overlap_tail = current_words[-overlap_words:] if overlap_words else []
                current_words = overlap_tail + p_words
            else:
                current_words.extend(p_words)

        if current_words:
            chunk_text = " ".join(current_words).strip()
            chunks.append(
                TextChunk(
                    chunk_index=global_index,
                    filename=filename,
                    page_number=page.page_number,
                    document_type=document_type,
                    content=chunk_text,
                    token_count=_estimate_tokens(chunk_text),
                )
            )
            global_index += 1

    return chunks
