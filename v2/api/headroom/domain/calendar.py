from __future__ import annotations

import calendar as _cal
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

TORONTO = ZoneInfo("America/Toronto")


def today() -> date:
    """The user's date, not the server's: at 9pm in Toronto UTC is tomorrow."""
    return datetime.now(TORONTO).date()


def month_start(d: date) -> date:
    return d.replace(day=1)


def month_end(d: date) -> date:
    return d.replace(day=_cal.monthrange(d.year, d.month)[1])


def add_months(d: date, n: int, day: int | None = None) -> date:
    """``n`` months on, clamped to the month's length.

    Pass the original anchor ``day`` when stepping repeatedly, or the 31st
    decays to the 28th after February and never comes back.
    """
    idx = d.year * 12 + d.month - 1 + n
    y, m = idx // 12, idx % 12 + 1
    return date(y, m, min(day or d.day, _cal.monthrange(y, m)[1]))


def days(start: date, end: date) -> list[date]:
    return [start + timedelta(days=i) for i in range((end - start).days + 1)]
