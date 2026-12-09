"""Custom domain exceptions and FastAPI error handlers."""

from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse


class GapFinderError(Exception):
    """Base application exception."""

    def __init__(
        self,
        message: str,
        status_code: int = status.HTTP_400_BAD_REQUEST,
        error_code: str = "GAPFINDER_ERROR",
    ) -> None:
        self.message = message
        self.status_code = status_code
        self.error_code = error_code
        super().__init__(message)


class AuthenticationError(GapFinderError):
    """Raised when credentials or JWT tokens are invalid or expired."""

    def __init__(self, message: str = "Could not validate credentials.") -> None:
        super().__init__(
            message=message,
            status_code=status.HTTP_401_UNAUTHORIZED,
            error_code="AUTHENTICATION_ERROR",
        )


class AuthorizationError(GapFinderError):
    """Raised when a user tries to access a resource they do not own."""

    def __init__(self, message: str = "You do not have permission to access this resource.") -> None:
        super().__init__(
            message=message,
            status_code=status.HTTP_403_FORBIDDEN,
            error_code="AUTHORIZATION_ERROR",
        )


class ResourceNotFoundError(GapFinderError):
    """Raised when a requested database entity does not exist."""

    def __init__(self, message: str = "Requested resource was not found.") -> None:
        super().__init__(
            message=message,
            status_code=status.HTTP_404_NOT_FOUND,
            error_code="RESOURCE_NOT_FOUND",
        )


class ValidationError(GapFinderError):
    """Raised when input files or business payloads fail validation."""

    def __init__(self, message: str = "Invalid request payload.") -> None:
        super().__init__(
            message=message,
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            error_code="VALIDATION_ERROR",
        )


class InsufficientContextError(GapFinderError):
    """Raised when ChromaDB retrieval finds no grounded chunks in uploaded materials."""

    def __init__(
        self,
        message: str = (
            "No sufficiently relevant passages were found in your uploaded study materials. "
            "Please upload notes, textbooks, or syllabus documents covering this topic."
        ),
    ) -> None:
        super().__init__(
            message=message,
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            error_code="INSUFFICIENT_CONTEXT",
        )


class AIServiceError(GapFinderError):
    """Raised when upstream Gemini API calls fail or return malformed output."""

    def __init__(
        self,
        message: str = "AI processing failed. Please verify your Gemini API key and try again.",
    ) -> None:
        super().__init__(
            message=message,
            status_code=status.HTTP_502_BAD_GATEWAY,
            error_code="AI_SERVICE_ERROR",
        )


def register_exception_handlers(app: FastAPI) -> None:
    """Attach global GapFinderError handler to the FastAPI application."""

    @app.exception_handler(GapFinderError)
    async def gapfinder_exception_handler(_request: Request, exc: GapFinderError) -> JSONResponse:
        headers = (
            {"WWW-Authenticate": "Bearer"}
            if exc.status_code == status.HTTP_401_UNAUTHORIZED
            else None
        )
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "detail": exc.message,
                "error_code": exc.error_code,
            },
            headers=headers,
        )
