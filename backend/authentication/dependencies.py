"""FastAPI authentication dependencies for protected routes."""

from typing import Optional

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from backend.authentication.jwt_handler import decode_access_token
from backend.database.session import get_db
from backend.models.user import User
from backend.utils.exceptions import AuthenticationError

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Resolve and return the authenticated User from a Bearer JWT."""
    if credentials is None or not credentials.credentials:
        raise AuthenticationError("Authentication credentials were not provided.")

    payload = decode_access_token(credentials.credentials)
    raw_sub = payload.get("sub")
    try:
        user_id = int(str(raw_sub))
    except (TypeError, ValueError) as exc:
        raise AuthenticationError("Invalid token subject identifier.") from exc

    user = db.query(User).filter(User.id == user_id).first()
    if user is None:
        raise AuthenticationError("Authenticated user account no longer exists.")

    return user
