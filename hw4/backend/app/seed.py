"""Demo data for SubTrack: at least 10 rows in every table.

The backend runs `seed_if_empty()` on startup (SEED_ON_STARTUP=true): an empty database is filled once.
By hand, inside the backend container:
    docker compose exec backend python -m app.seed           # fill the database if it is empty
    docker compose exec backend python -m app.seed --reset   # DELETE ALL DATA and fill it again

All demo users have the password `password123`. Payment dates are calculated from today,
so they are always valid (not in the future, not before start_date, not after cancelled_at).
"""

import sys
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import func, select, text

from . import billing
from .database import Base, SessionLocal, engine
from .models import Category, Payment, Profile, Subscription, Tag, User
from .security import hash_password

DEMO_PASSWORD = "password123"

# username, full name, bio, default currency, monthly budget
USERS = [
    ("aslan", "Aslanbek Asylbekov", "Automation engineer from Almaty. Too many subscriptions.", "KZT", "60000"),
    ("dana", "Dana Serikova", "Designer, pays for half of the family plans.", "KZT", "35000"),
    ("timur", "Timur Akhmetov", "Backend developer.", "USD", "80"),
    ("aigerim", "Aigerim Nurlanovna", "Student at KBTU.", "KZT", "15000"),
    ("nurlan", "Nurlan Bekov", None, "KZT", None),
    ("madina", "Madina Karimova", "Runner and podcast fan.", "KZT", "25000"),
    ("arman", "Arman Zhaksylykov", "Gamer.", "USD", "50"),
    ("zhanna", "Zhanna Omarova", "Teacher, learning languages.", "EUR", "40"),
    ("yerlan", "Yerlan Tokayev", None, "KZT", "20000"),
    ("saule", "Saule Ibraeva", "Freelance translator.", "USD", "60"),
]

CATEGORIES = [
    ("Streaming", "Video and TV services"),
    ("Music", "Music streaming services"),
    ("Cloud Storage", "Files, photos and backups"),
    ("Software", "Apps and developer tools"),
    ("Education", "Online courses and learning platforms"),
    ("Fitness", "Gym, sport and health apps"),
    ("Gaming", "Game subscriptions and online services"),
    ("News & Media", "Newspapers, magazines, podcasts"),
    ("Mobile & Internet", "Phone plans and home internet"),
    ("Food Delivery", "Delivery memberships"),
]

TAGS = [
    ("Essential", "#ef4444"),
    ("Family", "#f59e0b"),
    ("Work", "#3b82f6"),
    ("Shared", "#8b5cf6"),
    ("Trial", "#14b8a6"),
    ("Student discount", "#10b981"),
    ("Entertainment", "#ec4899"),
    ("Annual", "#6366f1"),
    ("Review soon", "#f97316"),
    ("Personal", "#64748b"),
]

# owner -> subscriptions:
# (name, category, price, currency, cycle, started N months ago, cancelled N months ago or None, tags, notes)
SUBSCRIPTIONS = {
    "aslan": [
        ("Netflix", "Streaming", "4990", "KZT", "monthly", 7, None, ["Family", "Entertainment", "Shared"],
         "Family plan, shared with my brother"),
        ("Spotify Premium", "Music", "1990", "KZT", "monthly", 5, None, ["Personal", "Entertainment"], "Individual plan"),
        ("iCloud+ 200GB", "Cloud Storage", "2.99", "USD", "monthly", 9, None, ["Essential", "Family"], None),
        ("ChatGPT Plus", "Software", "20", "USD", "monthly", 4, None, ["Work", "Essential"], None),
        ("Invictus Gym", "Fitness", "25000", "KZT", "monthly", 3, None, ["Personal"], "Morning card"),
        ("Yandex Plus", "Music", "1490", "KZT", "monthly", 8, 2, ["Review soon"], "Cancelled, switched to Spotify"),
    ],
    "dana": [
        ("Adobe Creative Cloud", "Software", "29.99", "USD", "monthly", 6, None, ["Work", "Essential"], None),
        ("Kinopoisk", "Streaming", "2490", "KZT", "monthly", 4, None, ["Family", "Entertainment"], None),
    ],
    "timur": [
        ("JetBrains All Products", "Software", "28.90", "USD", "monthly", 2, None, ["Work"], None),
        ("GitHub Copilot", "Software", "100", "USD", "yearly", 10, None, ["Work", "Annual"], None),
    ],
    "aigerim": [
        ("Coursera Plus", "Education", "399", "USD", "yearly", 10, None, ["Student discount", "Annual"], None),
        ("Spotify Student", "Music", "995", "KZT", "monthly", 3, None, ["Student discount"], None),
    ],
    "nurlan": [
        ("Beeline Unlimited", "Mobile & Internet", "5990", "KZT", "monthly", 6, None, ["Essential"], None),
        ("Wolt+", "Food Delivery", "1990", "KZT", "monthly", 2, None, ["Trial", "Review soon"], "Free month first"),
    ],
    "madina": [
        ("Strava", "Fitness", "11.99", "USD", "monthly", 5, None, ["Personal"], None),
        ("Yandex Music", "Music", "1490", "KZT", "monthly", 4, None, ["Entertainment"], None),
    ],
    "arman": [
        ("Xbox Game Pass", "Gaming", "16.99", "USD", "monthly", 6, None, ["Entertainment"], None),
        ("PlayStation Plus", "Gaming", "79.99", "USD", "yearly", 11, None, ["Entertainment", "Annual"], None),
    ],
    "zhanna": [
        ("Duolingo Super", "Education", "12.99", "EUR", "monthly", 5, None, ["Personal"], None),
        ("The Guardian", "News & Media", "9.99", "EUR", "monthly", 3, 1, ["Review soon"], "Too many articles"),
    ],
    "yerlan": [
        ("Kazakhtelecom Home 200", "Mobile & Internet", "8990", "KZT", "monthly", 8, None, ["Essential", "Family"], None),
        ("Google One 100GB", "Cloud Storage", "1.99", "USD", "monthly", 4, None, ["Family", "Shared"], None),
    ],
    "saule": [
        ("DeepL Pro", "Software", "8.74", "USD", "monthly", 5, None, ["Work"], None),
        ("YouTube Premium", "Streaming", "13.99", "USD", "monthly", 2, None, ["Trial", "Entertainment"], None),
    ],
}


def months_ago(n: int) -> date:
    return billing.add_months(date.today(), -n)


def charge_dates(start: date, cycle: str, until: date) -> list[date]:
    """All billing dates from start_date up to `until` (inclusive)."""
    dates, n = [], 0
    while (day := billing.nth_payment(start, cycle, n)) <= until:
        dates.append(day)
        n += 1
    return dates


def seed() -> dict:
    """Insert the demo data into an empty database and return how many rows were added per table."""
    Base.metadata.create_all(bind=engine)
    counts = {"users": 0, "profiles": 0, "categories": 0, "tags": 0, "subscriptions": 0,
              "subscription_tags": 0, "payments": 0}

    with SessionLocal() as db:
        password_hash = hash_password(DEMO_PASSWORD)  # one hash for all demo users: seeding stays fast

        users = {}
        for username, full_name, bio, currency, budget in USERS:
            user = User(username=username, password_hash=password_hash)
            user.profile = Profile(
                full_name=full_name, bio=bio, default_currency=currency,
                monthly_budget=Decimal(budget) if budget else None,
            )
            db.add(user)
            users[username] = user
            counts["users"] += 1
            counts["profiles"] += 1

        categories = {}
        for name, description in CATEGORIES:
            categories[name] = Category(name=name, description=description)
            db.add(categories[name])
            counts["categories"] += 1

        tags = {}
        for name, color in TAGS:
            tags[name] = Tag(name=name, color=color)
            db.add(tags[name])
            counts["tags"] += 1

        today = date.today()
        index = 0
        for username, subs in SUBSCRIPTIONS.items():
            for name, category, price, currency, cycle, started, cancelled, tag_names, notes in subs:
                index += 1
                # spread the billing days over the month, so the charges are not all on the same date
                start_date = months_ago(started) - timedelta(days=(index * 5) % 27)
                cancelled_at = months_ago(cancelled) if cancelled is not None else None
                sub = Subscription(
                    owner=users[username],
                    category=categories[category],
                    name=name,
                    price=Decimal(price),
                    currency=currency,
                    billing_cycle=cycle,
                    start_date=start_date,
                    active=cancelled_at is None,
                    cancelled_at=cancelled_at,
                    notes=notes,
                    tags=[tags[t] for t in tag_names],
                )
                for paid_at in charge_dates(sub.start_date, cycle, cancelled_at or today):
                    sub.payments.append(Payment(paid_at=paid_at, amount=sub.price))
                    counts["payments"] += 1
                db.add(sub)
                counts["subscriptions"] += 1
                counts["subscription_tags"] += len(tag_names)

        db.commit()
    return counts


def seed_if_empty() -> None:
    with SessionLocal() as db:
        if db.scalar(select(func.count(User.id))):
            print("Seed skipped: the database already has users.")
            return
    counts = seed()
    print("Seed done: " + ", ".join(f"{n} {table}" for table, n in counts.items()) +
          f". Demo password for every user: {DEMO_PASSWORD}")


def reset() -> None:
    """Delete everything and seed again (IDs start from 1)."""
    Base.metadata.create_all(bind=engine)
    with engine.begin() as conn:
        conn.execute(text(
            "TRUNCATE payments, subscription_tags, subscriptions, tags, categories, profiles, users "
            "RESTART IDENTITY CASCADE"
        ))
    print("All data deleted.")
    seed_if_empty()


if __name__ == "__main__":
    reset() if "--reset" in sys.argv else seed_if_empty()
