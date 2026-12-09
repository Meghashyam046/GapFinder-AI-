"""Page-aware text extraction for PDF (PyMuPDF) and TXT study documents."""

import re
from dataclasses import dataclass
from typing import List

import fitz

from backend.utils.exceptions import ValidationError

_MULTI_SPACE_RE = re.compile(r"[ \t]+")
_MULTI_NEWLINE_RE = re.compile(r"\n{3,}")


@dataclass(frozen=True)
class ParsedPage:
    """Extracted text content for a single document page."""

    page_number: int
    text: str


def _normalize_text(raw: str) -> str:
    """Clean excessive whitespace while preserving paragraph structure."""
    text = raw.replace("\r\n", "\n").replace("\r", "\n")
    lines = [_MULTI_SPACE_RE.sub(" ", line).strip() for line in text.split("\n")]
    joined = "\n".join(lines)
    return _MULTI_NEWLINE_RE.sub("\n\n", joined).strip()


def extract_pages_from_pdf(file_path: str) -> List[ParsedPage]:
    """Extract non-empty, 1-indexed pages from a PDF file using PyMuPDF."""
    pages: List[ParsedPage] = []
    try:
        with fitz.open(file_path) as doc:
            for idx, page in enumerate(doc, start=1):
                cleaned = _normalize_text(page.get_text("text") or "")
                if cleaned:
                    pages.append(ParsedPage(page_number=idx, text=cleaned))
    except Exception as exc:
        raise ValidationError(f"Failed to parse PDF document: {exc}") from exc

    if not pages:
        raise ValidationError(
            "No extractable text was found in this PDF. Scanned image-only PDFs are not supported."
        )
    return pages


def extract_pages_from_txt(file_path: str) -> List[ParsedPage]:
    """Extract page-indexed sections from a plain-text file."""
    try:
        with open(file_path, "rb") as handle:
            raw_bytes = handle.read()
        try:
            decoded = raw_bytes.decode("utf-8")
        except UnicodeDecodeError:
            decoded = raw_bytes.decode("latin-1")
    except Exception as exc:
        raise ValidationError(f"Failed to read TXT document: {exc}") from exc

    if "\f" in decoded:
        raw_sections = decoded.split("\f")
        pages = [
            ParsedPage(page_number=i, text=_normalize_text(section))
            for i, section in enumerate(raw_sections, start=1)
            if _normalize_text(section)
        ]
    else:
        normalized = _normalize_text(decoded)
        if not normalized:
            raise ValidationError("Uploaded TXT file contains no readable text.")
        # Partition long plain-text files into ~800-word virtual pages for pinpoint citations.
        words = normalized.split()
        page_size = 800
        pages = []
        for idx, start in enumerate(range(0, len(words), page_size), start=1):
            section_text = " ".join(words[start : start + page_size]).strip()
            if section_text:
                pages.append(ParsedPage(page_number=idx, text=section_text))

    if not pages:
        raise ValidationError("Uploaded TXT file contains no readable text.")
    return pages


def parse_document(file_path: str, file_type: str) -> List[ParsedPage]:
    """Dispatch document extraction based on normalized file type."""
    normalized_type = file_type.lower().lstrip(".")
    if normalized_type == "pdf":
        return extract_pages_from_pdf(file_path)
    if normalized_type == "txt":
        return extract_pages_from_txt(file_path)
    raise ValidationError(f"Unsupported document format: {file_type}")
