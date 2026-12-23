"""Migrations for schema ``v2`` only, with their own version table.

Run with an *admin* connection in ``ADMIN_DATABASE_URL``. The application role
cannot run DDL. ``include_name`` keeps autogenerate from ever looking at V1.
"""

import asyncio
import os

from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from alembic import context
from headroom import models  # noqa: F401
from headroom.config import Settings
from headroom.db import Base


def run(connection):
    context.configure(
        connection=connection,
        target_metadata=Base.metadata,
        version_table_schema="v2",
        include_schemas=True,
        include_name=lambda name, kind, _: kind != "schema" or name == "v2",
    )
    with context.begin_transaction():
        context.run_migrations()


async def main():
    url = os.environ["ADMIN_DATABASE_URL"]
    ssl = {"ssl": "require"} if "sslmode=require" in url else {}
    engine = create_async_engine(Settings(database_url=url).database_url, connect_args=ssl)
    async with engine.connect() as conn:
        await conn.execute(text("CREATE SCHEMA IF NOT EXISTS v2"))
        await conn.commit()
        await conn.run_sync(run)
        await conn.commit()
    await engine.dispose()


asyncio.run(main())
