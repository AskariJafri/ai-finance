"""Cash forecast and Headroom. Arithmetic only, every step explainable.

* **Headroom**: cash that can be spent before the next payday with nothing
  known going unpaid. Everyday spending is *not* subtracted: that is what the
  number is for.
* **Safe to invest**: the lowest point of the cautious forecast over the next
  60 days, which *does* include everyday spending, less the buffer.
"""

from __future__ import annotations

import math
import statistics
from collections import defaultdict
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from datetime import date, timedelta

from headroom.domain.entries import Entry

MIN_HISTORY_DAYS = 45
STALE_DAYS = 14
INVEST_WINDOW = 60
# One-sided 90% band: a cautious month, not a catastrophe.
Z = 1.28


@dataclass(frozen=True)
class Event:
    date: date
    cents: int  # + in, - out
    label: str
    kind: str  # pay | bill | goal


@dataclass(frozen=True)
class Point:
    date: date
    mid: int
    low: int
    high: int


@dataclass(frozen=True)
class Everyday:
    mean_cents: float
    sd_cents: float
    history_days: int


@dataclass(frozen=True)
class Headroom:
    status: str  # ok | short_history | stale | no_accounts
    cents: int
    until: date
    until_is_payday: bool
    per_day_cents: int
    days: int
    parts: list[tuple[str, int]] = field(default_factory=list)


def everyday(entries: Iterable[Entry], is_bill: Callable[[Entry], bool], today: date) -> Everyday:
    """Typical daily spend outside of bills, over up to 90 complete days.

    Daily totals are capped at their 95th percentile so that one sofa does not
    become a daily habit.
    """
    rows = [e for e in entries if e.date < today]
    if not rows:
        return Everyday(0, 0, 0)
    start = max(min(e.date for e in rows), today - timedelta(days=90))
    history = (today - start).days
    totals: dict[date, int] = defaultdict(int)
    for e in rows:
        if e.date >= start and e.spend_cents and not is_bill(e):
            totals[e.date] += e.spend_cents
    daily = sorted(max(0, totals.get(start + timedelta(days=i), 0)) for i in range(history))
    cap = daily[max(0, math.ceil(0.95 * len(daily)) - 1)]
    capped = [min(v, cap) for v in daily]
    return Everyday(statistics.fmean(capped), statistics.pstdev(capped), history)


def set_aside(monthly: int, remaining: int, today: date, horizon: int) -> list[Event]:
    """A goal's contribution, accrued daily and never past what it still needs."""
    out, before = [], 0
    for i in range(1, horizon + 1):
        total = min(remaining, round(monthly * i / 30.4375))
        if total > before:
            out.append(Event(today + timedelta(days=i), before - total, "Goals", "goal"))
        before = total
    return out


def project(start_cents: int, events: list[Event], day: Everyday, today: date, horizon: int):
    by_day: dict[date, int] = defaultdict(int)
    for ev in events:
        by_day[max(ev.date, today)] += ev.cents
    points: list[Point] = []
    known = start_cents
    for i in range(horizon + 1):
        d = today + timedelta(days=i)
        known += by_day.get(d, 0)
        mid = known - day.mean_cents * i
        band = Z * day.sd_cents * math.sqrt(i)
        points.append(Point(d, round(mid), round(mid - band), round(mid + band)))
    return points


def headroom(
    *,
    cash: int,
    card_debt: int,
    events: list[Event],
    buffer: int,
    payday: date | None,
    today: date,
    history_days: int,
    data_age_days: int | None,
) -> Headroom:
    # With no known payday, look a full month out so rent is always inside.
    until = payday or today + timedelta(days=30)
    n = max(1, (until - today).days)
    # Bills due on payday itself are paid from that pay.
    due = [e for e in events if e.date < until and e.cents < 0]
    bills = -sum(e.cents for e in due if e.kind == "bill")
    goals = -sum(e.cents for e in due if e.kind == "goal")
    parts = [("cash", cash), ("cards", -card_debt), ("bills", -bills), ("goals", -goals)]
    parts.append(("buffer", -buffer))
    total = sum(v for _, v in parts)
    status = "ok"
    if data_age_days is None:
        status = "no_accounts"
    elif data_age_days > STALE_DAYS:
        status = "stale"
    elif history_days < MIN_HISTORY_DAYS:
        status = "short_history"
    return Headroom(status, total, until, payday is not None, max(0, total) // n, n, parts)


def safe_to_invest(points: list[Point], buffer: int) -> int:
    window = points[: INVEST_WINDOW + 1]
    return max(0, min(p.low for p in window) - buffer) if window else 0
