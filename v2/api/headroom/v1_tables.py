"""Read-only view of V1's tables: exactly the columns V2 may see.

Two things are generated from this file, so they cannot drift from the code:
the column-level grants for the ``v2_app`` role (``grants_sql``) and the
startup check that V1 still has these columns (``missing_columns``).

Never declare credentials here (``users.password_hash``,
``plaid_items.access_token_encrypted``): the database role could not read them
anyway, which is the point.

V1 stores enum *names* (``EXPENSE``, ``USER``), so compare against uppercase.
"""

from __future__ import annotations

from sqlalchemy import (
    BigInteger,
    Boolean,
    Column,
    Date,
    DateTime,
    Float,
    Integer,
    MetaData,
    String,
    Table,
    Uuid,
    text,
)
from sqlalchemy.ext.asyncio import AsyncConnection

v1 = MetaData(schema="public")

users = Table(
    "users",
    v1,
    Column("id", Uuid),
    Column("email", String),
    Column("full_name", String),
    Column("is_active", Boolean),
)
categories = Table(
    "categories",
    v1,
    Column("id", Uuid),
    Column("user_id", Uuid),
    Column("name", String),
    Column("slug", String),
    Column("group", String),
    Column("color", String),
    Column("budget_bucket", String),
)
category_rules = Table(
    "category_rules",
    v1,
    Column("user_id", Uuid),
    Column("match_type", String),
    Column("pattern", String),
    Column("category_id", Uuid),
    Column("priority", Integer),
)
plaid_items = Table(
    "plaid_items",
    v1,
    Column("id", Uuid),
    Column("user_id", Uuid),
    Column("institution_id", String),
    Column("institution_name", String),
    Column("status", String),
)
accounts = Table(
    "accounts",
    v1,
    Column("id", Uuid),
    Column("user_id", Uuid),
    Column("plaid_item_id", Uuid),
    Column("name", String),
    Column("mask", String),
    Column("type", String),
    Column("subtype", String),
    Column("currency", String),
    Column("current_balance_cents", BigInteger),
    Column("available_balance_cents", BigInteger),
    Column("updated_at", DateTime(timezone=True)),
)
transactions = Table(
    "transactions",
    v1,
    Column("id", Uuid),
    Column("user_id", Uuid),
    Column("account_id", Uuid),
    Column("plaid_transaction_id", String),
    Column("category_id", Uuid),
    Column("name", String),
    Column("merchant_name", String),
    Column("amount_cents", BigInteger),
    Column("currency", String),
    Column("date", Date),
    Column("pending", Boolean),
    Column("category_source", String),
    Column("is_transfer", Boolean),
    Column("transfer_group_id", Uuid),
    Column("created_at", DateTime(timezone=True)),
)
price_bars = Table(
    "price_bars", v1, Column("symbol", String), Column("date", Date), Column("close", Float)
)
user_settings = Table(
    "user_settings",
    v1,
    Column("user_id", Uuid),
    Column("monthly_income_override_cents", BigInteger),
)


def grants_sql(role: str = "v2_app") -> list[str]:
    out = [f'GRANT USAGE ON SCHEMA public TO "{role}"']
    for table in v1.sorted_tables:
        cols = ", ".join(f'"{c.name}"' for c in table.columns)
        out.append(f'GRANT SELECT ({cols}) ON public."{table.name}" TO "{role}"')
    out += [
        f'GRANT USAGE ON SCHEMA v2 TO "{role}"',
        f'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA v2 TO "{role}"',
        f'REVOKE INSERT, UPDATE, DELETE ON v2.alembic_version FROM "{role}"',
        "ALTER DEFAULT PRIVILEGES IN SCHEMA v2 "
        f'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO "{role}"',
    ]
    return out


async def missing_columns(conn: AsyncConnection) -> list[str]:
    """V1 columns V2 needs that are absent or unreadable by this role."""
    rows = await conn.execute(
        text(
            "select table_name || '.' || column_name from information_schema.columns "
            "where table_schema = 'public'"
        )
    )
    present = set(rows.scalars())
    wanted = {f"{t.name}.{c.name}" for t in v1.sorted_tables for c in t.columns}
    return sorted(wanted - present)
