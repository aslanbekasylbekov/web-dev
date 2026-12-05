from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Table,
    Text,
    UniqueConstraint,
    func,
    select,
    true,
)
from sqlalchemy.orm import Mapped, column_property, mapped_column, relationship

from . import billing
from .database import Base


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now()
    )


# ---------------------------------------------------------------- users (auth) and profiles

class User(TimestampMixin, Base):
    """An account. Owns its subscriptions (one-to-many) and has exactly one profile (one-to-one)."""

    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    username: Mapped[str] = mapped_column(String(30), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    # Increased on every password change: tokens issued before it stop working.
    token_version: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")

    profile: Mapped["Profile"] = relationship(
        back_populates="user", uselist=False, cascade="all, delete-orphan", passive_deletes=True, lazy="joined"
    )
    subscriptions: Mapped[list["Subscription"]] = relationship(
        back_populates="owner", cascade="all, delete-orphan", passive_deletes=True
    )


class Profile(TimestampMixin, Base):
    """Personal settings of a user. One-to-one: `user_id` is UNIQUE."""

    __tablename__ = "profiles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True
    )
    full_name: Mapped[str | None] = mapped_column(String(100))
    bio: Mapped[str | None] = mapped_column(Text)
    default_currency: Mapped[str] = mapped_column(String(3), nullable=False, default="KZT", server_default="KZT")
    monthly_budget: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))

    user: Mapped[User] = relationship(back_populates="profile")


# ---------------------------------------------------------------- tags (many-to-many with subscriptions)

subscription_tags = Table(
    "subscription_tags",
    Base.metadata,
    Column("subscription_id", ForeignKey("subscriptions.id", ondelete="CASCADE"), primary_key=True),
    Column("tag_id", ForeignKey("tags.id", ondelete="CASCADE"), primary_key=True, index=True),
)


class Tag(TimestampMixin, Base):
    """A label (Family, Work, Trial...). A subscription has many tags, a tag is on many subscriptions."""

    __tablename__ = "tags"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(30), nullable=False)
    color: Mapped[str] = mapped_column(String(7), nullable=False, default="#6b7280", server_default="#6b7280")

    subscriptions: Mapped[list["Subscription"]] = relationship(secondary=subscription_tags, back_populates="tags")


# ---------------------------------------------------------------- categories, subscriptions, payments

class Category(TimestampMixin, Base):
    """A group of subscriptions (Streaming, Music, Cloud...). One category has many subscriptions."""

    __tablename__ = "categories"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(50), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)

    subscriptions: Mapped[list["Subscription"]] = relationship(back_populates="category")


class Subscription(TimestampMixin, Base):
    """A paid subscription. Belongs to one user and one category, has many payments and many tags."""

    __tablename__ = "subscriptions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    owner_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    category_id: Mapped[int] = mapped_column(
        ForeignKey("categories.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    price: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False, index=True)
    billing_cycle: Mapped[str] = mapped_column(String(10), nullable=False)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default=true())
    cancelled_at: Mapped[date | None] = mapped_column(Date)
    notes: Mapped[str | None] = mapped_column(Text)

    owner: Mapped[User] = relationship(back_populates="subscriptions")
    category: Mapped[Category] = relationship(back_populates="subscriptions", lazy="joined")
    tags: Mapped[list[Tag]] = relationship(
        secondary=subscription_tags, back_populates="subscriptions", lazy="selectin", order_by=lambda: Tag.name
    )
    payments: Mapped[list["Payment"]] = relationship(
        back_populates="subscription",
        cascade="all, delete-orphan",
        passive_deletes=True,
        lazy="selectin",
        order_by=lambda: [Payment.paid_at.desc(), Payment.id.desc()],
    )

    # ---- computed, read-only fields ----

    @property
    def category_name(self) -> str:
        return self.category.name

    @property
    def tag_ids(self) -> list[int]:
        return [tag.id for tag in self.tags]

    @property
    def monthly_cost(self) -> Decimal:
        return billing.monthly_cost(self.price, self.billing_cycle)

    @property
    def next_payment_date(self) -> date | None:
        if not self.active:
            return None
        return billing.next_payment_date(self.start_date, self.billing_cycle, date.today())

    @property
    def payments_count(self) -> int:
        return len(self.payments)

    @property
    def total_paid(self) -> Decimal:
        return sum((p.amount for p in self.payments), Decimal("0.00"))

    @property
    def last_paid_at(self) -> date | None:
        return max((p.paid_at for p in self.payments), default=None)


class Payment(TimestampMixin, Base):
    """One real charge of a subscription. The currency is always the subscription's currency."""

    __tablename__ = "payments"
    __table_args__ = (UniqueConstraint("subscription_id", "paid_at", name="uq_payments_subscription_date"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    subscription_id: Mapped[int] = mapped_column(
        ForeignKey("subscriptions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    paid_at: Mapped[date] = mapped_column(Date, nullable=False)
    amount: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    note: Mapped[str | None] = mapped_column(Text)

    subscription: Mapped[Subscription] = relationship(back_populates="payments", lazy="joined")

    @property
    def subscription_name(self) -> str:
        return self.subscription.name

    @property
    def currency(self) -> str:
        return self.subscription.currency


# Number of subscriptions in a category, loaded together with the category (one query, no N+1).
Category.subscription_count = column_property(
    select(func.count(Subscription.id))
    .where(Subscription.category_id == Category.id)
    .correlate_except(Subscription)
    .scalar_subquery()
)

# Number of subscriptions (of all users) that carry a tag.
Tag.subscription_count = column_property(
    select(func.count(subscription_tags.c.subscription_id))
    .where(subscription_tags.c.tag_id == Tag.id)
    .correlate_except(subscription_tags)
    .scalar_subquery()
)

Index("uq_users_username_lower", func.lower(User.username), unique=True)
Index("uq_tags_name_lower", func.lower(Tag.name), unique=True)
Index("uq_categories_name_lower", func.lower(Category.name), unique=True)
# A subscription name is unique per user: two users can both have "Netflix".
Index("uq_subscriptions_owner_name_lower", Subscription.owner_id, func.lower(Subscription.name), unique=True)
