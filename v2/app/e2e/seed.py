"""Give a signed-up test user four months of ordinary, invented transactions.
Usage: seed.py EMAIL. Only ever run against a throwaway database."""

import asyncio
import os
import sys
from datetime import timedelta
from pathlib import Path

import asyncpg
from cryptography.fernet import Fernet

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "api"))
from headroom.domain.calendar import add_months, today  # noqa: E402
from tests.conftest import Bank  # noqa: E402

# V1's published development key, so its mock bank can read the seeded link.
V1_DEV_KEY = "u3nQ2wZ9r5t7y1o0p4a6s8d2f4g6h8j0k2l4z6x8c0v="
URL = os.environ.get("E2E_ADMIN_URL", "postgresql://postgres:postgres@127.0.0.1:5440/v2e2e")
if "127.0.0.1" not in URL and "localhost" not in URL:
    sys.exit("Refusing to seed anything but a local database.")


async def main() -> None:
    conn = await asyncpg.connect(URL)
    await conn.execute("delete from v2.rate_limits")
    if sys.argv[1] == "--reset-limits":
        return await conn.close()
    row = await conn.fetchrow("select id, email from users where email=$1", sys.argv[1])
    me, b, t = type("P", (), {"id": row["id"], "email": row["email"]}), Bank(conn), today()
    chq = await b.open(me, cents=618240)
    card = await b.open(me, type="credit", cents=84210, mask="2222")

    async def add(acc, days, cents, name, slug=None, group="EXPENSE"):
        await b.txn(me, acc, t - timedelta(days=days), cents, name, slug, group=group)

    for i in range(9):
        await add(chq, 4 + 14 * i, -231450, "NORTHWIND PAYROLL", "salary", "INCOME")
    for i in range(1, 5):
        await b.txn(me, chq, add_months(t + timedelta(days=5), -i), 165000, "MAPLE PROPERTIES", "rent")
        await b.txn(me, card, add_months(t + timedelta(days=3), -i), 7345, "ROGERS WIRELESS", "utilities")
        await b.txn(me, card, add_months(t + timedelta(days=8), -i), 2099 if i > 1 else 2299, "NETFLIX.COM", "entertainment")
    for i in range(1, 110, 3):
        await add(card, i, 5200 + (i * 37) % 4800, "LOBLAWS 1024", "groceries")
        await add(card, i + 1, 475 + (i * 13) % 300, "TIM HORTONS #221", "coffee")
    for i in range(6, 100, 9):
        await add(card, i, 3100 + (i * 71) % 5200, "PAI NORTHERN THAI", "restaurants")
    await add(card, 6, 12999, "CANADIAN TIRE 88", "shopping")
    await add(card, 6, 12999, "CANADIAN TIRE 88", "shopping")
    await add(card, 2, 4300, "SQ *KENSINGTON GOODS")
    await add(card, 5, 1850, "SQ *KENSINGTON GOODS")
    await add(card, 7, 6100, "YYZ PARKING 0021")
    await add(card, 3, -4000, "CANADIAN TIRE 88")
    token = Fernet(V1_DEV_KEY).encrypt(b"access-mock-seed").decode()
    await conn.execute(
        "update plaid_items set access_token_encrypted=$1 where access_token_encrypted='secret'",
        token,
    )
    await conn.close()


asyncio.run(main())
