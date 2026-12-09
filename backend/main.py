"""FastAPI application entry point for GapFinder AI."""

from contextlib import asynccontextmanager
from typing import AsyncIterator, Dict

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import uvicorn

from backend.config import get_settings
from backend.database.session import init_db
from backend.routers import (
    auth,
    dashboard,
    documents,
    explain,
    gap_reports,
    quiz,
    revision_plan,
    topics,
)
from backend.utils.exceptions import register_exception_handlers

settings = get_settings()


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Initialize persistence directories and SQLite tables on server startup."""
    settings.ensure_directories()
    init_db()
    yield


app = FastAPI(
    title=settings.app_name,
    description="AI-powered diagnostic study assistant with strict citation-grounded RAG.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

register_exception_handlers(app)

api_prefix = settings.api_prefix
app.include_router(auth.router, prefix=api_prefix)
app.include_router(documents.router, prefix=api_prefix)
app.include_router(topics.router, prefix=api_prefix)
app.include_router(quiz.router, prefix=api_prefix)
app.include_router(gap_reports.router, prefix=api_prefix)
app.include_router(revision_plan.router, prefix=api_prefix)
app.include_router(explain.router, prefix=api_prefix)
app.include_router(dashboard.router, prefix=api_prefix)


@app.get("/health", tags=["Health"])
def health_check() -> Dict[str, str]:
    """Lightweight health check for Render and uptime monitors."""
    return {"status": "ok", "service": settings.app_name}


if __name__ == "__main__":
    uvicorn.run(
        "backend.main:app",
        host="0.0.0.0",
        port=8000,
        reload=settings.debug,
    )
