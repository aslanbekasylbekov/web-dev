from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from sqlalchemy import text

from . import models  # noqa: F401  (registers the tables)
from .config import settings
from .database import Base, engine
from .routers import auth, categories, payments, subscriptions, tags, users
from .schemas import ErrorResponse, HealthOut
from .seed import seed_if_empty


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    if settings.seed_on_startup:
        seed_if_empty()
    yield


DESCRIPTION = """
**SubTrack** keeps track of your paid subscriptions (Netflix, Spotify, iCloud, gym...),
tells you how much they really cost and when the next charge is coming, and stores the history of real payments.

### Authentication (JWT)
1. `POST /auth/signup` or `POST /auth/login` -> `access_token` + `refresh_token`
2. Send `Authorization: Bearer <access_token>` (in this page: the **Authorize** button, log in with
   username/password, e.g. `aslan` / `password123`)
3. When the access token expires (`401`), `POST /auth/refresh` with the refresh token

| Access | Endpoints |
|---|---|
| Public (no token) | `GET /health`, `GET /categories...`, `GET /tags...`, `POST /auth/*` |
| Login required | every `POST`, `PUT`, `PATCH`, `DELETE`; `/users/me...`; all of `/subscriptions` and `/payments` |
| Owner only (`403`) | a subscription or payment of another user |

### Data model
* **User** 1 — 1 **Profile** (one-to-one)
* **User** 1 — N **Subscription** (one-to-many, each user sees only their own)
* **Category** 1 — N **Subscription** (one-to-many)
* **Subscription** 1 — N **Payment** (one-to-many)
* **Subscription** N — N **Tag** (many-to-many, table `subscription_tags`)
"""

app = FastAPI(
    title=settings.app_name,
    description=DESCRIPTION,
    version="3.0.0",
    lifespan=lifespan,
    openapi_tags=[
        {"name": "auth", "description": "Sign up, log in, refresh tokens"},
        {"name": "users", "description": "The current user: profile, username, password"},
        {"name": "categories", "description": "Shared catalog: public read, login to change"},
        {"name": "tags", "description": "Shared catalog of labels (many-to-many with subscriptions)"},
        {"name": "subscriptions", "description": "Your subscriptions: CRUD, statistics, upcoming charges, payments"},
        {"name": "payments", "description": "Payments of your subscriptions"},
        {"name": "system", "description": "Service health"},
    ],
)

# The production frontend goes through the nginx proxy (same origin, no CORS needed);
# this is for the Vite dev server on :5173.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["Authorization", "Content-Type"],
)

app.include_router(auth.router)
app.include_router(users.router)
app.include_router(categories.router)
app.include_router(tags.router)
app.include_router(subscriptions.router)
app.include_router(payments.router)


@app.get(
    "/health",
    tags=["system"],
    response_model=HealthOut,
    responses={503: {"model": ErrorResponse, "description": "Database is unreachable"}},
    summary="Health check",
    description="Returns 200 if the service is up and can reach the database.",
)
def health():
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception:
        raise HTTPException(status_code=503, detail="Database is unreachable")
    return {"status": "ok", "database": "up"}


@app.get("/", include_in_schema=False)
def root():
    return RedirectResponse(url="/docs")
