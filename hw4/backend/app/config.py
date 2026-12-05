import os

from sqlalchemy.engine import URL


def _required(name: str) -> str:
    value = os.getenv(name)
    if not value:
        raise RuntimeError(f"Environment variable {name} is not set")
    return value


def _flag(name: str, default: str = "false") -> bool:
    return os.getenv(name, default).strip().lower() in {"1", "true", "yes", "on"}


class Settings:

    def __init__(self) -> None:
        self.app_name = os.getenv("APP_NAME", "SubTrack API")
        self.database_url = URL.create(
            drivername="postgresql+psycopg2",
            username=_required("POSTGRES_USER"),
            password=_required("POSTGRES_PASSWORD"),
            host=os.getenv("POSTGRES_HOST", "db"),
            port=int(os.getenv("POSTGRES_PORT", "5432")),
            database=_required("POSTGRES_DB"),
        )

        # ---- JWT
        self.jwt_secret = _required("JWT_SECRET")
        self.jwt_algorithm = "HS256"
        self.access_token_minutes = int(os.getenv("ACCESS_TOKEN_MINUTES", "15"))
        self.refresh_token_days = int(os.getenv("REFRESH_TOKEN_DAYS", "7"))

        # ---- frontend dev server (Vite) calls the API directly -> CORS
        self.cors_origins = [
            origin.strip()
            for origin in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://localhost:3000").split(",")
            if origin.strip()
        ]

        # ---- fill an empty database with demo data on startup
        self.seed_on_startup = _flag("SEED_ON_STARTUP", "true")


settings = Settings()
