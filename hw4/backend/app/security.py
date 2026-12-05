"""Passwords (bcrypt) and JWT tokens (PyJWT), plus the `get_current_user` dependency.

Two kinds of tokens are issued at login:
* access token  - short-lived (15 min by default), sent as `Authorization: Bearer <token>` on every request;
* refresh token - long-lived (7 days by default), used only on POST /auth/refresh to get a new pair.

Payload: {"sub": "<user id>", "type": "access"|"refresh", "ver": <token_version>, "iat": ..., "exp": ...}.
`ver` is the user's token_version: changing the password increases it, so every older token becomes invalid.
"""

from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from .config import settings
from .database import get_db
from .models import User

# tokenUrl is used by the "Authorize" button in Swagger UI (/docs)
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login", auto_error=False)


# ---------------------------------------------------------------- passwords

def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except ValueError:
        return False


# ---------------------------------------------------------------- tokens

def _create_token(user: User, token_type: str, lifetime: timedelta) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user.id),
        "type": token_type,
        "ver": user.token_version,
        "iat": now,
        "exp": now + lifetime,
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def create_token_pair(user: User) -> dict:
    return {
        "access_token": _create_token(user, "access", timedelta(minutes=settings.access_token_minutes)),
        "refresh_token": _create_token(user, "refresh", timedelta(days=settings.refresh_token_days)),
        "token_type": "bearer",
        "expires_in": settings.access_token_minutes * 60,
    }


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def user_from_token(db: Session, token: str, expected_type: str) -> User:
    """Decode and check a token; return its user or raise 401."""
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except jwt.ExpiredSignatureError:
        raise _unauthorized("Token has expired")
    except jwt.InvalidTokenError:
        raise _unauthorized("Invalid token")

    if payload.get("type") != expected_type:
        raise _unauthorized(f"Expected an {expected_type} token")
    try:
        user_id = int(payload["sub"])
    except (KeyError, TypeError, ValueError):
        raise _unauthorized("Invalid token")

    user = db.get(User, user_id)
    if user is None:
        raise _unauthorized("User no longer exists")
    if payload.get("ver") != user.token_version:
        raise _unauthorized("Token was revoked (password changed), please log in again")
    return user


# ---------------------------------------------------------------- dependencies

def get_current_user(token: str | None = Depends(oauth2_scheme), db: Session = Depends(get_db)) -> User:
    """Use as `user: User = Depends(get_current_user)` to protect an endpoint (401 without a valid token)."""
    if not token:
        raise _unauthorized("Not authenticated")
    return user_from_token(db, token, "access")
