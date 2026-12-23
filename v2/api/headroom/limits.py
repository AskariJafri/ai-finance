"""Plan boundaries, enforced here on the server. Nothing is on sale yet, so
every account is ``full``; ``free`` exists and is tested."""

from __future__ import annotations

from dataclasses import asdict, dataclass

from headroom.errors import LimitReached


@dataclass(frozen=True)
class Plan:
    bank_links: int
    goals: int
    budgets: int
    asks_per_day: int
    forecast_days: int
    investing_plans: bool


PLANS = {
    "free": Plan(1, 2, 5, 3, 30, False),
    "full": Plan(10, 50, 100, 15, 90, True),
}


def plan_for(entitlement: str) -> Plan:
    return PLANS.get(entitlement, PLANS["free"])


def plan_dict(entitlement: str) -> dict:
    return {"name": entitlement, **asdict(plan_for(entitlement))}


def check(entitlement: str, field: str, current: int) -> None:
    limit = getattr(plan_for(entitlement), field)
    if current >= limit:
        noun = field.replace("_", " ")
        raise LimitReached(f"Your plan includes {limit} {noun}.")
