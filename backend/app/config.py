from __future__ import annotations
"""
AuditLens AI — Application Configuration
==========================================
All secrets loaded from environment variables / .env file.
"""

from functools import lru_cache
from typing import List

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )

    # ── App ───────────────────────────────────────────────────────────────────
    APP_NAME: str = "AuditLens AI"
    APP_VERSION: str = "1.0.0"
    ENVIRONMENT: str = "development"
    DEBUG: bool = False

    # ── Database ──────────────────────────────────────────────────────────────
    DATABASE_URL: str = "postgresql+asyncpg://auditlens:auditlens@localhost:5432/auditlens_ai"

    # ── Redis ─────────────────────────────────────────────────────────────────
    REDIS_URL: str = "redis://localhost:6379/0"
    CELERY_BROKER_URL: str = "redis://localhost:6379/1"
    CELERY_RESULT_BACKEND: str = "redis://localhost:6379/2"

    # ── Elasticsearch ─────────────────────────────────────────────────────────
    ELASTICSEARCH_URL: str = "http://localhost:9200"
    ELASTICSEARCH_INDEX_JE: str = "journal_entries"
    ELASTICSEARCH_INDEX_WORKPAPERS: str = "workpapers"

    # ── JWT / Auth ────────────────────────────────────────────────────────────
    SECRET_KEY: str
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30

    @field_validator("SECRET_KEY")
    @classmethod
    def validate_secret_key(cls, v: str) -> str:
        weak = {"change-me-before-production", "change-me-in-production", "secret", ""}
        if v.lower() in weak or len(v) < 32:
            raise ValueError("SECRET_KEY must be at least 32 chars and not a known weak default")
        return v
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    # ── OpenAI ────────────────────────────────────────────────────────────────
    OPENAI_API_KEY: str = ""
    OPENAI_MODEL: str = "gpt-4.1-nano-2025-04-14"
    OPENAI_MAX_TOKENS: int = 4096

    # ── DeepInfra Whisper v3 ──────────────────────────────────────────────────
    DEEPINFRA_API_KEY: str = ""
    DEEPINFRA_WHISPER_ENDPOINT: str = (
        "https://api.deepinfra.com/v1/inference/openai/audio/transcriptions"
    )
    DEEPINFRA_WHISPER_MODEL: str = "openai/whisper-large-v3"

    # ── Azure Document Intelligence ───────────────────────────────────────────
    AZURE_DI_ENDPOINT: str = ""
    AZURE_DI_KEY: str = ""

    # ── CORS ──────────────────────────────────────────────────────────────────
    ALLOWED_ORIGINS: str = "http://localhost:5173,http://localhost:3000"
    RATE_LIMIT_PER_MINUTE: int = 60

    @property
    def allowed_origins_list(self) -> List[str]:
        return [o.strip() for o in self.ALLOWED_ORIGINS.split(",") if o.strip()]

    # ── Audit / Compliance ────────────────────────────────────────────────────
    ANOMALY_HIGH_RISK_THRESHOLD: int = 70
    ANOMALY_MEDIUM_RISK_THRESHOLD: int = 40
    ROUND_AMOUNT_THRESHOLD: float = 1000.0
    BENFORD_SIGNIFICANCE_LEVEL: float = 0.05

    # ── Workpaper signing ─────────────────────────────────────────────────────
    SIGNING_KEY_PATH: str = ""  # RSA private key path for digital signatures
    AUDIT_TRAIL_EXPORT_EXPIRY_HOURS: int = 168  # 7 days


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
