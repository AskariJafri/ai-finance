"""Investing, through V1's engine.

An allowlist, not an open proxy: V2 reaches only the routes below. Left out on
purpose are V1's bank link-exchange (it deletes the existing bank's history)
and the auto-trader. Orders are approved one at a time by a named route, never
through the generic gateway.
"""

from __future__ import annotations

import re
import uuid
from datetime import timedelta
from typing import Any

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from headroom.db import now
from headroom.errors import AppError, Conflict, NotFound, V1Unavailable
from headroom.models import AuditLog, OrderApproval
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
        action = f"{method} {re.sub(UUID, '{id}', path)}"
        session.add(AuditLog(user_id=user_id, action=action[:60], detail={"path": path}))
        await session.commit()
    return result


STUCK_AFTER = timedelta(minutes=6)  # longer than any request can run
UNSURE = (
    "We can\u2019t tell whether this order reached your broker. "
    "Check your broker account before trying again."
)


async def approve_order(
    session: AsyncSession, user_id: uuid.UUID, order_id: uuid.UUID, checked_broker: bool
) -> Any:
    """May place a real trade, so it is sent at most once.

    A lost reply leaves the order ``unknown``: only the person, having looked at
    their broker, can clear that. V1 applies its own three checks on top.
    """
    client = V1Client(session, user_id)
    await client.ready()  # fail here, before anything counts as an attempt
    t = now()
    retry = OrderApproval.status == "refused"
    if checked_broker:
        retry |= OrderApproval.status == "unknown"
        retry |= (OrderApproval.status == "sending") & (OrderApproval.updated_at < t - STUCK_AFTER)
    claimed = await session.scalar(
        insert(OrderApproval)
        .values(id=uuid.uuid4(), user_id=user_id, order_id=order_id, status="sending")
        .on_conflict_do_update(
            index_elements=[OrderApproval.user_id, OrderApproval.order_id],
            set_={"status": "sending", "updated_at": t},
            where=retry,
        )
        .returning(OrderApproval.id)
    )
    if claimed is None:
        row = await session.scalar(
            select(OrderApproval).where(
                OrderApproval.user_id == user_id, OrderApproval.order_id == order_id
            )
        )
        if row and row.status == "sent":
            raise Conflict("This order was already sent.", code="order_sent")
        if row and row.status == "sending" and row.updated_at >= t - STUCK_AFTER:
            raise Conflict("This order is being sent now.", code="order_sending")
        raise Conflict(UNSURE, code="order_unknown")
    session.add(AuditLog(user_id=user_id, action="order.approve", detail={"order": str(order_id)}))
    await session.commit()

    async def finish(status: str) -> None:
        await session.execute(
            update(OrderApproval)
            .where(OrderApproval.id == claimed)
            .values(status=status, updated_at=now())
        )
        await session.commit()

    try:
        result = await client.call("POST", f"/brokerage/orders/{order_id}/approve", slow=True)
    except V1Unavailable as exc:
        await finish("unknown")
        raise Conflict(UNSURE, code="order_unknown") from exc
    except AppError:
        await finish("refused")
        raise
    failed = isinstance(result, dict) and result.get("status") in ("failed", "rejected")
    await finish("refused" if failed else "sent")
    return result
