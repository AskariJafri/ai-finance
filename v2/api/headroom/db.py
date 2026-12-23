from __future__ import annotations

import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import DateTime, MetaData, func
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column
from sqlalchemy.pool import NullPool

from headroom.config import settings

NAMING = {
    "ix": "ix_%(table_name)s_%(column_0_N_name)s",
    "uq": "uq_%(table_name)s_%(column_0_N_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s",
    "pk": "pk_%(table_name)s",
}


class Base(DeclarativeBase):
    metadata = MetaData(schema="v2", naming_convention=NAMING)


def now() -> datetime:
    return datetime.now(UTC)


class Row:
    """Primary key and timestamps shared by every V2 table."""

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now, onupdate=now, server_default=func.now()
    )


def _engine() -> Any:
    args: dict[str, Any] = {"ssl": "require"} if settings.database_ssl else {}
    if settings.database_pgbouncer:
        args |= {"statement_cache_size": 0, "prepared_statement_cache_size": 0}
    pool: dict[str, Any] = (
        {"poolclass": NullPool}
        if settings.database_null_pool
        else {"pool_pre_ping": True, "pool_recycle": 300}
    )
    return create_async_engine(
        settings.database_url, connect_args=args, hide_parameters=True, **pool
    )


engine = _engine()
SessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


async def get_session() -> AsyncIterator[AsyncSession]:
    async with SessionLocal() as session:
        yield session
