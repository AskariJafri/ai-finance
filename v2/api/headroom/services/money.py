"""Everything Today, Plan, Review and Ask need, computed once per request."""

from __future__ import annotations

import uuid
from collections import defaultdict
from dataclasses import dataclass, replace
from datetime import date, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from headroom.domain import forecast as fc
from headroom.domain.calendar import month_end, month_start, today
from headroom.domain.entries import SALARY, UNCATEGORIZED, Entry, Flow
from headroom.domain.pay import PayPlan, manual_plan, plan_pay
from headroom.domain.recurring import Series, apply_decisions, covers, detect, settle, upcoming
from headroom.limits import plan_for
from headroom.models import Goal, Profile, RecurringSeries
from headroom.services.ledger import Ledger, load

# Two charges of a yearly bill, with room to spare.
HISTORY_DAYS = 800


@dataclass
class Money:
    today: date
    profile: Profile
    ledger: Ledger
    series: list[Series]
    pay: PayPlan | None
    everyday: fc.Everyday
    events: list[fc.Event]
    points: list[fc.Point]
    headroom: fc.Headroom
    safe_to_invest: int

    @property
    def bills(self) -> list[fc.Event]:
        return [e for e in self.events if e.kind == "bill"]

    @property
    def month(self) -> list[Entry]:
        start = month_start(self.today)
        return [e for e in self.ledger.entries if e.date >= start]


async def profile_for(session: AsyncSession, user_id: uuid.UUID) -> Profile:
    return (await session.execute(select(Profile).where(Profile.user_id == user_id))).scalar_one()


async def load_series(
    session: AsyncSession, user_id: uuid.UUID, entries: list[Entry], on: date
) -> list[Series]:
    decisions = list(
        await session.scalars(select(RecurringSeries).where(RecurringSeries.user_id == user_id))
    )
    manual = [
        Series(d.key, d.name or "Bill", d.every or "monthly", d.amount_cents or 0,
               d.next_date or on, None, "uncategorized", 0, status="manual")
        for d in decisions
        if d.status == "manual"
    ]  # fmt: skip
    return apply_decisions(
        detect(entries, on),
        {d.key for d in decisions if d.status == "dismissed"},
        {d.key for d in decisions if d.status == "confirmed"},
        [settle(s, entries, on) for s in manual],
    )


async def build(session: AsyncSession, user_id: uuid.UUID, on: date | None = None) -> Money:
    on = on or today()
    profile = await profile_for(session, user_id)
    horizon = plan_for(profile.entitlement).forecast_days
    ledger = await load(session, user_id, on - timedelta(days=HISTORY_DAYS), on)
    entries = ledger.entries
    series = await load_series(session, user_id, entries, on)

    pay = plan_pay(entries, on, horizon)
    if profile.next_payday:
        amount = pay.amount_cents if pay else 0
        came_in = [e.date for e in entries if e.income_cents > 0 and e.income_cents >= amount / 2]
        pay = (
            manual_plan(profile.next_payday, profile.pay_every_days, amount, on, horizon, came_in)
            or pay
        )

    end = on + timedelta(days=horizon)
    events = [
        fc.Event(d, -s.amount_cents, s.name, "bill") for s in series for d in upcoming(s, on, end)
    ]
    if pay and pay.amount_cents:
        events += [fc.Event(d, pay.amount_cents, "Payday", "pay") for d in pay.dates]
    goals = list(await session.scalars(select(Goal).where(Goal.user_id == user_id)))
    # Goals accrue daily, so Headroom sets aside a fair share before payday.
    for g in goals:
        if g.monthly_cents and g.saved_cents < g.target_cents:
            events += fc.set_aside(g.monthly_cents, g.target_cents - g.saved_cents, on, horizon)
    events.sort(key=lambda e: (e.date, e.kind, e.label))

    everyday = fc.everyday(entries, covers(series), on)
    card = max(0, ledger.card_debt) if profile.count_card_debt else 0
    points = fc.project(ledger.cash - card, events, everyday, on, horizon)
    result = fc.headroom(
        cash=ledger.cash,
        card_debt=card,
        events=events,
        buffer=profile.buffer_cents,
        payday=pay.dates[0] if pay else None,
        today=on,
        history_days=everyday.history_days,
        data_age_days=ledger.data_age(on),
    )
    safe = fc.safe_to_invest(points, profile.buffer_cents) if result.status == "ok" else 0
    # Pay that is due but has not landed cannot be invested yet.
    # And it is a share of Headroom, never more than it.
    safe = min(safe, max(0, ledger.cash - card - profile.buffer_cents), max(0, result.cents))
    return Money(on, profile, ledger, series, pay, everyday, events, points, result, safe)


def likely_pay(m: Money) -> dict[str, Any] | None:
    """A steady deposit nobody has named yet, when no payday is known.

    Only asked, never assumed: calling a transfer "pay" would raise Headroom.
    """
    salary = next((c for c in m.ledger.categories.values() if c.slug == SALARY), None)
    if m.pay or salary is None:
        return None
    groups: dict[str, list[Entry]] = defaultdict(list)
    for e in m.ledger.entries:
        if e.flow is Flow.OTHER_INCOME and e.slug == UNCATEGORIZED and e.merchant:
            groups[e.merchant].append(replace(e, category=salary))
    found = [
        (p.amount_cents, rows) for rows in groups.values() if (p := plan_pay(rows, m.today, 45))
    ]
    if not found:
        return None
    cents, rows = max(found, key=lambda f: f[0])
    return {"id": rows[-1].key, "name": rows[-1].display, "cents": cents, "category_id": salary.id}


def month_totals(entries: list[Entry], month: date) -> dict[str, int]:
    rows = [e for e in entries if month <= e.date <= month_end(month)]
    income, spend = sum(e.income_cents for e in rows), sum(e.spend_cents for e in rows)
    return {"income_cents": income, "spend_cents": spend, "net_cents": income - spend}
