from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from headroom import v1_tables as v1
from headroom.config import settings
from headroom.db import get_session
from headroom.errors import Unauthorized
from headroom.models import AuthSession
from headroom.security import read_access_token

DB = Annotated[AsyncSession, Depends(get_session)]
_bearer = HTTPBearer(auto_error=False)


async def current(
    request: Request,
    db: DB,
    creds: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> uuid.UUID:
    if creds is None:
        raise Unauthorized("Sign in to continue.")
    user_id, session_id = read_access_token(creds.credentials)
    # Checked every time, so signing out a lost phone works at once.
    live = await db.scalar(
        select(AuthSession.id)
        .join(v1.users, v1.users.c.id == AuthSession.user_id)
        .where(
            AuthSession.id == session_id,
            AuthSession.user_id == user_id,
            AuthSession.revoked_at.is_(None),
            v1.users.c.is_active.is_(True),
        )
    )
    if live is None:
        raise Unauthorized("Your session has ended.")
    request.state.session_id = session_id
    return user_id


UserId = Annotated[uuid.UUID, Depends(current)]


def client_ip(request: Request) -> str:
    if settings.trust_proxy_headers:
        forwarded = request.headers.get("x-vercel-forwarded-for") or request.headers.get(
            "x-forwarded-for"
        )
        if forwarded:
            return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"
