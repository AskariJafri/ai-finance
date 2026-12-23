"""Settings. Every value comes from the environment; see ``.env.example``."""

from __future__ import annotations

import json
import os
from typing import Annotated, Any, Literal, Self
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from cryptography.fernet import Fernet
from pydantic import BaseModel, Field, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

PRODUCT_NAME = "Headroom"
DEV_SECRET = "dev-only-secret-change-me-dev-only-secret"  # noqa: S105
DEV_KEY = "ZGV2LW9ubHkta2V5LWRldi1vbmx5LWtleS0xMjM0NTY="


def _valid_key(key: str) -> bool:
    try:
        Fernet(key.encode())
    except ValueError:
        return False
    return True


class LLMEndpoint(BaseModel):
    """Same shape as V1's ``LLM_FALLBACKS`` entries, so one value serves both."""

    base_url: str
    model: str
    api_key: str = ""
    max_tokens: int | None = None
    json_mode: bool | None = None
    extra_body: dict[str, Any] = Field(default_factory=dict)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    environment: Literal["local", "test", "production"] = "local"
    # The restricted role: SELECT on named V1 columns, DML on schema v2 only.
    database_url: str = "postgresql+asyncpg://v2_app:v2_app@localhost:5440/v2dev"
    database_ssl: bool = False
    database_null_pool: bool = False
    database_pgbouncer: bool = False

    v1_api_url: str = "http://localhost:8010/api/v1"
    v1_timeout_seconds: float = 25.0
    # V1 builds an investing plan inside one request when serverless.
    v1_slow_timeout_seconds: float = 240.0

    session_secret: str = DEV_SECRET
    encryption_key: str = DEV_KEY
    access_token_minutes: int = 15
    refresh_token_days: int = 30
    cors_origins: str = "http://localhost:8081,http://localhost:8082"
    # Set only when a trusted proxy overwrites the header (Vercel does).
    trust_proxy_headers: bool = False

    cron_secret: str = ""
    job_time_budget_seconds: float = 240.0

    plaid_client_id: str = ""
    plaid_secret: str = ""
    plaid_env: Literal["sandbox", "production"] = "sandbox"
    plaid_country_codes: str = "CA"

    llm_base_url: str = "https://openrouter.ai/api/v1"
    llm_model: str = ""
    llm_api_key: str = ""
    llm_json_mode: bool = False
    llm_extra_body: Annotated[dict[str, Any], NoDecode] = Field(default_factory=dict)
    llm_fallbacks: Annotated[list[LLMEndpoint], NoDecode] = Field(default_factory=list)
    llm_timeout_seconds: float = 40.0
    # V2 shares V1's free allowance, so it stops well short of spending it.
    ai_daily_calls_global: int = 30

    default_entitlement: Literal["free", "full"] = "full"

    @field_validator("llm_extra_body", "llm_fallbacks", mode="before")
    @classmethod
    def _json(cls, value: Any, info: Any) -> Any:
        if isinstance(value, str):
            empty: Any = {} if info.field_name == "llm_extra_body" else []
            return json.loads(value) if value.strip() else empty
        return value

    @field_validator("database_url")
    @classmethod
    def _async_url(cls, value: str) -> str:
        parts = urlsplit(value)
        # libpq-only parameters that asyncpg rejects.
        query = [
            (k, v) for k, v in parse_qsl(parts.query) if k not in {"sslmode", "channel_binding"}
        ]
        scheme = "postgresql+asyncpg"
        return urlunsplit((scheme, parts.netloc, parts.path, urlencode(query), ""))

    @model_validator(mode="after")
    def _refuse_dev_secrets(self) -> Self:
        if self.environment != "production" and os.environ.get("VERCEL"):
            raise ValueError("Set ENVIRONMENT=production on Vercel.")
        if self.environment == "production":
            weak = [
                name
                for name, bad in (
                    (
                        "SESSION_SECRET",
                        self.session_secret == DEV_SECRET or len(self.session_secret) < 32,
                    ),
                    (
                        "ENCRYPTION_KEY",
                        self.encryption_key == DEV_KEY or not _valid_key(self.encryption_key),
                    ),
                    ("CORS_ORIGINS", "*" in self.cors_origins or "localhost" in self.cors_origins),
                    ("CRON_SECRET", len(self.cron_secret) < 24),
                    ("DATABASE_SSL", not self.database_ssl),
                    ("TRUST_PROXY_HEADERS", not self.trust_proxy_headers),
                    ("V1_API_URL", not self.v1_api_url.startswith("https://")),
                )
                if bad
            ]
            if weak:
                raise ValueError(f"Unsafe production settings: {', '.join(weak)}")
        return self

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def plaid_enabled(self) -> bool:
        return bool(self.plaid_client_id and self.plaid_secret)

    @property
    def llm_endpoints(self) -> list[LLMEndpoint]:
        first = LLMEndpoint(
            base_url=self.llm_base_url,
            model=self.llm_model,
            api_key=self.llm_api_key,
            json_mode=self.llm_json_mode,
            extra_body=self.llm_extra_body,
        )
        return [e for e in (first, *self.llm_fallbacks) if e.api_key and e.model]


settings = Settings()
