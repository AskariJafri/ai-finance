from __future__ import annotations

import uuid
from datetime import date
from typing import Any

from fastapi import APIRouter, Request
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import delete, select

from headroom import v1_client
from headroom.db import Base, now
from headroom.deps import DB, UserId, client_ip
from headroom.errors import AppError
from headroom.limits import plan_dict
from headroom.models import (
    Account,
    AuthSession,
    BalanceSnapshot,
    Budget,
    Category,
    ChatMessage,
    Connection,
    Goal,
    Overlay,
    Profile,
    RecurringSeries,
    RegisteredRoom,
    ReviewDecision,
    Rule,
    V1Credential,
)
from headroom.security import digest, rate_limit
from headroom.services import auth, banks
from headroom.services.money import profile_for

router = APIRouter()


class SignIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)
    device: str = Field(default="", max_length=200)


class SignUp(SignIn):
    password: str = Field(min_length=8, max_length=128)
    full_name: str | None = Field(default=None, max_length=200)


class Refresh(BaseModel):
    refresh_token: str = Field(min_length=20, max_length=200)


@router.post("/auth/sign-in")
async def sign_in(body: SignIn, request: Request, db: DB) -> dict[str, Any]:
    await rate_limit(db, "ip", client_ip(request), 30, 15)
    await rate_limit(db, "login", body.email, 8, 15)
    return await auth.start(db, await v1_client.sign_in(body.email, body.password), body.device)


@router.post("/auth/sign-up", status_code=201)
async def sign_up(body: SignUp, request: Request, db: DB) -> dict[str, Any]:
    await rate_limit(db, "signup", client_ip(request), 5, 60)
    pair = await v1_client.register(body.email, body.password, body.full_name)
    return await auth.start(db, pair, body.device)


@router.post("/auth/refresh")
async def refresh(body: Refresh, db: DB) -> dict[str, Any]:
    return await auth.refresh(db, body.refresh_token)


@router.post("/auth/sign-out", status_code=204)
async def sign_out(user: UserId, request: Request, db: DB) -> None:
    await auth.revoke(db, user, only=request.state.session_id, keep=None)


@router.get("/sessions")
async def sessions(user: UserId, request: Request, db: DB) -> list[dict[str, Any]]:
    rows = await db.scalars(
        select(AuthSession)
        .where(
            AuthSession.user_id == user,
            AuthSession.revoked_at.is_(None),
            AuthSession.expires_at > now(),
        )
        .order_by(AuthSession.rotated_at.desc())
    )
    return [
        {
            "id": r.id,
            "device": r.device,
            "last_used": r.rotated_at,
            "current": r.id == request.state.session_id,
        }
        for r in rows
    ]


@router.delete("/sessions/{session_id}", status_code=204)
async def end_session(session_id: uuid.UUID, user: UserId, db: DB) -> None:
    await auth.revoke(db, user, only=session_id, keep=None)


@router.post("/sessions/end-others", status_code=204)
async def end_others(user: UserId, request: Request, db: DB) -> None:
    await auth.revoke(db, user, only=None, keep=request.state.session_id)


def profile_out(p: Profile) -> dict[str, Any]:
    return {
        "email": p.email,
        "full_name": p.full_name,
        "buffer_cents": p.buffer_cents,
        "next_payday": p.next_payday,
        "pay_every_days": p.pay_every_days,
        "count_card_debt": p.count_card_debt,
        "onboarded": p.onboarded_at is not None,
        "plan": plan_dict(p.entitlement),
    }


@router.get("/me")
async def me(user: UserId, db: DB) -> dict[str, Any]:
    p = await profile_for(db, user)
    cred = await db.scalar(select(V1Credential).where(V1Credential.user_id == user))
    return profile_out(p) | {"v1_connected": bool(cred and cred.broken_at is None)}


class ProfilePatch(BaseModel):
    buffer_cents: int | None = Field(default=None, ge=0, le=100_000_000)
    next_payday: date | None = None
    pay_every_days: int | None = Field(default=None, ge=7, le=31)
    count_card_debt: bool | None = None
    onboarded: bool | None = None


@router.patch("/me")
async def update_me(body: ProfilePatch, user: UserId, db: DB) -> dict[str, Any]:
    p = await profile_for(db, user)
    sent = body.model_fields_set
    if body.buffer_cents is not None:
        p.buffer_cents = body.buffer_cents
    if body.count_card_debt is not None:
        p.count_card_debt = body.count_card_debt
    if "next_payday" in sent:
        p.next_payday = body.next_payday
    if "pay_every_days" in sent:
        p.pay_every_days = body.pay_every_days
    if body.onboarded:
        p.onboarded_at = p.onboarded_at or now()
    await db.commit()
    return profile_out(p)


# Never exported: credentials, tokens and hashes.
EXPORT = (
    Category, Budget, Goal, Overlay, Rule, RecurringSeries, RegisteredRoom, ReviewDecision,
    Connection, Account, BalanceSnapshot, ChatMessage,
)  # fmt: skip
PRIVATE = {"user_id", "token_encrypted", "cursor", "item_id", "external_id"}


@router.get("/export")
async def export(user: UserId, db: DB) -> dict[str, Any]:
    """Everything the user created in V2. Transactions export as CSV."""
    out: dict[str, Any] = {
        "exported_at": now(),
        "profile": profile_out(await profile_for(db, user)),
    }
    for model in EXPORT:
        rows = await db.scalars(select(model).where(model.user_id == user))
        out[model.__tablename__] = [
            {c.key: getattr(r, c.key) for c in model.__table__.columns if c.key not in PRIVATE}
            for r in rows
        ]
    return out


class Erase(BaseModel):
    password: str = Field(min_length=1, max_length=128)


@router.post("/erase")
async def erase(body: Erase, user: UserId, db: DB) -> dict[str, Any]:
    """Delete everything V2 holds for this user. V1 and its data are untouched."""
    p = await profile_for(db, user)
    await rate_limit(db, "erase", digest(str(user)), 5, 15)
    await v1_client.sign_in(p.email, body.password)
    kept: list[str] = []
    linked = await db.execute(
        select(Connection.id, Connection.name).where(
            Connection.user_id == user, Connection.kind == "plaid"
        )
    )
    for id_, name in linked.all():
        try:
            await banks.remove_connection(db, user, id_)
        except AppError:
            await db.rollback()
            kept.append(name)
    for table in reversed(Base.metadata.sorted_tables):
        if "user_id" in table.c:
            await db.execute(delete(table).where(table.c.user_id == user))
    await db.commit()
    return {"erased": True, "bank_access_not_revoked": kept}
