"""Find bills and subscriptions in the ledger, and predict the next one.

Deliberately conservative: a false bill lowers Headroom and nags the user, so a
series needs a steady rhythm *and* a steady amount. Everyday habits (the same
coffee shop each week) are not bills and need an exact price to count.
"""

from __future__ import annotations

import statistics
from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass, replace
from datetime import date, timedelta
from itertools import pairwise

from headroom.domain.calendar import add_months
from headroom.domain.entries import Entry, Flow

HABIT_SLUGS = frozenset(
    {"groceries", "restaurants", "coffee", "food-delivery", "transport", "shopping"}
)


@dataclass(frozen=True)
class Rhythm:
    name: str
    lo: int
    hi: int
    min_seen: int
    grace: int  # days late before we call the series lapsed
    tolerance: float  # allowed relative spread in the amount
    months: int = 0
    period: int = 0


RHYTHMS = (
    Rhythm("weekly", 6, 8, 5, 4, 0.05, period=7),
    Rhythm("biweekly", 12, 16, 4, 5, 0.05, period=14),
    Rhythm("monthly", 26, 35, 3, 10, 0.35, months=1),
    Rhythm("quarterly", 84, 98, 3, 20, 0.35, months=3),
    Rhythm("yearly", 350, 380, 2, 30, 0.35, months=12),
)
BY_NAME = {r.name: r for r in RHYTHMS}


@dataclass(frozen=True)
class Series:
    key: str
    name: str
    every: str
    amount_cents: int
    next_date: date
    last_date: date | None
    slug: str
    seen: int
    # Set when the latest charge broke from a previously steady price.
    previous_cents: int | None = None
    status: str = "detected"  # detected | confirmed | manual

    @property
    def monthly_cents(self) -> int:
        r = BY_NAME[self.every]
        return round(
            self.amount_cents / r.months if r.months else self.amount_cents * 30.4375 / r.period
        )


def _spread(amounts: list[int]) -> float:
    mid = statistics.median(amounts)
    return statistics.median(abs(a - mid) for a in amounts) / mid if mid else 1.0


def _rhythm(dates: list[date]) -> Rhythm | None:
    if len(dates) < 2:
        return None
    gaps = [(b - a).days for a, b in pairwise(dates)]
    mid = statistics.median(gaps)
    for r in RHYTHMS:
        if r.lo <= mid <= r.hi and len(dates) >= r.min_seen:
            return r if sum(r.lo <= g <= r.hi for g in gaps) >= 0.75 * len(gaps) else None
    return None


def step(d: date, every: str, anchor_day: int) -> date:
    r = BY_NAME[every]
    return add_months(d, r.months, anchor_day) if r.months else d + timedelta(days=r.period)


def upcoming(series: Series, start: date, end: date) -> list[date]:
    """Expected charge dates in ``[start, end]``. A late one is due ``start``."""
    out: list[date] = []
    d, anchor = series.next_date, series.next_date.day
    if d < start:
        if (start - d).days <= BY_NAME[series.every].grace:
            out.append(start)
        while d < start:
            d = step(d, series.every, anchor)
    while d <= end:
        if d not in out:
            out.append(d)
        d = step(d, series.every, anchor)
    return out


def _build(key: str, items: list[Entry], today: date) -> Series | None:
    per_day: dict[date, int] = defaultdict(int)
    for e in items:
        per_day[e.date] += e.cents
    dates = sorted(per_day)
    r = _rhythm(dates)
    if r is None:
        return None
    amounts = [per_day[d] for d in dates]
    recent = amounts[-6:]
    latest = max(items, key=lambda e: e.date)
    limit = 0.02 if latest.slug in HABIT_SLUGS else r.tolerance
    if _spread(recent) > limit:
        return None

    anchor = dates[-1].day
    if r.months:
        # Weekends push a charge a day or two late; the usual day is the median.
        anchor = round(statistics.median(d.day for d in dates[-6:]))
        if abs(anchor - dates[-1].day) > 5:
            anchor = dates[-1].day
    next_date = step(dates[-1], r.name, anchor)
    if (today - next_date).days > r.grace:
        return None  # lapsed: cancelled or moved elsewhere

    previous = None
    amount = amounts[-1]
    if len(amounts) >= 3:
        before = amounts[-4:-1]
        usual = round(statistics.median(before))
        steady = _spread(before) <= 0.01
        if steady and abs(amount - usual) >= max(50, 0.03 * usual):
            previous = usual
        elif not steady:
            amount = round(statistics.median(amounts[-3:]))
    return Series(
        key=key,
        name=latest.display,
        every=r.name,
        amount_cents=amount,
        next_date=next_date,
        last_date=dates[-1],
        slug=latest.slug,
        seen=len(dates),
        previous_cents=previous,
    )


def detect(entries: Iterable[Entry], today: date) -> list[Series]:
    groups: dict[str, list[Entry]] = defaultdict(list)
    for e in entries:
        if e.flow is Flow.SPEND and e.merchant and not e.pending:
            groups[e.merchant].append(e)

    found: list[Series] = []
    for merchant, items in groups.items():
        whole = _build(merchant, items, today)
        if whole:
            found.append(whole)
            continue
        # Two subscriptions billed by one merchant: separate them by price.
        clusters: list[list[Entry]] = []
        for e in sorted(items, key=lambda e: e.cents):
            if clusters and e.cents <= clusters[-1][0].cents * 1.05:
                clusters[-1].append(e)
            else:
                clusters.append([e])
        if len(clusters) > 1:
            for c in clusters:
                s = _build(f"{merchant}#{c[0].cents}", c, today)
                if s:
                    found.append(s)
    return sorted(found, key=lambda s: (s.next_date, s.key))


def apply_decisions(
    detected: list[Series], dismissed: set[str], confirmed: set[str], manual: list[Series]
) -> list[Series]:
    out = [
        replace(s, status="confirmed") if s.key in confirmed else s
        for s in detected
        if s.key not in dismissed
    ]
    return sorted([*out, *manual], key=lambda s: (s.next_date, s.key))
