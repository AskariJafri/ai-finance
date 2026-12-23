"""Tables V2 owns, all in schema ``v2``.

``user_id`` is V1's user id but carries **no foreign key** into ``public``. A
constraint there would let V2 block or slow V1's own deletes and migrations.
"""

from __future__ import annotations

import uuid
from datetime import date as Date
from datetime import datetime

from sqlalchemy import (
    JSON,
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from headroom.db import Base, Row


def _fk(target: str) -> ForeignKey:
    return ForeignKey(f"v2.{target}.id", ondelete="CASCADE")


class Profile(Row, Base):
    __tablename__ = "profiles"
    user_id: Mapped[uuid.UUID] = mapped_column(unique=True)
    email: Mapped[str] = mapped_column(String(320))
    full_name: Mapped[str | None] = mapped_column(String(200))
    buffer_cents: Mapped[int] = mapped_column(BigInteger, default=20_000)
    # Set by the user when no payday can be detected.
    next_payday: Mapped[Date | None]
    pay_every_days: Mapped[int | None] = mapped_column(Integer)
    # Treat card balances as owed from today's cash.
    count_card_debt: Mapped[bool] = mapped_column(default=True)
    onboarded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    entitlement: Mapped[str] = mapped_column(String(12), default="full")


class AuthSession(Row, Base):
    __tablename__ = "sessions"
    user_id: Mapped[uuid.UUID] = mapped_column(index=True)
    # Refresh tokens are numbered. An older number means a copy is in use.
    generation: Mapped[int] = mapped_column(Integer, default=0)
    rotated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    device: Mapped[str] = mapped_column(String(120), default="Unknown device")


class V1Credential(Row, Base):
    """V1's own tokens for this user, encrypted. Never sent to the client."""

    __tablename__ = "v1_credentials"
    user_id: Mapped[uuid.UUID] = mapped_column(unique=True)
    access_encrypted: Mapped[str] = mapped_column(Text)
    refresh_encrypted: Mapped[str] = mapped_column(Text)
    broken_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_sync_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    sync_failed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class RateLimit(Base):
    __tablename__ = "rate_limits"
    key: Mapped[str] = mapped_column(String(80), primary_key=True)
    window_start: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    count: Mapped[int] = mapped_column(Integer, default=0)


class Connection(Row, Base):
    """A bank linked in V2 (Plaid), or a container for imported files."""

    __tablename__ = "connections"
    user_id: Mapped[uuid.UUID] = mapped_column(index=True)
    kind: Mapped[str] = mapped_column(String(10))  # plaid | manual
    institution_id: Mapped[str | None] = mapped_column(String(120))
    name: Mapped[str] = mapped_column(String(200))
    item_id: Mapped[str | None] = mapped_column(String(120), unique=True)
    token_encrypted: Mapped[str | None] = mapped_column(Text)
    cursor: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(20), default="active")
    last_sync_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class PlaidKeys(Row, Base):
    """The user's own Plaid keys, as in V1. The secret never leaves the server."""

    __tablename__ = "plaid_keys"
    user_id: Mapped[uuid.UUID] = mapped_column(unique=True)
    client_id: Mapped[str] = mapped_column(String(120))
    secret_encrypted: Mapped[str] = mapped_column(Text)
    env: Mapped[str] = mapped_column(String(12))  # sandbox | production


class LinkAttempt(Row, Base):
    __tablename__ = "link_attempts"
    user_id: Mapped[uuid.UUID] = mapped_column(index=True)
    link_token_encrypted: Mapped[str] = mapped_column(Text)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Account(Row, Base):
    __tablename__ = "accounts"
    user_id: Mapped[uuid.UUID] = mapped_column(index=True)
    connection_id: Mapped[uuid.UUID] = mapped_column(_fk("connections"), index=True)
    external_id: Mapped[str | None] = mapped_column(String(120), unique=True)
    name: Mapped[str] = mapped_column(String(200))
    mask: Mapped[str | None] = mapped_column(String(20))
    type: Mapped[str] = mapped_column(String(40), default="depository")
    subtype: Mapped[str | None] = mapped_column(String(40))
    currency: Mapped[str] = mapped_column(String(3), default="CAD")
    balance_cents: Mapped[int] = mapped_column(BigInteger, default=0)
    available_cents: Mapped[int | None] = mapped_column(BigInteger)


class Category(Row, Base):
    __tablename__ = "categories"
    __table_args__ = (UniqueConstraint("user_id", "slug"),)
    user_id: Mapped[uuid.UUID]
    name: Mapped[str] = mapped_column(String(80))
    slug: Mapped[str] = mapped_column(String(80))
    group: Mapped[str] = mapped_column(String(10), default="EXPENSE")
    color: Mapped[str | None] = mapped_column(String(9))
    budget_bucket: Mapped[str | None] = mapped_column(String(10))


class Transaction(Row, Base):
    """Rows from V2's own connections and imports. V1's rows stay in V1."""

    __tablename__ = "transactions"
    __table_args__ = (Index(None, "user_id", "date"),)
    user_id: Mapped[uuid.UUID]
    account_id: Mapped[uuid.UUID] = mapped_column(_fk("accounts"), index=True)
    external_id: Mapped[str] = mapped_column(String(160), unique=True)
    name: Mapped[str] = mapped_column(String(400))
    merchant_name: Mapped[str | None] = mapped_column(String(200))
    amount_cents: Mapped[int] = mapped_column(BigInteger)  # + out, - in (as V1)
    currency: Mapped[str] = mapped_column(String(3))
    date: Mapped[Date]
    pending: Mapped[bool] = mapped_column(default=False)
    category_id: Mapped[uuid.UUID | None]
    is_transfer: Mapped[bool] = mapped_column(default=False)


class Overlay(Row, Base):
    """The user's V2 edits to one transaction, from either source."""

    __tablename__ = "transaction_overlays"
    __table_args__ = (
        UniqueConstraint("user_id", "txn_key"),
        Index(None, "user_id", "fingerprint"),
    )
    user_id: Mapped[uuid.UUID]
    txn_key: Mapped[str] = mapped_column(String(180))
    fingerprint: Mapped[str] = mapped_column(String(64))
    category_id: Mapped[uuid.UUID | None]
    note: Mapped[str | None] = mapped_column(String(500))
    excluded: Mapped[bool] = mapped_column(default=False)
    # [{"category_id": "...", "amount_cents": 123}], summing to the row.
    splits: Mapped[list | None] = mapped_column(JSON)


class Rule(Row, Base):
    __tablename__ = "rules"
    __table_args__ = (UniqueConstraint("user_id", "pattern"),)
    user_id: Mapped[uuid.UUID]
    pattern: Mapped[str] = mapped_column(String(200))
    category_id: Mapped[uuid.UUID]


class RecurringSeries(Row, Base):
    """A decision about a detected series, or a bill typed in by hand."""

    __tablename__ = "recurring_series"
    __table_args__ = (UniqueConstraint("user_id", "key"),)
    user_id: Mapped[uuid.UUID]
    key: Mapped[str] = mapped_column(String(220))
    status: Mapped[str] = mapped_column(String(12))  # confirmed | dismissed | manual
    name: Mapped[str | None] = mapped_column(String(200))
    amount_cents: Mapped[int | None] = mapped_column(BigInteger)
    every: Mapped[str | None] = mapped_column(String(12))
    next_date: Mapped[Date | None]


class Budget(Row, Base):
    __tablename__ = "budgets"
    __table_args__ = (
        UniqueConstraint("user_id", "category_id"),
        CheckConstraint("amount_cents >= 0", name="amount_not_negative"),
    )
    user_id: Mapped[uuid.UUID]
    category_id: Mapped[uuid.UUID]
    amount_cents: Mapped[int] = mapped_column(BigInteger)
    rollover: Mapped[bool] = mapped_column(default=False)
    # Rollover counts from here, starting with what had built up by then.
    start_month: Mapped[Date]
    carry_cents: Mapped[int] = mapped_column(BigInteger, default=0)


class Goal(Row, Base):
    __tablename__ = "goals"
    __table_args__ = (
        CheckConstraint("target_cents > 0", name="target_positive"),
        CheckConstraint("saved_cents >= 0", name="saved_not_negative"),
        CheckConstraint("monthly_cents >= 0", name="monthly_not_negative"),
    )
    user_id: Mapped[uuid.UUID] = mapped_column(index=True)
    name: Mapped[str] = mapped_column(String(80))
    target_cents: Mapped[int] = mapped_column(BigInteger)
    saved_cents: Mapped[int] = mapped_column(BigInteger, default=0)
    monthly_cents: Mapped[int] = mapped_column(BigInteger, default=0)
    target_date: Mapped[Date | None]


class RegisteredRoom(Row, Base):
    """Contribution room as the user read it from CRA My Account."""

    __tablename__ = "registered_room"
    __table_args__ = (UniqueConstraint("user_id", "plan"),)
    user_id: Mapped[uuid.UUID]
    plan: Mapped[str] = mapped_column(String(4))  # TFSA | RRSP | FHSA
    room_cents: Mapped[int] = mapped_column(BigInteger)
    as_of: Mapped[Date]
    contributed_cents: Mapped[int] = mapped_column(BigInteger, default=0)


class BalanceSnapshot(Row, Base):
    __tablename__ = "balance_snapshots"
    __table_args__ = (UniqueConstraint("user_id", "date"),)
    user_id: Mapped[uuid.UUID]
    date: Mapped[Date]
    cash_cents: Mapped[int] = mapped_column(BigInteger)
    debt_cents: Mapped[int] = mapped_column(BigInteger)
    # NULL means investments could not be read that day, which is not zero.
    invested_cents: Mapped[int | None] = mapped_column(BigInteger)


class ReviewDecision(Row, Base):
    __tablename__ = "review_items"
    __table_args__ = (UniqueConstraint("user_id", "key"),)
    user_id: Mapped[uuid.UUID]
    key: Mapped[str] = mapped_column(String(260))


class Job(Row, Base):
    __tablename__ = "jobs"
    __table_args__ = (UniqueConstraint("user_id", "day"),)
    user_id: Mapped[uuid.UUID]
    day: Mapped[Date]
    status: Mapped[str] = mapped_column(String(10), default="running")
    detail: Mapped[str | None] = mapped_column(Text)


class AIUsage(Row, Base):
    __tablename__ = "ai_usage"
    user_id: Mapped[uuid.UUID] = mapped_column(index=True)
    day: Mapped[Date] = mapped_column(index=True)
    feature: Mapped[str] = mapped_column(String(20))
    model: Mapped[str] = mapped_column(String(120))
    ok: Mapped[bool]
    tokens_in: Mapped[int] = mapped_column(Integer, default=0)
    tokens_out: Mapped[int] = mapped_column(Integer, default=0)


class ChatMessage(Row, Base):
    __tablename__ = "chat"
    __table_args__ = (Index(None, "user_id", "created_at"),)
    user_id: Mapped[uuid.UUID]
    role: Mapped[str] = mapped_column(String(10))
    content: Mapped[str] = mapped_column(Text)
    source: Mapped[str | None] = mapped_column(String(10))  # ai | computed
    facts: Mapped[list | None] = mapped_column(JSON)


class OrderApproval(Row, Base):
    """What is known about sending one order. Unknown is a state of its own."""

    __tablename__ = "order_approvals"
    __table_args__ = (UniqueConstraint("user_id", "order_id"),)
    user_id: Mapped[uuid.UUID]
    order_id: Mapped[uuid.UUID]
    status: Mapped[str] = mapped_column(String(10))  # sending | sent | refused | unknown


class AuditLog(Row, Base):
    __tablename__ = "audit_log"
    user_id: Mapped[uuid.UUID] = mapped_column(index=True)
    action: Mapped[str] = mapped_column(String(60))
    detail: Mapped[dict | None] = mapped_column(JSON)
