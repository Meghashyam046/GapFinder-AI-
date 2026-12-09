"""File validation and sanitization for uploaded PDF and TXT study materials."""

import re
from pathlib import Path
from typing import Tuple

from fastapi import UploadFile

from backend.config import get_settings
from backend.utils.exceptions import ValidationError

_SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9._-]+")


def sanitize_filename(raw_filename: str) -> str:
    """Strip directory paths and unsafe characters from an uploaded filename."""
    base_name = Path(raw_filename or "document").name.strip()
    cleaned = _SAFE_FILENAME_RE.sub("_", base_name).strip("._")
    return cleaned or "study_material"


async def validate_upload_file(file: UploadFile) -> Tuple[str, str, bytes]:
    """
    Validate extension, size, and file signature of an uploaded document.

    Returns:
        Tuple of (sanitized_filename, normalized_file_type, file_bytes)
    """
    settings = get_settings()

    if not file.filename:
        raise ValidationError("Uploaded file must have a valid filename.")

    ext = Path(file.filename).suffix.lower()
    if ext not in settings.allowed_extensions:
        raise ValidationError(
            f"Unsupported file extension '{ext}'. Only .pdf and .txt files are allowed."
        )

    raw_bytes = await file.read()
    if not raw_bytes:
        raise ValidationError("Uploaded file is empty.")

    if len(raw_bytes) > settings.max_upload_size_bytes:
        raise ValidationError(
            f"File exceeds maximum allowed size of {settings.max_upload_size_mb} MB."
        )

    file_type = ext.lstrip(".")
    if file_type == "pdf":
        if not raw_bytes.lstrip().startswith(b"%PDF-"):
            raise ValidationError("Invalid PDF signature. The file appears corrupted or spoofed.")
    elif file_type == "txt":
        if b"\x00" in raw_bytes:
            raise ValidationError("Invalid TXT file. Binary content is not permitted.")
        try:
            raw_bytes.decode("utf-8")
        except UnicodeDecodeError:
            try:
                raw_bytes.decode("latin-1")
            except UnicodeDecodeError as exc:
                raise ValidationError("Text file encoding could not be decoded.") from exc

    safe_name = sanitize_filename(file.filename)
    if not safe_name.lower().endswith(ext):
        safe_name = f"{safe_name}{ext}"

    return safe_name, file_type, raw_bytes
