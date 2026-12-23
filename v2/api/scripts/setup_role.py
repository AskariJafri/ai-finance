"""Create or refresh the restricted ``v2_app`` role. Safe to run repeatedly.

ADMIN_DATABASE_URL=... V2_APP_PASSWORD=... python scripts/setup_role.py
"""

import asyncio
import os
import re
import sys
from pathlib import Path

import asyncpg

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from headroom.v1_tables import grants_sql  # noqa: E402


async def main() -> None:
    password = os.environ["V2_APP_PASSWORD"]
    # CREATE ROLE takes no bind parameters, so allow only inert characters.
    if not re.fullmatch(r"[A-Za-z0-9_-]{6,128}", password):
        raise SystemExit("V2_APP_PASSWORD must be 6-128 letters, digits, _ or -")
    url = re.sub(r"^postgresql\+asyncpg", "postgresql", os.environ["ADMIN_DATABASE_URL"])
    conn = await asyncpg.connect(url)
    try:
        async with conn.transaction():
            exists = await conn.fetchval("select 1 from pg_roles where rolname = 'v2_app'")
            verb = "ALTER" if exists else "CREATE"
            await conn.execute(f"{verb} ROLE v2_app LOGIN PASSWORD '{password}'")
            for statement in grants_sql():
                await conn.execute(statement)
    finally:
        await conn.close()
    print("v2_app is ready")


asyncio.run(main())
