"""Budgets, goals and registered-plan room."""

from __future__ import annotations

import math
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date

from headroom.domain.calendar import add_months, month_start
from headroom.domain.entries import Entry


@dataclass(frozen=True)
class BudgetState:
    base_cents: int
    carried_cents: int
    spent_cents: int

    @property
    def available_cents(self) -> int:
        return self.base_cents + self.carried_cents

    @property
    def left_cents(self) -> int:
        return self.available_cents - self.spent_cents


def monthly_spend(entries: Iterable[Entry]) -> dict[tuple[date, str], int]:
    out: dict[tuple[date, str], int] = {}
    for e in entries:
        if e.spend_cents and e.category:
            k = (month_start(e.date), str(e.category.id))
            out[k] = out.get(k, 0) + e.spend_cents
    return out


def budget_state(
    amount: int,
    rollover: bool,
    start: date,
    month: date,
    category_id: str,
    spend: dict[tuple[date, str], int],
    carry: int = 0,
) -> BudgetState:
    """Rollover carries unspent money *and* overspending, since both are real.

    ``carry`` is what had built up by ``start``, saved when the budget last
    changed, so a new amount never rewrites the months before it.
    """
    m = month_start(start)
    carried = carry if rollover and month >= m else 0
    while rollover and m < month:
        carried += amount - spend.get((m, category_id), 0)
        m = add_months(m, 1)
    return BudgetState(amount, carried, spend.get((month, category_id), 0))


@dataclass(frozen=True)
class GoalState:
    remaining_cents: int
    done: bool
    # Month the goal completes at the current contribution. None = never.
    finish: date | None
    needed_monthly_cents: int | None
    on_track: bool | None


def goal_state(
    target: int, saved: int, monthly: int, target_date: date | None, today: date
) -> GoalState:
    remaining = max(0, target - saved)
    if remaining == 0:
        return GoalState(0, True, None, None, None)
    finish = None
    if monthly:
        months = math.ceil(remaining / monthly)
        finish = add_months(month_start(today), months) if months <= 1200 else None
    needed = on_track = None
    if target_date:
        left = (target_date.year - today.year) * 12 + target_date.month - today.month
        needed = math.ceil(remaining / max(1, left))
        on_track = monthly >= needed and target_date > today
    return GoalState(remaining, False, finish, needed, on_track)
