"""Investing, through V1's engine.

An allowlist, not an open proxy: V2 reaches only the routes below. Left out on
purpose are V1's bank link-exchange (it deletes the existing bank's history)
and the auto-trader. Orders are approved one at a time by a named route, never
through the generic gateway.
"""

from __future__ import annotations

import re
import uuid
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from headroom.errors import NotFound
from headroom.models import AuditLog
from headroom.v1_client import V1Client

UUID = r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}"
READ = [
    r"/invest/(portfolio|holdings|watchlist|targets|risk|scenarios|insight|explainers)",
    r"/invest/(candles|lookup)",
    r"/invest/orders/proposed",
    rf"/invest/actions/runs/(latest|{UUID})",
    rf"/invest/committee/sessions(/{UUID})?",
    r"/invest/paper/(portfolio|trades)",
    r"/brokerage/connections",
]
WRITE = {
    "POST": [
        r"/invest/(watchlist|sync|backtest|projection)",
        r"/invest/(dca/plan|insight/generate|rebalance/propose)",
        rf"/invest/orders/proposed/{UUID}/(executed|reject)",
        r"/invest/actions/(runs|accept)",
        r"/invest/deploy/(propose|accept)",
        r"/invest/committee/analyze",
        r"/invest/paper/(buy|sell)",
        r"/brokerage/(link|link/complete|sync)",
        rf"/brokerage/orders/{UUID}/refresh",
    ],
    "PUT": [r"/invest/(holdings|cash|targets)"],
    "DELETE": [rf"/invest/(holdings|watchlist)/{UUID}"],
}
SLOW = re.compile(r"/(runs|propose|analyze|sync|generate|backtest)$")
PLANS = re.compile(r"/invest/(actions|deploy|committee)/")


def allowed(method: str, path: str) -> bool:
    patterns = READ if method == "GET" else WRITE.get(method, [])
    return any(re.fullmatch(p, path) for p in patterns)


async def gateway(
    session: AsyncSession, user_id: uuid.UUID, method: str, path: str, body: Any, params: Any
) -> Any:
    if not allowed(method, path):
        raise NotFound("That investing action is not available here.")
    result = await V1Client(session, user_id).call(
        method, path, json=body, params=params, slow=bool(SLOW.search(path))
    )
    if method != "GET":
        session.add(AuditLog(user_id=user_id, action=f"{method} {path}"))
        await session.commit()
    return result


async def approve_order(session: AsyncSession, user_id: uuid.UUID, order_id: uuid.UUID) -> Any:
    """May place a real trade. V1 applies its own three checks on top."""
    # Recorded before the call, so even a lost reply leaves a trace.
    session.add(AuditLog(user_id=user_id, action="order.approve", detail={"order": str(order_id)}))
    await session.commit()
    return await V1Client(session, user_id).call(
        "POST", f"/brokerage/orders/{order_id}/approve", slow=True
    )
