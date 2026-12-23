from __future__ import annotations

import hashlib
import hmac
import uuid
from datetime import timedelta
from functools import lru_cache

import jwt
from cryptography.fernet import Fernet
from sqlalchemy import case, func
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from headroom.config import settings
from headroom.db import now
from headroom.errors import TooMany, Unauthorized
from headroom.models import RateLimit

ISSUER = "headroom-v2"


@lru_cache
def cipher() -> Fernet:
    return Fernet(settings.encryption_key.encode())


def encrypt(value: str) -> str:
    return cipher().encrypt(value.encode()).decode()


def decrypt(value: str) -> str:
    return cipher().decrypt(value.encode()).decode()


def refresh_token(session_id: uuid.UUID, generation: int) -> str:
    """Numbered and signed, so the same step always yields the same token: two
    tabs refreshing together agree, and any earlier token is recognisable."""
    body = f"{session_id.hex}.{generation}"
    key = f"refresh:{settings.session_secret}".encode()
    return f"{body}.{hmac.new(key, body.encode(), hashlib.sha256).hexdigest()}"


def read_refresh_token(token: str) -> tuple[uuid.UUID, int]:
    try:
        sid, generation, _ = token.split(".")
        session_id, n = uuid.UUID(sid), int(generation)
    except ValueError as exc:
        raise Unauthorized("Your session has expired.") from exc
    if not hmac.compare_digest(token.encode(), refresh_token(session_id, n).encode()):
        raise Unauthorized("Your session has expired.")
    return session_id, n


def digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def access_token(user_id: uuid.UUID, session_id: uuid.UUID) -> str:
    issued = now()
    return jwt.encode(
        {
            "iss": ISSUER,
            "sub": str(user_id),
            "sid": str(session_id),
            "iat": issued,
            "exp": issued + timedelta(minutes=settings.access_token_minutes),
        },
        settings.session_secret,
        algorithm="HS256",
    )


def read_access_token(token: str) -> tuple[uuid.UUID, uuid.UUID]:
    try:
        claims = jwt.decode(
            token,
            settings.session_secret,
            algorithms=["HS256"],
            issuer=ISSUER,
            options={"require": ["exp", "sub", "sid", "iss"]},
        )
        return uuid.UUID(claims["sub"]), uuid.UUID(claims["sid"])
    except (jwt.InvalidTokenError, ValueError, KeyError) as exc:
        raise Unauthorized("Your session has expired.") from exc


async def rate_limit(session: AsyncSession, name: str, who: str, limit: int, minutes: int) -> None:
    """Fixed window, counted in Postgres so every server instance shares it.

    Commits at once: a failed attempt must count even though the request that
    made it is about to roll back.
    """
    key = f"{name}:{digest(who.lower())[:48]}"
    t = now()
    expired = RateLimit.window_start < t - timedelta(minutes=minutes)
    stmt = (
        insert(RateLimit)
        .values(key=key, window_start=t, count=1)
        .on_conflict_do_update(
            index_elements=[RateLimit.key],
            set_={
                "count": case((expired, 1), else_=RateLimit.count + 1),
                "window_start": case((expired, t), else_=RateLimit.window_start),
            },
        )
        .returning(func.coalesce(RateLimit.count, 1))
    )
    count = (await session.execute(stmt)).scalar_one()
    await session.commit()
    if count > limit:
        raise TooMany(f"Too many attempts. Try again in {minutes} minutes.")
