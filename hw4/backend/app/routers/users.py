from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Payment, Profile, Subscription, User
from ..schemas import (
    ErrorResponse,
    MeOut,
    PasswordChange,
    ProfileOut,
    ProfilePatch,
    ProfileUpdate,
    TokenOut,
    UsernameUpdate,
)
from ..security import create_token_pair, get_current_user, hash_password, verify_password
from .common import AUTH_401, commit_or_409, conflict, validate_merged

# Everything here is about the logged-in user, so every endpoint needs a valid access token.
router = APIRouter(prefix="/users/me", tags=["users"], responses=AUTH_401)

PROFILE_FIELDS = tuple(ProfileUpdate.model_fields)


def _me(db: Session, user: User) -> dict:
    total, active = db.execute(
        select(func.count(Subscription.id), func.count(Subscription.id).filter(Subscription.active.is_(True)))
        .where(Subscription.owner_id == user.id)
    ).one()
    payments = db.scalar(
        select(func.count(Payment.id)).join(Payment.subscription).where(Subscription.owner_id == user.id)
    )
    return {
        "id": user.id,
        "username": user.username,
        "created_at": user.created_at,
        "profile": user.profile,
        "subscriptions_count": total,
        "active_subscriptions_count": active,
        "payments_count": payments or 0,
    }


def _profile(db: Session, user: User) -> Profile:
    # Every user gets a profile at signup; this only covers rows created by hand.
    if user.profile is None:
        user.profile = Profile()
        db.commit()
        db.refresh(user)
    return user.profile


@router.get("", response_model=MeOut, summary="Current user", description="Who am I: account, profile and counters.")
def read_me(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _profile(db, user)
    return _me(db, user)


@router.patch(
    "",
    response_model=MeOut,
    responses=conflict("The username is already taken"),
    summary="Change username",
    description="Tokens stay valid: they identify the user by ID, not by name.",
)
def update_username(payload: UsernameUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    taken = db.scalar(
        select(User.id).where(func.lower(User.username) == payload.username.lower(), User.id != user.id)
    )
    if taken is not None:
        raise HTTPException(status_code=409, detail=f"Username '{payload.username}' is already taken")
    user.username = payload.username
    commit_or_409(db, f"Username '{payload.username}' is already taken")
    db.refresh(user)
    return _me(db, user)


@router.post(
    "/password",
    response_model=TokenOut,
    responses={400: {"model": ErrorResponse, "description": "The current password is wrong"}},
    summary="Change password",
    description=(
        "Needs the current password (`400` if it is wrong). After the change **all previously issued tokens stop "
        "working** (logout everywhere); the response carries a new token pair for this client."
    ),
)
def change_password(payload: PasswordChange, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    if payload.new_password == payload.current_password:
        raise HTTPException(status_code=422, detail="The new password must be different from the current one")
    user.password_hash = hash_password(payload.new_password)
    user.token_version += 1
    db.commit()
    db.refresh(user)
    return create_token_pair(user)


@router.delete(
    "",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete my account",
    description="Deletes the user, the profile, all their subscriptions and payments.",
)
def delete_me(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    db.delete(user)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------------------------------------------------------------- profile (one-to-one with the user)

@router.get("/profile", response_model=ProfileOut, summary="My profile")
def read_profile(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return _profile(db, user)


def _save_profile(db: Session, profile: Profile, payload: ProfileUpdate) -> Profile:
    for key, value in payload.model_dump().items():
        setattr(profile, key, value)
    db.commit()
    db.refresh(profile)
    return profile


@router.put(
    "/profile",
    response_model=ProfileOut,
    summary="Replace my profile",
    description="Full update. Omitted optional fields are cleared, `default_currency` falls back to KZT.",
)
def replace_profile(payload: ProfileUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return _save_profile(db, _profile(db, user), payload)


@router.patch(
    "/profile",
    response_model=ProfileOut,
    summary="Update my profile (partial)",
    description="Send only the fields to change.",
)
def update_profile(payload: ProfilePatch, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    profile = _profile(db, user)
    current = {field: getattr(profile, field) for field in PROFILE_FIELDS}
    return _save_profile(db, profile, validate_merged(ProfileUpdate, current, payload.model_dump(exclude_unset=True)))
