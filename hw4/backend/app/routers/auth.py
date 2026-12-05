from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Profile, User
from ..schemas import AuthOut, ErrorResponse, RefreshIn, SignupIn, TokenOut
from ..security import create_token_pair, hash_password, user_from_token, verify_password
from .common import commit_or_409, conflict

router = APIRouter(prefix="/auth", tags=["auth"])

BAD_CREDENTIALS = {401: {"model": ErrorResponse, "description": "Wrong username or password / invalid token"}}


def find_user_by_username(db: Session, username: str) -> User | None:
    return db.scalar(select(User).where(func.lower(User.username) == username.lower()))


@router.post(
    "/signup",
    response_model=AuthOut,
    status_code=status.HTTP_201_CREATED,
    responses=conflict("The username is already taken"),
    summary="Sign up",
    description=(
        "Creates an account and its (empty) profile, and returns a token pair, so you are logged in right away.\n\n"
        "The password is stored only as a bcrypt hash."
    ),
)
def signup(payload: SignupIn, db: Session = Depends(get_db)):
    if find_user_by_username(db, payload.username) is not None:
        raise HTTPException(status_code=409, detail=f"Username '{payload.username}' is already taken")

    user = User(username=payload.username, password_hash=hash_password(payload.password))
    user.profile = Profile()
    db.add(user)
    commit_or_409(db, f"Username '{payload.username}' is already taken")
    db.refresh(user)
    return {**create_token_pair(user), "user": user}


@router.post(
    "/login",
    response_model=TokenOut,
    responses=BAD_CREDENTIALS,
    summary="Log in",
    description=(
        "OAuth2 password flow: the body is a **form** (`application/x-www-form-urlencoded`) with `username` and "
        "`password`, the same request the **Authorize** button in this page sends.\n\n"
        "Returns an access token (send it as `Authorization: Bearer <access_token>`) and a refresh token."
    ),
)
def login(form: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    user = find_user_by_username(db, form.username)
    if user is None or not verify_password(form.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return create_token_pair(user)


@router.post(
    "/refresh",
    response_model=TokenOut,
    responses=BAD_CREDENTIALS,
    summary="Refresh tokens",
    description="Send the refresh token, get a new access + refresh pair. Used by the frontend when the access "
                "token expires (`401`).",
)
def refresh(payload: RefreshIn, db: Session = Depends(get_db)):
    user = user_from_token(db, payload.refresh_token, "refresh")
    return create_token_pair(user)
