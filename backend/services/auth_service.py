"""Authentication and student profile service."""

from sqlalchemy.orm import Session

from backend.authentication.jwt_handler import (
    create_access_token,
    create_refresh_token,
    decode_refresh_token,
)
from backend.authentication.password import hash_password, verify_password
from backend.models.user import User
from backend.schemas.auth import (
    AccessTokenResponse,
    AuthTokenResponse,
    LoginRequest,
    ProfileUpdateRequest,
    RegisterRequest,
    UserOut,
)
from backend.utils.exceptions import AuthenticationError, ValidationError
from backend.utils.seed_demo import ensure_demo_user_seeded


class AuthService:
    """Handles student registration, login, demo login, token refresh, and profile updates."""

    @staticmethod
    def _build_token_response(user: User) -> AuthTokenResponse:
        access_token = create_access_token(user_id=user.id, email=user.email)
        refresh_token = create_refresh_token(user_id=user.id, email=user.email)
        return AuthTokenResponse(
            access_token=access_token,
            refresh_token=refresh_token,
            user=UserOut.model_validate(user),
        )

    def register(self, db: Session, payload: RegisterRequest) -> AuthTokenResponse:
        """Create a new student account and issue JWT tokens."""
        normalized_email = payload.email.strip().lower()
        existing = db.query(User).filter(User.email == normalized_email).first()
        if existing is not None:
            raise ValidationError("An account with this email already exists.")

        user = User(
            email=normalized_email,
            full_name=payload.full_name.strip(),
            hashed_password=hash_password(payload.password),
            target_exam=payload.target_exam.strip() if payload.target_exam else None,
            study_goal=payload.study_goal.strip() if payload.study_goal else None,
            is_demo=False,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        return self._build_token_response(user)

    def login(self, db: Session, payload: LoginRequest) -> AuthTokenResponse:
        """Verify email and password and issue JWT tokens."""
        normalized_email = payload.email.strip().lower()
        user = db.query(User).filter(User.email == normalized_email).first()
        if user is None or not verify_password(payload.password, user.hashed_password):
            raise AuthenticationError("Invalid email or password.")

        return self._build_token_response(user)

    def demo_login(self, db: Session) -> AuthTokenResponse:
        """Provision or retrieve the sample Demo Student account and issue JWT tokens."""
        demo_user = ensure_demo_user_seeded(db)
        return self._build_token_response(demo_user)

    def refresh(self, db: Session, refresh_token: str) -> AccessTokenResponse:
        """Validate a refresh token and issue a fresh access token."""
        payload = decode_refresh_token(refresh_token)
        try:
            user_id = int(str(payload.get("sub")))
        except (TypeError, ValueError) as exc:
            raise AuthenticationError("Invalid refresh token subject.") from exc

        user = db.query(User).filter(User.id == user_id).first()
        if user is None:
            raise AuthenticationError("Account associated with refresh token no longer exists.")

        return AccessTokenResponse(
            access_token=create_access_token(user_id=user.id, email=user.email)
        )

    def update_profile(
        self,
        db: Session,
        user: User,
        payload: ProfileUpdateRequest,
    ) -> User:
        """Update profile preferences and optionally change the user's password."""
        if payload.full_name is not None:
            user.full_name = payload.full_name.strip()
        if payload.target_exam is not None:
            user.target_exam = payload.target_exam.strip() or None
        if payload.study_goal is not None:
            user.study_goal = payload.study_goal.strip() or None
        if payload.preferred_quiz_length is not None:
            user.preferred_quiz_length = payload.preferred_quiz_length

        if payload.new_password is not None:
            if not payload.current_password:
                raise ValidationError("Current password is required to set a new password.")
            if not verify_password(payload.current_password, user.hashed_password):
                raise AuthenticationError("Current password is incorrect.")
            user.hashed_password = hash_password(payload.new_password)

        db.commit()
        db.refresh(user)
        return user


auth_service = AuthService()
