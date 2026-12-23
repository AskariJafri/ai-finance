from __future__ import annotations

import uuid
from datetime import timedelta
from typing import Any

from sqlalchemy import or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from headroom import v1_client
from headroom.config import settings
from headroom.db import now
from headroom.errors import Unauthorized
from headroom.models import AuthSession, Profile, V1Credential
from headroom.security import access_token, digest, encrypt, new_refresh_token

# A client that never received our reply will retry with the old token.
REUSE_GRACE = timedelta(seconds=20)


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
    refresh = new_refresh_token()
    row = AuthSession(
        id=uuid.uuid4(),
        user_id=user_id,
        refresh_hash=digest(refresh),
        rotated_at=t,
        expires_at=t + timedelta(days=settings.refresh_token_days),
        device=device[:120] or "Unknown device",
    )
    session.add(row)
    await session.commit()
    return {"access_token": access_token(user_id, row.id), "refresh_token": refresh}


async def refresh(session: AsyncSession, token: str) -> dict[str, Any]:
    h = digest(token)
    row = (
        await session.execute(
            select(AuthSession)
            .where(or_(AuthSession.refresh_hash == h, AuthSession.previous_hash == h))
            .with_for_update()
        )
    ).scalar_one_or_none()
    t = now()
    if row is None or row.revoked_at or row.expires_at <= t:
        raise Unauthorized("Your session has expired.")
    if row.refresh_hash != h and t - row.rotated_at > REUSE_GRACE:
        # An old token turning up later means a copy exists. End the session.
        row.revoked_at = t
        await session.commit()
        raise Unauthorized("Your session has expired.", code="token_reused")
    new = new_refresh_token()
    row.previous_hash, row.refresh_hash = h, digest(new)
    row.rotated_at = t
    row.expires_at = t + timedelta(days=settings.refresh_token_days)
    await session.commit()
    return {"access_token": access_token(row.user_id, row.id), "refresh_token": new}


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
