# SubTrack (hw4): fullstack app with JWT authentication

SubTrack keeps track of your paid subscriptions (Netflix, Spotify, iCloud, the gym...): how much you spend per month, when the next charge is coming and what you have already paid.

hw4 extends the hw3 SubTrack API with **users and JWT authentication**, two new entities (**Profile**, one-to-one, and **Tag**, many-to-many) and a **React frontend**. Frontend, backend and database run as three separate Docker Compose services.

**Stack:** Python 3.12, FastAPI, SQLAlchemy 2, PostgreSQL 16, PyJWT, bcrypt · React 19, React Router 7, Vite 7 · nginx · Docker Compose.

## Requirements checklist

| Requirement | Where |
|---|---|
| ≥ 3 entities with one-to-one, one-to-many and many-to-many relationships | `User 1—1 Profile`, `User 1—N Subscription`, `Category 1—N Subscription`, `Subscription 1—N Payment`, `Subscription N—N Tag` ([Data model](#data-model)) |
| Every table prepopulated with ≥ 10 records | Seeded automatically on the first start: 10 users, 10 profiles, 10 categories, 10 tags, 24 subscriptions, 38 subscription↔tag links, ~120 payments (`backend/app/seed.py`) |
| Full CRUD | categories, tags, subscriptions, payments: `GET` list/one, `POST`, `PUT`, `PATCH`, `DELETE`; profile: `GET`, `PUT`, `PATCH` (created at signup, deleted with the user) |
| Public GET, protected POST/PUT/PATCH/DELETE | `GET /categories...` and `GET /tags...` are public; **every** `POST`, `PUT`, `PATCH`, `DELETE` needs a token (`401` without it); subscriptions and payments are private (`403` for another user's data) |
| Signup, login, JWT | `POST /auth/signup`, `POST /auth/login`, `POST /auth/refresh`; access token 15 min + refresh token 7 days |
| ≥ 2 protected frontend routes | `/profile` and `/subscriptions` (+ `/subscriptions/:id`) |
| Current user info, update username, change password | Profile page: account card, "Change username", "Change password" (and profile fields, delete account) |
| API errors, loading states, JWT tokens | `frontend/src/api/client.js`: error parsing (incl. 422 field errors), automatic token refresh, logout on expired session; spinners on every request ([Frontend](#frontend)) |
| Frontend, backend, database as separate Compose services | `frontend` (nginx), `backend` (FastAPI), `db` (PostgreSQL) in `docker-compose.yml` |

## Quick start

```bash
cp .env.example .env      # then set JWT_SECRET to a long random string: openssl rand -hex 32
docker compose up --build
```

| What | URL |
|---|---|
| **Frontend** | http://localhost:3000 |
| Swagger UI (API docs, "Authorize" button) | http://localhost:8000/docs |
| Health check | http://localhost:8000/health |

On the first start the backend fills the empty database with demo data. **Every demo user has the password `password123`**: `aslan` (6 subscriptions), `dana`, `timur`, `aigerim`, `nurlan`, `madina`, `arman`, `zhanna`, `yerlan`, `saule`.

Ports `8000`/`3000` are also used by hw3/midterm: stop them first (`docker compose down` in that folder) or change `APP_PORT` / `FRONTEND_PORT` in `.env`. Container, volume and network names are `subtrack_hw4_*`, so the databases never mix.

```bash
docker compose exec backend python -m app.seed --reset   # delete ALL data and seed again
docker compose down -v                                    # stop and delete the database volume
```

## Architecture

```
 browser ──► :3000  frontend (nginx)  ── /api/* ──► backend:8000 (FastAPI) ──► db:5432 (PostgreSQL 16)
               static React build        proxy, strips /api       │              volume subtrack_hw4_db_data
                                                                  │              (no port published)
 Swagger ──► :8000 ───────────────────────────────────────────────┘
             all three containers in the network subtrack_hw4_net
```

* **frontend**: multi-stage image. `node:22-alpine` runs `npm ci && npm run build`, then `nginx:1.27-alpine` serves `dist/`. nginx proxies `/api/...` to `http://backend:8000/...`, so the browser talks to one origin (no CORS) and React Router paths (`/profile`) fall back to `index.html`.
* **backend**: waits for the `pg_isready` healthcheck of `db`, creates the tables, seeds an empty database. The frontend starts after the backend's own healthcheck (`/health`) passes.
* **db**: PostgreSQL with a named volume; data survives `docker compose down`.

## Data model

```
┌──────────────┐ 1    1 ┌──────────────────┐
│    users     │────────│     profiles     │
├──────────────┤        ├──────────────────┤
│ id PK        │        │ id PK            │
│ username UQ  │        │ user_id FK UQ    │
│ password_hash│        │ full_name, bio   │
│ token_version│        │ default_currency │
└──────┬───────┘        │ monthly_budget   │
       │ 1              └──────────────────┘
       │
       │ N
┌──────┴────────────────┐ N    1 ┌──────────────┐
│     subscriptions     │────────│  categories  │
├───────────────────────┤        └──────────────┘
│ id PK, owner_id FK    │
│ category_id FK        │ N    N ┌──────────────┐
│ name, price, currency │────────│     tags     │   via subscription_tags
│ billing_cycle, ...    │        │ name UQ,color│   (subscription_id, tag_id) PK
└──────┬────────────────┘        └──────────────┘
       │ 1
       │ N
┌──────┴───────┐
│   payments   │
└──────────────┘
```

| Relationship | Type | How | Delete behaviour |
|---|---|---|---|
| User → Profile | **one-to-one** | `profiles.user_id` FK + `UNIQUE` | profile is created at signup and deleted with the user |
| User → Subscriptions | **one-to-many** | `subscriptions.owner_id` | deleting the user deletes their subscriptions |
| Category → Subscriptions | **one-to-many** | `subscriptions.category_id` | a category with subscriptions cannot be deleted (`409`) |
| Subscription → Payments | **one-to-many** | `payments.subscription_id` | cascade |
| Subscription ↔ Tags | **many-to-many** | table `subscription_tags` | deleting a tag removes it from subscriptions; deleting a subscription removes its links |

New fields and rules compared to hw3:

* `users.username`: 3-30 characters (`A-Z a-z 0-9 _ . -`), unique case-insensitive. Password: 8-128 characters with a letter and a digit, stored as a **bcrypt hash**.
* `users.token_version`: increased on every password change; tokens carry it, so older tokens stop working.
* `subscriptions.owner_id`: the subscription belongs to the user who created it. The name is unique **per user** (two users can both have "Netflix").
* Subscription body has `tag_ids: [1, 3]`; the response has `owner_id` and `tags: [{id, name, color}]`.
* `profiles`: `full_name` (≤100), `bio` (≤500), `default_currency` (`KZT` default), `monthly_budget` (> 0, optional; the frontend shows the % of it you spend).
* `tags`: `name` (1-30, unique case-insensitive), `color` (`#rrggbb`), computed `subscription_count`.

## Authentication

```
POST /auth/login (form: username, password)
   └─► { "access_token": "...", "refresh_token": "...", "token_type": "bearer", "expires_in": 900 }

GET /subscriptions
   Authorization: Bearer <access_token>

access token expired → 401 → POST /auth/refresh {"refresh_token": "..."} → new pair → repeat the request
```

* JWT signed with HS256 (`JWT_SECRET`). Payload: `sub` (user id), `type` (`access` / `refresh`), `ver` (token_version), `iat`, `exp`. No password or other secret inside.
* `401` + `WWW-Authenticate: Bearer` for a missing, invalid, expired or revoked token, or a refresh token used as an access token.
* `403` when you touch another user's subscription or payment.
* Changing the password returns a new token pair and revokes all older tokens (logout everywhere).
* Login uses the OAuth2 password form, so the **Authorize** button in Swagger works: enter `aslan` / `password123`.

| Access | Endpoints |
|---|---|
| Public | `GET /health`, `GET /categories`, `GET /categories/{id}`, `GET /tags`, `GET /tags/{id}`, `POST /auth/signup`, `POST /auth/login`, `POST /auth/refresh` |
| Logged in | every `POST`, `PUT`, `PATCH`, `DELETE`; `/users/me/...`; every `/subscriptions/...` and `/payments/...`; `GET /categories/{id}/subscriptions`, `GET /tags/{id}/subscriptions` |
| Owner only | a single subscription and its payments, a single payment (`403` otherwise) |

## API reference

Base URL: `http://localhost:8000` (or `http://localhost:3000/api` through the frontend's nginx). 🔒 = needs `Authorization: Bearer <access_token>`.

| # | Method | Path | Description | Success | Errors |
|---|---|---|---|---|---|
| 1 | `GET` | `/health` | Service and database health | `200` | `503` |
| **Auth** |||||
| 2 | `POST` | `/auth/signup` | Create an account (+ empty profile), returns `user` and tokens | `201` | `409`, `422` |
| 3 | `POST` | `/auth/login` | Form `username`, `password` → tokens | `200` | `401`, `422` |
| 4 | `POST` | `/auth/refresh` | `{"refresh_token"}` → new tokens | `200` | `401` |
| **Current user** |||||
| 5 | `GET` | `/users/me` 🔒 | Account, profile, counters | `200` | `401` |
| 6 | `PATCH` | `/users/me` 🔒 | `{"username"}` change username | `200` | `401`, `409`, `422` |
| 7 | `POST` | `/users/me/password` 🔒 | `{"current_password", "new_password"}` → new tokens | `200` | `400`, `401`, `422` |
| 8 | `DELETE` | `/users/me` 🔒 | Delete the account and all its data | `204` | `401` |
| 9 | `GET` | `/users/me/profile` 🔒 | Profile | `200` | `401` |
| 10 | `PUT` | `/users/me/profile` 🔒 | Replace the profile | `200` | `401`, `422` |
| 11 | `PATCH` | `/users/me/profile` 🔒 | Update some profile fields | `200` | `401`, `422` |
| **Categories** (shared) |||||
| 12 | `GET` | `/categories` | List (public) | `200` | `422` |
| 13 | `POST` | `/categories` 🔒 | Create | `201` | `401`, `409`, `422` |
| 14 | `GET` | `/categories/{id}` | Get one (public) | `200` | `404` |
| 15 | `PUT` | `/categories/{id}` 🔒 | Replace | `200` | `401`, `404`, `409`, `422` |
| 16 | `PATCH` | `/categories/{id}` 🔒 | Update | `200` | `401`, `404`, `409`, `422` |
| 17 | `DELETE` | `/categories/{id}` 🔒 | Delete an empty category | `204` | `401`, `404`, `409` |
| 18 | `GET` | `/categories/{id}/subscriptions` 🔒 | Your subscriptions in the category | `200` | `401`, `404` |
| **Tags** (shared, many-to-many) |||||
| 19 | `GET` | `/tags` | List (public) | `200` | `422` |
| 20 | `POST` | `/tags` 🔒 | Create `{"name", "color"}` | `201` | `401`, `409`, `422` |
| 21 | `GET` | `/tags/{id}` | Get one (public) | `200` | `404` |
| 22 | `PUT` | `/tags/{id}` 🔒 | Replace | `200` | `401`, `404`, `409`, `422` |
| 23 | `PATCH` | `/tags/{id}` 🔒 | Update | `200` | `401`, `404`, `409`, `422` |
| 24 | `DELETE` | `/tags/{id}` 🔒 | Delete (removed from subscriptions) | `204` | `401`, `404` |
| 25 | `GET` | `/tags/{id}/subscriptions` 🔒 | Your subscriptions with the tag | `200` | `401`, `404` |
| **Subscriptions** (yours only) |||||
| 26 | `GET` | `/subscriptions` 🔒 | List with filters, search, sorting | `200` | `401`, `422` |
| 27 | `GET` | `/subscriptions/stats` 🔒 | Spending statistics | `200` | `401` |
| 28 | `GET` | `/subscriptions/upcoming?days=30` 🔒 | Charges in the next N days | `200` | `401`, `422` |
| 29 | `POST` | `/subscriptions` 🔒 | Create (with `tag_ids`) | `201` | `401`, `404`, `409`, `422` |
| 30 | `GET` | `/subscriptions/{id}` 🔒 | Get one | `200` | `401`, `403`, `404` |
| 31 | `PUT` | `/subscriptions/{id}` 🔒 | Replace | `200` | `401`, `403`, `404`, `409`, `422` |
| 32 | `PATCH` | `/subscriptions/{id}` 🔒 | Update (cancel, tags...) | `200` | `401`, `403`, `404`, `409`, `422` |
| 33 | `DELETE` | `/subscriptions/{id}` 🔒 | Delete with its payments | `204` | `401`, `403`, `404` |
| 34 | `GET` | `/subscriptions/{id}/payments` 🔒 | Payment history | `200` | `401`, `403`, `404` |
| 35 | `POST` | `/subscriptions/{id}/payments` 🔒 | Record a payment | `201` | `401`, `403`, `404`, `409`, `422` |
| **Payments** (of your subscriptions) |||||
| 36 | `GET` | `/payments` 🔒 | List | `200` | `401`, `422` |
| 37 | `GET` | `/payments/{id}` 🔒 | Get one | `200` | `401`, `403`, `404` |
| 38 | `PUT` | `/payments/{id}` 🔒 | Replace `{"paid_at", "amount", "note"}` | `200` | `401`, `403`, `404`, `409`, `422` |
| 39 | `PATCH` | `/payments/{id}` 🔒 | Update | `200` | `401`, `403`, `404`, `409`, `422` |
| 40 | `DELETE` | `/payments/{id}` 🔒 | Delete | `204` | `401`, `403`, `404` |

Request and response bodies, validation rules and examples are in Swagger (`/docs`). The subscription and payment rules are the same as in hw3 (dates, one payment per day, currency of a paid subscription cannot change...). Errors: `{"detail": "message"}`, or for body validation `{"detail": [{"loc": ["body", "price"], "msg": "..."}]}`.

### curl

```bash
# sign up (or log in) and keep the token
curl -X POST http://localhost:8000/auth/signup -H "Content-Type: application/json" \
  -d '{"username": "student", "password": "secret123"}'
TOKEN=$(curl -s -X POST http://localhost:8000/auth/login \
  -d "username=aslan&password=password123" | python3 -c "import sys, json; print(json.load(sys.stdin)['access_token'])")

curl http://localhost:8000/tags                                          # public
curl http://localhost:8000/subscriptions                                 # 401
curl http://localhost:8000/subscriptions -H "Authorization: Bearer $TOKEN"
curl -X POST http://localhost:8000/subscriptions -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -d '{"category_id": 2, "name": "Apple Music", "price": 1290,
  "currency": "KZT", "billing_cycle": "monthly", "start_date": "2026-11-01", "tag_ids": [2, 7]}'
curl -X PATCH http://localhost:8000/users/me -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -d '{"username": "aslan2"}'
```

## Frontend

| Route | Access | What it does |
|---|---|---|
| `/` | public | Landing page; popular categories and tags from the **public** API |
| `/catalog` | public, editing needs login | Categories and tags: everyone sees them, logged-in users add, edit and delete |
| `/login`, `/signup` | guests only | Forms; after login you go back to the page you tried to open |
| `/subscriptions` | 🔒 protected | **Main feature:** your subscriptions with tags, stats (monthly spend, budget %, next charge), next 30 days; add / edit / cancel / resume / delete |
| `/subscriptions/:id` | 🔒 protected | Details and payment history: record, edit, delete payments |
| `/profile` | 🔒 protected | Current user info, change username, change password, edit profile, delete account |

How it handles the requirements:

* **JWT tokens** (`src/api/client.js`): access and refresh tokens are kept in `localStorage`. Every request gets `Authorization: Bearer ...`. If the access token is expired (checked from its `exp` claim) or the API answers `401`, the client calls `/auth/refresh` once (one refresh at a time even with parallel requests) and repeats the request. If that fails, the tokens are removed and the user is sent to `/login` with "Your session has expired". After a password change the new token pair from the API replaces the old one.
* **Protected routes** (`src/auth/ProtectedRoute.jsx`): `<ProtectedRoute>` redirects guests to `/login` and remembers the page; while the saved token is being checked on page reload it shows a spinner instead of flashing the login page.
* **Auth state** (`src/auth/AuthContext.jsx`): `useAuth()` gives `user`, `login`, `signup`, `logout`, `refreshUser` via React context.
* **Errors**: `ApiError` carries the HTTP status and the API message; `422` field errors are shown under the matching input (e.g. "username: String should have at least 3 characters"). Network errors and `401/403/404/409/5xx` get readable messages in red alerts.
* **Loading states**: `useApi` / `useMutation` hooks (`src/hooks/useApi.js`) track `loading` / `pending`; pages show spinners and buttons say "Saving..." and are disabled while a request is running.

Run without Docker (hot reload): start the API (`docker compose up db backend`), then

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173, /api is proxied to http://localhost:8000
```

## Project structure

```
hw4/
├── docker-compose.yml               # db + backend + frontend
├── .env.example
├── backend/
│   ├── Dockerfile
│   ├── requirements.txt
│   └── app/
│       ├── main.py                  # FastAPI app, CORS, startup (tables + seed), /health
│       ├── config.py                # settings from environment variables (DB, JWT, CORS, seed)
│       ├── security.py              # bcrypt, JWT create/verify, get_current_user dependency
│       ├── models.py                # User, Profile, Tag, subscription_tags, Category, Subscription, Payment
│       ├── schemas.py               # Pydantic request/response models and validation
│       ├── billing.py               # next payment date, monthly/yearly cost
│       ├── seed.py                  # demo data (≥10 rows per table): python -m app.seed [--reset]
│       └── routers/
│           ├── auth.py              # /auth/signup, /auth/login, /auth/refresh
│           ├── users.py             # /users/me, password, profile
│           ├── categories.py        # /categories
│           ├── tags.py              # /tags
│           ├── subscriptions.py     # /subscriptions, stats, upcoming, payments of a subscription
│           ├── payments.py          # /payments
│           └── common.py            # 401/403/404/409 helpers, sorting, pagination
└── frontend/
    ├── Dockerfile                   # node build -> nginx
    ├── nginx.conf                   # static files + /api proxy + SPA fallback
    ├── package.json, vite.config.js, index.html
    └── src/
        ├── main.jsx, App.jsx        # router: public, guest-only and protected routes
        ├── api/client.js            # fetch wrapper: tokens, refresh, errors
        ├── auth/                    # AuthContext, ProtectedRoute / GuestRoute
        ├── hooks/useApi.js          # loading / error state for requests
        ├── components/              # Layout, SubscriptionForm, Alert, Spinner, Field, TagChip
        ├── pages/                   # Home, Catalog, Login, Signup, Profile, Subscriptions, SubscriptionDetail
        ├── format.js                # money and date formatting
        └── index.css
```

## Environment variables

| Variable | Used by | Example | Description |
|---|---|---|---|
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | db, backend | `subtrack` ... | Database |
| `APP_NAME` | backend | `SubTrack API` | Title in Swagger |
| `APP_PORT` | compose | `8000` | Host port of the API |
| `FRONTEND_PORT` | compose | `3000` | Host port of the frontend |
| `JWT_SECRET` | backend | `openssl rand -hex 32` | Key that signs the tokens. **Required** |
| `ACCESS_TOKEN_MINUTES` | backend | `15` | Access token lifetime |
| `REFRESH_TOKEN_DAYS` | backend | `7` | Refresh token lifetime |
| `SEED_ON_STARTUP` | backend | `true` | Fill an empty database with demo data |
| `CORS_ORIGINS` | backend | `http://localhost:5173,...` | Origins that may call the API directly (Vite dev server) |

## Useful commands

```bash
docker compose up --build                 # build and start all three services
docker compose ps                         # status and health
docker compose logs -f backend            # backend logs (seed summary on first start)
docker compose exec db psql -U subtrack_user -d subtrack -c "\dt"
docker compose exec db psql -U subtrack_user -d subtrack -c "SELECT id, username, token_version FROM users"
docker compose down                       # stop, keep data
docker compose down -v                    # stop and delete the database
```
