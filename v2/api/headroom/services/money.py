"""Everything Today, Plan, Review and Ask need, computed once per request."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from headroom.domain import forecast as fc
from headroom.domain.calendar import month_end, month_start, today
from headroom.domain.entries import Entry
from headroom.domain.pay import PayPlan, manual_plan, plan_pay
from headroom.domain.recurring import Series, apply_decisions, detect, upcoming
from headroom.limits import plan_for
from headroom.models import Goal, Profile, RecurringSeries
from headroom.services.ledger import Ledger, load

HISTORY_DAYS = 400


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
        manual,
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
        pay = manual_plan(profile.next_payday, profile.pay_every_days, amount, on, horizon) or pay

    end = on + timedelta(days=horizon)
    events = [
        fc.Event(d, -s.amount_cents, s.name, "bill") for s in series for d in upcoming(s, on, end)
    ]
    if pay and pay.amount_cents:
        events += [fc.Event(d, pay.amount_cents, "Payday", "pay") for d in pay.dates]
    goals = list(await session.scalars(select(Goal).where(Goal.user_id == user_id)))
    # Goals accrue daily, so Headroom sets aside a fair share before payday.
    accrual = sum(round(g.monthly_cents / 30.4375) for g in goals if g.saved_cents < g.target_cents)
    if accrual:
        events += [
            fc.Event(on + timedelta(days=i), -accrual, "Goals", "goal") for i in range(1, horizon)
        ]
    events.sort(key=lambda e: (e.date, e.kind, e.label))

    merchants = {s.key.partition("#")[0] for s in series}
    everyday = fc.everyday(entries, merchants, on)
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
    return Money(on, profile, ledger, series, pay, everyday, events, points, result, safe)


def month_totals(entries: list[Entry], month: date) -> dict[str, int]:
    rows = [e for e in entries if month <= e.date <= month_end(month)]
    income, spend = sum(e.income_cents for e in rows), sum(e.spend_cents for e in rows)
    return {"income_cents": income, "spend_cents": spend, "net_cents": income - spend}
