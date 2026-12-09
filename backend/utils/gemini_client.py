"""Shared Google Gemini API client wrapper for generation and embeddings."""

import json
from typing import Any, List, Optional, Type, TypeVar

from google import genai
from google.genai import types
from pydantic import BaseModel
from tenacity import retry, retry_if_exception_type, stop_after_attempt, wait_exponential

from backend.config import get_settings
from backend.utils.exceptions import AIServiceError

T = TypeVar("T", bound=BaseModel)


class GeminiClient:
    """Thread-safe wrapper around the official google-genai SDK."""

    def __init__(self) -> None:
        self._settings = get_settings()
        self._client: Optional[genai.Client] = None

    def _get_client(self) -> genai.Client:
        if not self._settings.gemini_api_key:
            raise AIServiceError(
                "GEMINI_API_KEY is not configured on the server. "
                "Set it in the environment before calling AI endpoints."
            )
        if self._client is None:
            self._client = genai.Client(api_key=self._settings.gemini_api_key)
        return self._client

    @retry(
        stop=stop_after_attempt(3),
        wait=wait_exponential(multiplier=1, min=1, max=8),
        retry=retry_if_exception_type(Exception),
        reraise=True,
    )
    def generate_text(
        self,
        prompt: str,
        system_instruction: Optional[str] = None,
    ) -> str:
        """Generate grounded plain-text content via gemini-4-hydrogen."""
        client = self._get_client()
        try:
            config = (
                types.GenerateContentConfig(system_instruction=system_instruction)
                if system_instruction
                else None
            )
            response = client.models.generate_content(
                model=self._settings.gemini_generation_model,
                contents=prompt,
                config=config,
            )
            text = (response.text or "").strip()
            if not text:
                raise AIServiceError("Gemini returned an empty response.")
            return text
        except AIServiceError:
            raise
        except Exception as exc:
            raise AIServiceError(f"Gemini text generation failed: {exc}") from exc

    @retry(
        stop=stop_after_attempt(3),
        wait=wait_exponential(multiplier=1, min=1, max=8),
        retry=retry_if_exception_type(Exception),
        reraise=True,
    )
    def generate_json(
        self,
        prompt: str,
        response_schema: Type[T],
        system_instruction: Optional[str] = None,
    ) -> T:
        """Generate structured JSON conforming to a Pydantic model schema."""
        client = self._get_client()
        try:
            config = types.GenerateContentConfig(
                system_instruction=system_instruction,
                response_mime_type="application/json",
                response_schema=response_schema,
            )
            response = client.models.generate_content(
                model=self._settings.gemini_generation_model,
                contents=prompt,
                config=config,
            )
            raw_text = (response.text or "").strip()
            if not raw_text:
                raise AIServiceError("Gemini returned an empty structured response.")
            parsed: Any = json.loads(raw_text)
            return response_schema.model_validate(parsed)
        except AIServiceError:
            raise
        except Exception as exc:
            raise AIServiceError(f"Gemini structured generation failed: {exc}") from exc

    @retry(
        stop=stop_after_attempt(3),
        wait=wait_exponential(multiplier=1, min=1, max=8),
        retry=retry_if_exception_type(Exception),
        reraise=True,
    )
    def embed_texts(
        self,
        texts: List[str],
        task_type: str = "RETRIEVAL_DOCUMENT",
    ) -> List[List[float]]:
        """Generate dense embedding vectors using gemini-embedding-2."""
        if not texts:
            return []

        client = self._get_client()
        embeddings: List[List[float]] = []
        batch_size = 50

        try:
            for start in range(0, len(texts), batch_size):
                batch = texts[start : start + batch_size]
                content_items = [
                    types.Content(role="user", parts=[types.Part.from_text(text=t)])
                    for t in batch
                ]
                response = client.models.embed_content(
                    model=self._settings.gemini_embedding_model,
                    contents=content_items,
                    config=types.EmbedContentConfig(task_type=task_type),
                )
                batch_embeddings = getattr(response, "embeddings", None)
                if not batch_embeddings or len(batch_embeddings) != len(batch):
                    raise AIServiceError(
                        "Gemini embedding response count did not match input batch."
                    )
                for item in batch_embeddings:
                    embeddings.append(list(item.values))
            return embeddings
        except AIServiceError:
            raise
        except Exception as exc:
            raise AIServiceError(f"Gemini embedding generation failed: {exc}") from exc


gemini_client = GeminiClient()
