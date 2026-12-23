"""The only way V2 causes a write to V1's data: by asking V1 to do it."""

from __future__ import annotations

import time
import uuid
from typing import Any

import httpx
import jwt
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from headroom.config import settings
from headroom.db import now
from headroom.errors import AppError, Unauthorized, V1Crashed, V1SignInNeeded, V1Unavailable
from headroom.http import get_http
from headroom.models import V1Credential
from headroom.security import decrypt, encrypt


def _detail(resp: httpx.Response) -> str:
    try:
        detail = resp.json().get("detail")
    except (ValueError, AttributeError):
        detail = None
    return detail if isinstance(detail, str) else "The request was not accepted."


async def raw(
    method: str,
    path: str,
    *,
    token: str | None = None,
    json: Any = None,
    params: Any = None,
    slow: bool = False,
) -> httpx.Response:
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    timeout = settings.v1_slow_timeout_seconds if slow else settings.v1_timeout_seconds
    try:
        resp = await get_http().request(
            method,
            settings.v1_api_url.rstrip("/") + path,
            json=json,
            params=params,
            headers=headers,
            timeout=timeout,
        )
    except httpx.HTTPError as exc:
        raise V1Unavailable("The account service is not responding. Try again shortly.") from exc
    if resp.status_code == 500:
        raise V1Crashed("The account service had a problem. Try again shortly.")
    if resp.status_code > 500:
        raise V1Unavailable("The account service had a problem. Try again shortly.")
    return resp


async def sign_in(email: str, password: str) -> dict[str, Any]:
    resp = await raw("POST", "/auth/login", json={"email": email, "password": password})
    if resp.status_code != 200:
        raise Unauthorized("Incorrect email or password.", code="bad_credentials")
    return resp.json()


async def register(email: str, password: str, full_name: str | None) -> dict[str, Any]:
    body = {"email": email, "password": password, "full_name": full_name}
    resp = await raw("POST", "/auth/register", json=body)
    if resp.status_code not in (200, 201):
        status = resp.status_code if resp.status_code in (409, 422) else 400
        raise AppError(_detail(resp), code="sign_up_failed", status=status)
    return resp.json()


async def me(token: str) -> dict[str, Any]:
    resp = await raw("GET", "/auth/me", token=token)
    if resp.status_code != 200:
        raise Unauthorized("Could not read your account.")
    return resp.json()


def _fresh(token: str) -> bool:
    try:
        # Not a security check: V1 verifies its own token. This only avoids a
        # round trip we know will fail.
        claims = jwt.decode(token, options={"verify_signature": False})
        return float(claims.get("exp", 0)) > time.time() + 60
    except jwt.InvalidTokenError:
        return False


class V1Client:
    def __init__(self, session: AsyncSession, user_id: uuid.UUID) -> None:
        self.session = session
        self.user_id = user_id

    async def _token(self, *, force: bool = False) -> str:
        cred = (
            await self.session.execute(
                select(V1Credential).where(V1Credential.user_id == self.user_id).with_for_update()
            )
        ).scalar_one_or_none()
        if cred is None or cred.broken_at is not None:
            await self.session.rollback()
            raise V1SignInNeeded("Sign in again to reconnect bank sync and investing.")
        token = decrypt(cred.access_encrypted)
        if force or not _fresh(token):
            resp = await raw(
                "POST", "/auth/refresh", json={"refresh_token": decrypt(cred.refresh_encrypted)}
            )
            if resp.status_code not in (200, 401):
                # A busy or misconfigured moment, not a refused credential.
                await self.session.rollback()
                raise V1Unavailable("The account service had a problem. Try again shortly.")
            if resp.status_code == 401:
                cred.broken_at = now()
                await self.session.commit()
                raise V1SignInNeeded("Sign in again to reconnect bank sync and investing.")
            pair = resp.json()
            token = pair["access_token"]
            cred.access_encrypted = encrypt(token)
            cred.refresh_encrypted = encrypt(pair["refresh_token"])
        # Release the row before the real call, which can take minutes.
        await self.session.commit()
        return token

    async def ready(self) -> None:
        """Raise now if V1 cannot be reached or will not accept us."""
        await self._token()

    async def call(
        self, method: str, path: str, *, json: Any = None, params: Any = None, slow: bool = False
    ) -> Any:
        token = await self._token()
        resp = await raw(method, path, token=token, json=json, params=params, slow=slow)
        if resp.status_code == 401:
            # A 401 means V1 did nothing, so repeating is safe for any method.
            token = await self._token(force=True)
            resp = await raw(method, path, token=token, json=json, params=params, slow=slow)
        if resp.status_code >= 400:
            raise AppError(_detail(resp), code="v1_refused", status=resp.status_code)
        return resp.json() if resp.content else None
