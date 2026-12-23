"""When the next paycheques land, and for how much."""

from __future__ import annotations

import statistics
from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, timedelta
from itertools import count, pairwise, takewhile

from headroom.domain.calendar import add_months, month_end
from headroom.domain.entries import Entry, Flow
from headroom.domain.income_periods import PaySchedule, fit_schedule, nominal_payday


@dataclass(frozen=True)
class PayPlan:
    cadence: str  # weekly | biweekly | semimonthly | monthly | manual
    amount_cents: int
    dates: tuple[date, ...]


#: How long a payday that has passed is still "expected" rather than missed.
LATE_DAYS = 3


def _apart(a: int, b: int) -> int:
    """Days between two days of the month, where the 1st is next to the 31st."""
    d = abs(a - b)
    return min(d, 31 - d)


def _usual_day(days: list[int]) -> int:
    return min(days, key=lambda c: (sum(_apart(c, d) for d in days), -days.count(c), c))


def _is_month_end(d: date) -> bool:
    """On the month's last day, or its last weekday."""
    end = month_end(d)
    return d == end or d == end - timedelta(days=max(0, end.weekday() - 4))


def _anchor(dates: list[date]) -> int:
    if sum(_is_month_end(d) for d in dates) >= 0.8 * len(dates):
        return 31
    return _usual_day([d.day for d in dates])


def _semimonthly_days(dates: list[date]) -> tuple[int, int] | None:
    # Two shapes: the 1st and 15th, or the 15th and month-end.
    best: tuple[float, tuple[int, int]] | None = None
    for cut in (14, 22):
        first = [d for d in dates if d.day <= cut]
        second = [d for d in dates if d.day > cut]
        if len(first) < 2 or len(second) < 2:
            continue
        a, b = _anchor(first), _anchor(second)
        near = sum(min(_apart(d.day, a), _apart(d.day, b)) <= 3 for d in dates) / len(dates)
        if near >= 0.8 and _apart(a, b) > 5 and (best is None or near > best[0]):
            best = (near, (a, b))
    return best[1] if best else None


def _steady_fortnight(dates: list[date], schedule: PaySchedule) -> bool:
    """The 15th and month-end also average two weeks, but drift off the grid."""
    if not schedule.is_biweekly:
        return False
    on = sum(abs((d - nominal_payday(d, schedule)).days) <= 1 for d in dates)
    return on >= 0.8 * len(dates)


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
    if _steady_fortnight(dates, schedule):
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
        anchor, i = _anchor(dates), 0
        while (d := add_months(last.replace(day=1), i, anchor)) <= end:
            # Pay for the 1st that landed on Friday the 30th is not due again.
            if (d - last).days > 10:
                out.append(d)
            i += 1
    else:
        return None

    if (today - last).days > limit * 1.6:
        return None
    dates_ahead = _ahead(out, today, end, waiting=True)
    return PayPlan(cadence, amount, dates_ahead) if dates_ahead else None


def _ahead(days: Iterable[date], today: date, end: date, *, waiting: bool) -> tuple[date, ...]:
    """Paydays still to come. One that is due but has not arrived counts as
    today: it is in neither the balance nor, otherwise, the forecast."""
    days = list(days)
    late = waiting and any(0 <= (today - d).days <= LATE_DAYS for d in days)
    return (*((today,) if late else ()), *(d for d in days if today < d <= end))


def manual_plan(
    next_payday: date,
    every: int | None,
    amount_cents: int,
    today: date,
    horizon: int,
    received: Iterable[date] | None = None,
) -> PayPlan | None:
    """``received``: dates money came in, to tell a late payday from a paid one."""
    end = today + timedelta(days=horizon)
    if every == 15:
        # Twice a month: the 1st and 15th, or the 15th and month-end.
        day = next_payday.day
        other = {1: 15, 16: 1}.get(day, day + 15 if day <= 15 else day - 15)
        pair = sorted(31 if x >= 28 else x for x in (day, other))
        steps: Iterable[date] = (
            d
            for i in count()
            for x in pair
            if (d := add_months(next_payday.replace(day=1), i, x)) >= next_payday
        )
    elif every and every >= 28:
        # "Monthly" means the same day each month, not every 30 days.
        steps = (add_months(next_payday, i) for i in count())
    elif every:
        steps = (next_payday + timedelta(days=every * i) for i in count())
    else:
        steps = [next_payday]
    days = list(takewhile(lambda d: d <= end, steps))
    waiting = received is not None and not any(
        0 <= (today - r).days <= LATE_DAYS + 4 for r in received
    )
    ahead = _ahead(days, today, end, waiting=waiting)
    return PayPlan("manual", amount_cents, ahead) if ahead else None
