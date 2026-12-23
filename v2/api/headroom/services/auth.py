from __future__ import annotations

import uuid
from datetime import timedelta
from typing import Any

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from headroom import v1_client
from headroom import v1_tables as v1
from headroom.config import settings
from headroom.db import now
from headroom.errors import Unauthorized
from headroom.models import AuthSession, Profile, V1Credential
from headroom.security import access_token, encrypt, read_refresh_token, refresh_token

# A client that never received our reply will retry with the old token.
REUSE_GRACE = timedelta(seconds=20)
# However active, a session ends and asks for the password again.
MAX_AGE = timedelta(days=180)


async def start(session: AsyncSession, pair: dict[str, Any], device: str) -> dict[str, Any]:
    """Turn a successful V1 sign-in into a V2 session."""
    user = await v1_client.me(pair["access_token"])
    user_id = uuid.UUID(user["id"])
    t = now()
    await session.execute(
        insert(Profile)
        .values(
            id=uuid.uuid4(),
            user_id=user_id,
            email=user["email"],
            full_name=user.get("full_name"),
            buffer_cents=20_000,
            count_card_debt=True,
            entitlement=settings.default_entitlement,
        )
        .on_conflict_do_update(
            index_elements=[Profile.user_id],
            set_={"email": user["email"], "full_name": user.get("full_name"), "updated_at": t},
        )
    )
    tokens = {
        "access_encrypted": encrypt(pair["access_token"]),
        "refresh_encrypted": encrypt(pair["refresh_token"]),
        "broken_at": None,
    }
    await session.execute(
        insert(V1Credential)
        .values(id=uuid.uuid4(), user_id=user_id, **tokens)
        .on_conflict_do_update(
            index_elements=[V1Credential.user_id], set_={**tokens, "updated_at": t}
        )
    )
    row = AuthSession(
        id=uuid.uuid4(),
        user_id=user_id,
        generation=0,
        rotated_at=t,
        expires_at=t + timedelta(days=settings.refresh_token_days),
        device=device[:120] or "Unknown device",
    )
    session.add(row)
    await session.commit()
    return {
        "access_token": access_token(user_id, row.id),
        "refresh_token": refresh_token(row.id, 0),
    }


async def refresh(session: AsyncSession, token: str) -> dict[str, Any]:
    session_id, generation = read_refresh_token(token)
    row = await session.scalar(
        select(AuthSession).where(AuthSession.id == session_id).with_for_update()
    )
    t = now()
    if row is None or row.revoked_at or min(row.expires_at, row.created_at + MAX_AGE) <= t:
        raise Unauthorized("Your session has expired.")
    if not await is_active(session, row.user_id):
        raise Unauthorized("This account is not active.")
    if generation != row.generation:
        if generation != row.generation - 1 or t - row.rotated_at > REUSE_GRACE:
            # An old token turning up later means a copy exists. End the session.
            row.revoked_at = t
            await session.commit()
            raise Unauthorized("Your session has expired.", code="token_reused")
    else:
        row.generation += 1
        row.rotated_at = t
        row.expires_at = t + timedelta(days=settings.refresh_token_days)
    pair = {
        "access_token": access_token(row.user_id, row.id),
        "refresh_token": refresh_token(row.id, row.generation),
    }
    await session.commit()
    return pair


async def is_active(session: AsyncSession, user_id: uuid.UUID) -> bool:
    """V1 owns accounts. One disabled or deleted there is closed here too."""
    u = v1.users
    return bool(await session.scalar(select(u.c.is_active).where(u.c.id == user_id)))


async def revoke(
    session: AsyncSession, user_id: uuid.UUID, *, only: uuid.UUID | None, keep: uuid.UUID | None
) -> None:
    stmt = update(AuthSession).where(
        AuthSession.user_id == user_id, AuthSession.revoked_at.is_(None)
    )
    if only:
        stmt = stmt.where(AuthSession.id == only)
    if keep:
        stmt = stmt.where(AuthSession.id != keep)
    await session.execute(stmt.values(revoked_at=now()))
    await session.commit()
