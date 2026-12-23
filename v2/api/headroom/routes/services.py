from __future__ import annotations

import secrets
import time
import uuid
from datetime import timedelta
from typing import Any, Literal

from fastapi import APIRouter, Header, Request
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert

from headroom import limits
from headroom.config import settings
from headroom.db import now
from headroom.deps import DB, UserId
from headroom.domain.calendar import today
from headroom.errors import AppError, Invalid, LimitReached, Unauthorized
from headroom.models import ChatMessage, Job, LinkAttempt, Profile, RateLimit
from headroom.security import rate_limit
from headroom.services import ask, banks, investing, money
from headroom.services.money import profile_for

router = APIRouter()


# --- banks -------------------------------------------------------------------
@router.get("/connections")
async def connections(user: UserId, db: DB) -> dict[str, Any]:
    return {
        "connections": await banks.list_connections(db, user),
        "can_link": await banks.keys_for(db, user) is not None,
        "plaid_keys": await banks.keys_status(db, user),
    }


class PlaidKeysIn(BaseModel):
    client_id: str = Field(min_length=1, max_length=120, pattern=r"^[A-Za-z0-9_-]+$")
    secret: str = Field(min_length=1, max_length=200, pattern=r"^[A-Za-z0-9_-]+$")


@router.put("/plaid-keys")
async def save_plaid_keys(body: PlaidKeysIn, user: UserId, db: DB) -> dict[str, Any] | None:
    await rate_limit(db, "plaid-keys", str(user), 10, 10)
    return await banks.save_keys(db, user, body.client_id, body.secret)


@router.delete("/plaid-keys", status_code=204)
async def remove_plaid_keys(user: UserId, db: DB) -> None:
    await banks.remove_keys(db, user)


class LinkStart(BaseModel):
    redirect: str = Field(max_length=300)
    mobile: bool = False  # sent by installed apps; not used


@router.post("/connections/link")
async def link_start(body: LinkStart, user: UserId, db: DB) -> dict[str, Any]:
    return await banks.start_link(db, user, body.redirect)


@router.post("/connections/link/{attempt_id}")
async def link_finish(attempt_id: uuid.UUID, user: UserId, db: DB) -> dict[str, Any]:
    return await banks.finish_link(db, user, attempt_id)


@router.post("/connections/{connection_id}/reconnect")
async def reconnect(
    connection_id: uuid.UUID, body: LinkStart, user: UserId, db: DB
) -> dict[str, str]:
    await rate_limit(db, "reconnect", str(user), 10, 10)
    return await banks.reconnect(db, user, connection_id, body.redirect)


@router.delete("/connections/{connection_id}", status_code=204)
async def disconnect(connection_id: uuid.UUID, user: UserId, db: DB) -> None:
    await banks.remove_connection(db, user, connection_id)


@router.post("/sync")
async def sync(user: UserId, db: DB) -> dict[str, Any]:
    await rate_limit(db, "sync", str(user), 6, 10)
    return await banks.sync_all(db, user)


class FileIn(BaseModel):
    text: str = Field(min_length=1, max_length=2_000_000)
    spending_is_negative: bool = True
    day_first: bool = False


@router.post("/import/preview")
async def preview(body: FileIn, user: UserId, db: DB) -> dict[str, Any]:
    await rate_limit(db, "preview", str(user), 60, 10)
    r = banks.parse_file(body.text, body.spending_is_negative, body.day_first)
    return {
        "rows": [{"date": x.date, "name": x.name, "cents": x.cents} for x in r.rows[:8]],
        "count": len(r.rows),
        "skipped": r.skipped,
        "columns": r.columns,
        "ambiguous_dates": r.ambiguous_dates,
        "first": min(x.date for x in r.rows),
        "last": max(x.date for x in r.rows),
        "out_cents": sum(x.cents for x in r.rows if x.cents > 0),
        "in_cents": -sum(x.cents for x in r.rows if x.cents < 0),
    }


class ImportIn(FileIn):
    account_id: uuid.UUID | None = None
    account_name: str | None = Field(default=None, max_length=80)
    account_type: Literal["depository", "credit"] = "depository"
    currency: Literal["CAD", "USD"] = "CAD"
    balance_cents: int = Field(ge=-(10**12), le=10**12)


@router.post("/import")
async def import_file(body: ImportIn, user: UserId, db: DB) -> dict[str, Any]:
    await rate_limit(db, "import", str(user), 30, 10)
    return await banks.import_rows(
        db,
        user,
        banks.parse_file(body.text, body.spending_is_negative, body.day_first),
        account_id=body.account_id,
        account_name=(body.account_name or "").strip() or None,
        account_type=body.account_type,
        currency=body.currency,
        balance_cents=body.balance_cents,
    )


# --- ask ---------------------------------------------------------------------
@router.get("/ask")
async def history(user: UserId, db: DB) -> dict[str, Any]:
    rows = list(
        await db.scalars(
            select(ChatMessage)
            .where(ChatMessage.user_id == user)
            .order_by(ChatMessage.created_at.desc())
            .limit(100)
        )
    )
    return {
        "messages": [
            {"id": r.id, "role": r.role, "content": r.content, "source": r.source,
             "facts": r.facts or []}
            for r in reversed(rows)
        ],
        "ai": bool(settings.llm_endpoints),
    }  # fmt: skip


class Question(BaseModel):
    question: str = Field(min_length=2, max_length=500, pattern=r"(?s).*\S.*")


@router.post("/ask")
async def ask_question(body: Question, user: UserId, db: DB) -> dict[str, Any]:
    return await ask.answer(db, await money.build(db, user), body.question.strip())


@router.delete("/ask", status_code=204)
async def clear_history(user: UserId, db: DB) -> None:
    await db.execute(delete(ChatMessage).where(ChatMessage.user_id == user))
    await db.commit()


# --- investing -----------------------------------------------------------------
class Approval(BaseModel):
    #: The user read the order and pressed the button that names it.
    confirm: Literal[True]
    #: After a lost reply: they looked at their broker and it is not there.
    checked_broker: bool = False


@router.post("/orders/{order_id}/approve")
async def approve(order_id: uuid.UUID, body: Approval, user: UserId, db: DB) -> Any:
    return await investing.approve_order(db, user, order_id, body.checked_broker)


@router.api_route("/v1/{path:path}", methods=["GET", "POST", "PUT", "DELETE"])
async def invest(path: str, request: Request, user: UserId, db: DB) -> Any:
    path = "/" + path
    if investing.PLANS.match(path) and request.method != "GET":
        p = await profile_for(db, user)
        if not limits.plan_for(p.entitlement).investing_plans:
            raise LimitReached("Investing plans are not part of your plan.")
    raw = await request.body()
    if len(raw) > 100_000:
        raise Invalid("That request is too large.")
    try:
        body = await request.json() if raw else None
    except ValueError as exc:
        raise Invalid("That request could not be read.") from exc
    params = list(request.query_params.multi_items()) or None
    return await investing.gateway(db, user, request.method, path, body, params)


# --- daily job -------------------------------------------------------------------
@router.get("/jobs/daily", include_in_schema=False)
async def daily(db: DB, authorization: str = Header(default="")) -> dict[str, Any]:
    """Sync everyone once a day. Safe to call again: finished users are skipped."""
    expected = f"Bearer {settings.cron_secret}"
    if not settings.cron_secret or not secrets.compare_digest(authorization, expected):
        raise Unauthorized("Not allowed.")
    started, day = time.monotonic(), today()
    done = failed = left = 0
    for user_id in list(await db.scalars(select(Profile.user_id).order_by(Profile.user_id))):
        if time.monotonic() - started > settings.job_time_budget_seconds:
            left += 1
            continue
        claimed = await db.scalar(
            insert(Job)
            .values(id=uuid.uuid4(), user_id=user_id, day=day, status="running")
            .on_conflict_do_update(
                index_elements=[Job.user_id, Job.day],
                set_={"status": "running", "updated_at": now()},
                # Retry failures, and runs whose server went away.
                where=(Job.status == "failed")
                | ((Job.status == "running") & (Job.updated_at < now() - timedelta(minutes=10))),
            )
            .returning(Job.id)
        )
        await db.commit()
        if claimed is None:
            continue
        try:
            result = await banks.sync_all(db, user_id)
            ok, detail = (
                result["ok"],
                "; ".join(r.get("error", "") for r in result["results"] if not r["ok"]),
            )
        except AppError as exc:
            await db.rollback()
            ok, detail = False, str(exc)
        except Exception as exc:  # noqa: BLE001 - one user must not stop the rest
            await db.rollback()
            ok, detail = False, type(exc).__name__
        job = await db.get(Job, claimed)
        if job:
            job.status, job.detail = ("done" if ok else "failed"), detail or None
        await db.commit()
        done, failed = done + ok, failed + (not ok)
    old = now() - timedelta(days=2)
    await db.execute(delete(RateLimit).where(RateLimit.window_start < old))
    await db.execute(delete(LinkAttempt).where(LinkAttempt.created_at < old))
    await db.commit()
    return {"done": done, "failed": failed, "left": left}
