"""The one shape every money calculation works on.

V1 rows, V2 rows, user edits and splits are all merged into ``Entry`` before
any total is taken, so there is a single definition of spending and income.
"""

from __future__ import annotations

import uuid
from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date
from enum import StrEnum

LIABILITY_TYPES = frozenset({"credit", "loan"})
SALARY = "salary"
UNCATEGORIZED = "uncategorized"


class Flow(StrEnum):
    SPEND = "spend"
    REFUND = "refund"
    PAY = "pay"
    OTHER_INCOME = "other_income"
    # Transfers, excluded rows, and card credits nobody can explain.
    NONE = "none"


@dataclass(frozen=True, slots=True)
class Cat:
    id: uuid.UUID
    name: str
    slug: str
    group: str  # INCOME | EXPENSE | TRANSFER
    color: str | None = None
    bucket: str | None = None


@dataclass(frozen=True, slots=True)
class Entry:
    key: str  # "v1:<uuid>" or "v2:<uuid>"
    part: int  # index within a split; 0 otherwise
    account_id: uuid.UUID
    account_type: str | None
    date: date
    cents: int  # CAD; + out, - in
    native_cents: int
    currency: str
    name: str
    merchant: str  # normalized key
    display: str
    category: Cat | None
    pending: bool = False
    is_transfer: bool = False
    excluded: bool = False
    note: str | None = None
    edited: bool = False
    # An inflow matched to an earlier purchase at the same merchant.
    refund: bool = False
    # The account already existed at the bank before this feed's first row.
    fingerprint: str = ""

    @property
    def slug(self) -> str:
        return self.category.slug if self.category else UNCATEGORIZED

    @property
    def flow(self) -> Flow:
        if self.excluded or self.is_transfer or self.cents == 0:
            return Flow.NONE
        if self.category and self.category.group == "TRANSFER":
            return Flow.NONE
        if self.cents > 0:
            return Flow.SPEND
        expense = self.category is not None and (
            self.category.group == "EXPENSE" and self.category.slug != UNCATEGORIZED
        )
        if self.refund or expense:
            return Flow.REFUND
        # Money arriving on a card or loan is a payment, never earnings.
        if self.account_type in LIABILITY_TYPES:
            return Flow.NONE
        return Flow.PAY if self.slug == SALARY else Flow.OTHER_INCOME

    @property
    def spend_cents(self) -> int:
        """Contribution to spending: purchases add, refunds subtract."""
        return self.cents if self.flow in (Flow.SPEND, Flow.REFUND) else 0

    @property
    def income_cents(self) -> int:
        return -self.cents if self.flow in (Flow.PAY, Flow.OTHER_INCOME) else 0


def spend_by_slug(entries: Iterable[Entry]) -> dict[str, int]:
    out: dict[str, int] = defaultdict(int)
    for e in entries:
        if e.spend_cents:
            out[e.slug] += e.spend_cents
    return dict(out)
