from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Subscription, Tag, User, subscription_tags
from ..schemas import Page, SubscriptionOut, TagCreate, TagOut, TagPatch
from ..security import get_current_user
from .common import AUTH_401, commit_or_409, conflict, get_or_404, not_found, order_by, paginate, validate_merged
from .subscriptions import SUBSCRIPTION_SORT, SUBSCRIPTION_SORT_DESCRIPTION

# Tags are a shared catalog like categories: public GET, login required to change them.
# Tag <-> Subscription is many-to-many (table subscription_tags).
router = APIRouter(prefix="/tags", tags=["tags"])

WRITABLE_FIELDS = tuple(TagCreate.model_fields)
TAG_SORT = {
    "id": Tag.id,
    "name": Tag.name,
    "created_at": Tag.created_at,
    "subscription_count": Tag.subscription_count,
}

TAG_404 = not_found("Tag not found")
NAME_409 = conflict("A tag with this name already exists")


def _save(db: Session, tag: Tag, payload: TagCreate) -> Tag:
    stmt = select(Tag.id).where(func.lower(Tag.name) == payload.name.lower())
    if tag.id is not None:
        stmt = stmt.where(Tag.id != tag.id)
    if db.scalar(stmt) is not None:
        raise HTTPException(status_code=409, detail=f"Tag '{payload.name}' already exists")

    for key, value in payload.model_dump().items():
        setattr(tag, key, value)
    db.add(tag)
    commit_or_409(db, f"Tag '{payload.name}' already exists")
    db.refresh(tag)
    return tag


@router.get(
    "",
    response_model=Page[TagOut],
    summary="List tags (public)",
    description="No login needed. Sort fields: " + ", ".join(sorted(TAG_SORT)) + ". Prefix with '-' for descending.",
)
def list_tags(
    sort: str = Query("name", description="Sort field, prefix with '-' for descending"),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
):
    return paginate(db, select(Tag), order_by(sort, TAG_SORT, Tag.id), limit, offset)


@router.post(
    "",
    response_model=TagOut,
    status_code=status.HTTP_201_CREATED,
    responses={**AUTH_401, **NAME_409},
    summary="Create a tag",
    description="Login required. `name` is unique, case-insensitive. `color` is a hex color like `#f59e0b`.",
)
def create_tag(payload: TagCreate, db: Session = Depends(get_db), _user: User = Depends(get_current_user)):
    return _save(db, Tag(), payload)


@router.get("/{tag_id}", response_model=TagOut, responses=TAG_404, summary="Get a tag (public)")
def get_tag(tag_id: int, db: Session = Depends(get_db)):
    return get_or_404(db, Tag, tag_id, "Tag")


@router.put(
    "/{tag_id}",
    response_model=TagOut,
    responses={**AUTH_401, **TAG_404, **NAME_409},
    summary="Replace a tag (full update)",
    description="Login required. Same body as POST; an omitted `color` gets the default grey.",
)
def replace_tag(tag_id: int, payload: TagCreate, db: Session = Depends(get_db), _user: User = Depends(get_current_user)):
    return _save(db, get_or_404(db, Tag, tag_id, "Tag"), payload)


@router.patch(
    "/{tag_id}",
    response_model=TagOut,
    responses={**AUTH_401, **TAG_404, **NAME_409},
    summary="Update a tag (partial)",
    description="Login required. Send only the fields to change.",
)
def update_tag(tag_id: int, payload: TagPatch, db: Session = Depends(get_db), _user: User = Depends(get_current_user)):
    tag = get_or_404(db, Tag, tag_id, "Tag")
    current = {field: getattr(tag, field) for field in WRITABLE_FIELDS}
    return _save(db, tag, validate_merged(TagCreate, current, payload.model_dump(exclude_unset=True)))


@router.delete(
    "/{tag_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses={**AUTH_401, **TAG_404},
    summary="Delete a tag",
    description="Login required. The tag is removed from every subscription that had it; the subscriptions stay.",
)
def delete_tag(tag_id: int, db: Session = Depends(get_db), _user: User = Depends(get_current_user)):
    tag = get_or_404(db, Tag, tag_id, "Tag")
    db.delete(tag)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/{tag_id}/subscriptions",
    response_model=Page[SubscriptionOut],
    responses={**AUTH_401, **TAG_404},
    summary="Your subscriptions with a tag",
    description="Login required. The many-to-many relation seen from the tag side, limited to your subscriptions.",
)
def list_tag_subscriptions(
    tag_id: int,
    sort: str = Query("name", description=SUBSCRIPTION_SORT_DESCRIPTION),
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    get_or_404(db, Tag, tag_id, "Tag")
    stmt = (
        select(Subscription)
        .join(subscription_tags, subscription_tags.c.subscription_id == Subscription.id)
        .where(subscription_tags.c.tag_id == tag_id, Subscription.owner_id == user.id)
    )
    return paginate(db, stmt, order_by(sort, SUBSCRIPTION_SORT, Subscription.id), limit, offset)
