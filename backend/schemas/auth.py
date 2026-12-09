"""Pydantic schemas for authentication and student profile management."""

from datetime import datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class RegisterRequest(BaseModel):
    """Payload to register a new student account."""

    email: EmailStr
    full_name: str = Field(..., min_length=2, max_length=120)
    password: str = Field(..., min_length=8, max_length=72)
    target_exam: Optional[str] = Field(default=None, max_length=160)
    study_goal: Optional[str] = Field(default=None, max_length=1000)


class LoginRequest(BaseModel):
    """Payload to authenticate an existing student."""

    email: EmailStr
    password: str = Field(..., min_length=1, max_length=72)


class RefreshTokenRequest(BaseModel):
    """Payload to exchange a refresh token for a new access token."""

    refresh_token: str = Field(..., min_length=10)


class ProfileUpdateRequest(BaseModel):
    """Payload to update student profile fields or password."""

    full_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    target_exam: Optional[str] = Field(default=None, max_length=160)
    study_goal: Optional[str] = Field(default=None, max_length=1000)
    preferred_quiz_length: Optional[int] = Field(default=None, ge=3, le=25)
    current_password: Optional[str] = Field(default=None, min_length=1, max_length=72)
    new_password: Optional[str] = Field(default=None, min_length=8, max_length=72)


class UserOut(BaseModel):
    """Public student profile representation."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    email: EmailStr
    full_name: str
    target_exam: Optional[str] = None
    study_goal: Optional[str] = None
    preferred_quiz_length: int
    is_demo: bool
    created_at: datetime


class AuthTokenResponse(BaseModel):
    """JWT token pair and authenticated user payload."""

    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: UserOut


class AccessTokenResponse(BaseModel):
    """Refreshed access token payload."""

    access_token: str
    token_type: str = "bearer"
