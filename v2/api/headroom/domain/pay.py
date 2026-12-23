"""When the next paycheques land, and for how much."""

from __future__ import annotations

import statistics
from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, timedelta
from itertools import pairwise

from headroom.domain.calendar import add_months
from headroom.domain.entries import Entry, Flow
from headroom.domain.income_periods import fit_schedule, nominal_payday


@dataclass(frozen=True)
class PayPlan:
    cadence: str  # weekly | biweekly | semimonthly | monthly | manual
    amount_cents: int
    dates: tuple[date, ...]


def _semimonthly_days(dates: list[date]) -> tuple[int, int] | None:
    first = [d.day for d in dates if d.day <= 14]
    second = [d.day for d in dates if d.day > 14]
    if len(first) < 2 or len(second) < 2:
        return None
    a, b = round(statistics.median(first)), round(statistics.median(second))
    near = sum(min(abs(d.day - a), abs(d.day - b)) <= 3 for d in dates)
    return (a, b) if near >= 0.8 * len(dates) else None


def plan_pay(entries: Iterable[Entry], today: date, horizon: int) -> PayPlan | None:
    """``None`` whenever the schedule is unclear or pay seems to have stopped."""
    per_day: dict[date, int] = defaultdict(int)
    for e in entries:
        if e.flow is Flow.PAY and e.date <= today and not e.pending:
            per_day[e.date] += -e.cents
    dates = sorted(per_day)[-15:]
    if len(dates) < 3:
        return None
    amount = round(statistics.median(per_day[d] for d in dates[-4:]))
    end = today + timedelta(days=horizon)
    gap = statistics.median((b - a).days for a, b in pairwise(dates))
    last = dates[-1]
    out: list[date] = []

    schedule = fit_schedule(dates)
    if schedule.is_biweekly:
        cadence, d = "biweekly", nominal_payday(last, schedule)
        while (d := d + timedelta(days=14)) <= end:
            out.append(d)
        limit = 14
    elif 6 <= gap <= 8:
        cadence, d, limit = "weekly", last, 7
        while (d := d + timedelta(days=7)) <= end:
            out.append(d)
    elif 13 <= gap <= 18 and (pair := _semimonthly_days(dates)):
        cadence, limit = "semimonthly", 16
        m = last.replace(day=1)
        while m <= end:
            out += [add_months(m, 0, day) for day in pair]
            m = add_months(m, 1)
        out = [d for d in out if (d - last).days > 5]
    elif 26 <= gap <= 35:
        cadence, limit = "monthly", 31
        anchor, d = round(statistics.median(x.day for x in dates)), last
        while (d := add_months(d, 1, anchor)) <= end:
            out.append(d)
    else:
        return None

    if (today - last).days > limit * 1.6:
        return None
    # Strictly after today: once a payday arrives the money is in the balance.
    future = tuple(d for d in out if today < d <= end)
    return PayPlan(cadence, amount, future) if future else None


def manual_plan(
    next_payday: date, every: int | None, amount_cents: int, today: date, horizon: int
) -> PayPlan | None:
    end, d, out = today + timedelta(days=horizon), next_payday, []
    if every and every >= 28:
        # "Monthly" means the same day each month, not every 30 days.
        dates = (add_months(next_payday, i) for i in range(1200))
        for d in dates:
            if d > end:
                break
            if d > today:
                out.append(d)
    elif every:
        while d <= today:
            d += timedelta(days=every)
        while d <= end:
            out.append(d)
            d += timedelta(days=every)
    elif d > today:
        out = [d]
    return PayPlan("manual", amount_cents, tuple(out)) if out else None
