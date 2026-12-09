"""Centralized configuration for the GapFinder AI backend."""

from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables or .env file."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # Application
    app_name: str = "GapFinder AI"
    environment: str = Field(default="development", alias="ENVIRONMENT")
    debug: bool = Field(default=False, alias="DEBUG")
    api_prefix: str = "/api"

    # CORS
    cors_origins: List[str] = Field(
        default=[
            "http://localhost:3000",
            "http://localhost:5173",
            "http://127.0.0.1:3000",
            "http://127.0.0.1:5173",
        ],
        alias="CORS_ORIGINS",
    )

    # Database (SQLite)
    database_url: str = Field(
        default="sqlite:///./gapfinder.db",
        alias="DATABASE_URL",
    )

    # ChromaDB Vector Store
    chroma_persist_dir: str = Field(
        default="./chroma_data",
        alias="CHROMA_PERSIST_DIR",
    )
    chroma_collection_name: str = Field(
        default="gapfinder_study_chunks",
        alias="CHROMA_COLLECTION_NAME",
    )

    # File Uploads
    upload_dir: str = Field(default="./uploaded_files", alias="UPLOAD_DIR")
    max_upload_size_mb: int = Field(default=20, alias="MAX_UPLOAD_SIZE_MB")
    allowed_extensions: List[str] = [".pdf", ".txt"]

    # JWT Authentication
    jwt_secret_key: str = Field(
        default="change-this-in-production-to-a-64-char-random-secret-key",
        alias="JWT_SECRET_KEY",
    )
    jwt_refresh_secret_key: str = Field(
        default="change-this-refresh-secret-in-production-to-a-64-char-key",
        alias="JWT_REFRESH_SECRET_KEY",
    )
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = Field(default=60, alias="ACCESS_TOKEN_EXPIRE_MINUTES")
    refresh_token_expire_days: int = Field(default=7, alias="REFRESH_TOKEN_EXPIRE_DAYS")

    # Google Gemini API
    gemini_api_key: str = Field(default="", alias="GEMINI_API_KEY")
    gemini_generation_model: str = Field(
        default="gemini-4-hydrogen",
        alias="GEMINI_GENERATION_MODEL",
    )
    gemini_embedding_model: str = Field(
        default="gemini-embedding-2",
        alias="GEMINI_EMBEDDING_MODEL",
    )

    # RAG & Chunking Parameters
    chunk_target_words: int = Field(default=380, alias="CHUNK_TARGET_WORDS")
    chunk_overlap_words: int = Field(default=60, alias="CHUNK_OVERLAP_WORDS")
    rag_top_k: int = Field(default=6, alias="RAG_TOP_K")
    rag_min_similarity: float = Field(default=0.25, alias="RAG_MIN_SIMILARITY")

    # Demo Account Defaults
    demo_user_email: str = Field(default="alex.mercer@gapfinder.ai", alias="DEMO_USER_EMAIL")
    demo_user_password: str = Field(default="DemoStudy2026!", alias="DEMO_USER_PASSWORD")

    @field_validator("cors_origins", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: object) -> List[str]:
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        if isinstance(value, list):
            return [str(origin).strip() for origin in value if str(origin).strip()]
        return ["http://localhost:3000", "http://localhost:5173"]

    @property
    def max_upload_size_bytes(self) -> int:
        return self.max_upload_size_mb * 1024 * 1024

    def ensure_directories(self) -> None:
        """Create required local persistence directories if they do not exist."""
        Path(self.upload_dir).mkdir(parents=True, exist_ok=True)
        Path(self.chroma_persist_dir).mkdir(parents=True, exist_ok=True)


@lru_cache
def get_settings() -> Settings:
    """Return a cached Settings instance."""
    settings = Settings()
    settings.ensure_directories()
    return settings
