"""One queue of things worth a decision. Computed fresh; only dismissals are stored."""

from __future__ import annotations

import uuid
from collections import defaultdict
from datetime import timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from headroom.domain.entries import UNCATEGORIZED, Flow
from headroom.domain.recurring import covers
from headroom.models import ReviewDecision
from headroom.services.money import Money

LOOKBACK = timedelta(days=90)


async def queue(
    session: AsyncSession, user_id: uuid.UUID, m: Money, connections: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    since = m.today - LOOKBACK
    items: list[dict[str, Any]] = []

    for c in connections:
        if c["health"] != "ok":
            # The date is part of the key: a dismissed problem that is fixed
            # and later recurs should be raised again.
            stamp = c["updated_at"].date() if c["updated_at"] else "never"
            items.append(
                {
                    "key": f"connection:{c['id']}:{c['health']}:{stamp}",
                    "kind": "connection",
                    "connection_id": c["id"],
                    "title": c["name"],
                    "health": c["health"],
                    "origin": c["origin"],
                    "updated_at": c["updated_at"],
                }
            )

    if m.headroom.status == "ok":
        low = next((p for p in m.points[:31] if p.mid < 0), None)
        if low:
            items.append(
                {
                    "key": f"low:{low.date.isoformat()[:7]}",
                    "kind": "low_balance",
                    "title": "Cash may run out",
                    "date": low.date,
                    "cents": low.mid,
                }
            )

    for s in m.series:
        if s.previous_cents:
            items.append(
                {
                    "key": f"price:{s.key}:{s.amount_cents}",
                    "kind": "price_change",
                    "title": s.name,
                    "cents": s.amount_cents,
                    "previous_cents": s.previous_cents,
                    "every": s.every,
                }
            )
        elif s.status == "detected":
            items.append(
                {
                    "key": f"series:{s.key}",
                    "kind": "new_bill",
                    "series_key": s.key,
                    "title": s.name,
                    "cents": s.amount_cents,
                    "every": s.every,
                    "date": s.next_date,
                }
            )

    entries = [e for e in m.ledger.entries if e.date >= since and not e.excluded]
    is_bill = covers(m.series)
    last: dict[tuple, Any] = {}
    for e in entries:
        if e.flow is not Flow.SPEND or e.cents < 500 or is_bill(e) or e.pending:
            continue
        k = (e.account_id, e.merchant, e.cents)
        first = last.get(k)
        if first and first.key != e.key and (e.date - first.date).days <= 1:
            items.append(
                {
                    "key": f"dup:{first.fingerprint[:16]}:{e.fingerprint[:16]}",
                    "kind": "duplicate",
                    "title": e.display,
                    "cents": e.cents,
                    "date": e.date,
                    "txn_ids": [first.key, e.key],
                }
            )
        last[k] = e

    groups: dict[str, list] = defaultdict(list)
    for e in entries:
        if e.slug == UNCATEGORIZED and not e.is_transfer and e.cents:
            groups[e.merchant or e.key].append(e)
    for merchant, rows in sorted(groups.items(), key=lambda g: -sum(abs(e.cents) for e in g[1])):
        items.append(
            {
                "key": f"cat:{merchant}:{max(e.date for e in rows)}:{len(rows)}",
                "kind": "uncategorized",
                "merchant": rows[0].merchant,
                "title": rows[-1].display,
                "count": len(rows),
                "cents": sum(e.cents for e in rows),
                "date": rows[-1].date,
                "txn_ids": [e.key for e in rows],
            }
        )

    dismissed = set(
        await session.scalars(select(ReviewDecision.key).where(ReviewDecision.user_id == user_id))
    )
    return [i for i in items if i["key"][:260] not in dismissed]
