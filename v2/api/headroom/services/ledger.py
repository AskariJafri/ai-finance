"""Merge V1's rows, V2's rows and the user's V2 edits into one ledger."""

from __future__ import annotations

import hashlib
import uuid
from bisect import bisect_right
from collections import Counter, defaultdict
from dataclasses import dataclass, field, replace
from datetime import date, datetime, timedelta

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from headroom import v1_tables as v1
from headroom.domain.calendar import TORONTO
from headroom.domain.entries import LIABILITY_TYPES, UNCATEGORIZED, Cat, Entry
from headroom.domain.normalization import normalize_merchant
from headroom.domain.transfer_matching import Leg, find_pairs
from headroom.models import Account, Category, Connection, Overlay, Rule, Transaction, V1Credential

REFUND_WINDOW = timedelta(days=120)


@dataclass(frozen=True)
class Acct:
    id: uuid.UUID
    origin: str  # v1 | v2
    connection_id: uuid.UUID
    name: str
    mask: str | None
    type: str | None
    subtype: str | None
    currency: str
    native_cents: int
    cents: int  # CAD
    updated_at: datetime

    @property
    def is_debt(self) -> bool:
        return self.type in LIABILITY_TYPES

    @property
    def is_cash(self) -> bool:
        # Untyped accounts are depository in V1's data. Linked investment
        # accounts are left out: holdings are counted through investing.
        return self.type in ("depository", None)


class Rates:
    """USD to CAD by date, from the closes V1 already stores."""

    def __init__(self, rows: list[tuple[date, float]]) -> None:
        self.dates = [d for d, _ in rows]
        self.values = [v for _, v in rows]

    def to_cad(self, cents: int, currency: str, on: date) -> int | None:
        if currency == "CAD":
            return cents
        if currency != "USD" or not self.dates:
            return None
        return round(cents * self.values[max(0, bisect_right(self.dates, on) - 1)])


@dataclass
class Ledger:
    entries: list[Entry]
    accounts: list[Acct]
    categories: dict[uuid.UUID, Cat]
    #: Currencies with no exchange rate. Their amounts are left out of totals,
    #: and the app says so.
    unconverted: set[str] = field(default_factory=set)

    @property
    def cash(self) -> int:
        return sum(a.cents for a in self.accounts if a.is_cash)

    @property
    def card_debt(self) -> int:
        return sum(a.cents for a in self.accounts if a.type == "credit")

    @property
    def debt(self) -> int:
        return sum(a.cents for a in self.accounts if a.is_debt)

    def data_age(self, today: date) -> int | None:
        """Days since the *least* fresh cash or card account was updated."""
        ages = [
            (today - a.updated_at.astimezone(TORONTO).date()).days
            for a in self.accounts
            if a.is_cash or a.type == "credit"
        ]
        return max(0, *ages) if ages else None

    def by_slug(self, slug: str) -> Cat | None:
        return next((c for c in self.categories.values() if c.slug == slug), None)


async def load_categories(session: AsyncSession, user_id: uuid.UUID) -> dict[uuid.UUID, Cat]:
    t = v1.categories
    rows = await session.execute(
        select(t).where(or_(t.c.user_id.is_(None), t.c.user_id == user_id)).order_by(t.c.name)
    )
    out = {
        r["id"]: Cat(r["id"], r["name"], r["slug"], r["group"], r["color"], r["budget_bucket"])
        for r in rows.mappings()
    }
    own = await session.scalars(
        select(Category).where(Category.user_id == user_id).order_by(Category.name)
    )
    out |= {c.id: Cat(c.id, c.name, c.slug, c.group, c.color, c.budget_bucket) for c in own}
    return out


async def load_rates(session: AsyncSession, start: date) -> Rates:
    t = v1.price_bars
    rows = await session.execute(
        select(t.c.date, t.c.close)
        .where(t.c.symbol == "USDCAD", t.c.date >= start - timedelta(days=14))
        .order_by(t.c.date)
    )
    data = [(d, float(c)) for d, c in rows]
    if not data:
        last = (
            await session.execute(
                select(t.c.date, t.c.close)
                .where(t.c.symbol == "USDCAD")
                .order_by(t.c.date.desc())
                .limit(1)
            )
        ).first()
        data = [(last[0], float(last[1]))] if last else []
    return Rates(data)


async def load_accounts(
    session: AsyncSession, user_id: uuid.UUID, rates: Rates, on: date
) -> tuple[list[Acct], set[str]]:
    a = v1.accounts
    rows = await session.execute(select(a).where(a.c.user_id == user_id).order_by(a.c.name))
    seen = await session.scalar(
        select(V1Credential.last_sync_at).where(V1Credential.user_id == user_id)
    )
    theirs = rows.mappings().all()
    # V1 stamps an account only when something about it changes, but refreshes
    # every account of a bank together. A quiet savings account is not stale.
    fresh: dict[uuid.UUID, datetime] = {}
    for r in theirs:
        item = r["plaid_item_id"]
        fresh[item] = max(d for d in (fresh.get(item), r["updated_at"], seen) if d)
    raw = [
        ("v1", r["id"], r["plaid_item_id"], r["name"], r["mask"], r["type"], r["subtype"],
         r["currency"], r["current_balance_cents"], fresh[r["plaid_item_id"]])
        for r in theirs
    ]  # fmt: skip
    own = await session.execute(
        select(Account, Connection)
        .join(Connection, Connection.id == Account.connection_id)
        .where(Account.user_id == user_id)
        .order_by(Account.name)
    )
    raw += [
        ("v2", x.id, x.connection_id, x.name, x.mask, x.type, x.subtype, x.currency,
         x.balance_cents, x.updated_at)
        for x, _ in own
    ]  # fmt: skip
    out, missing = [], set()
    for origin, id_, conn, name, mask, type_, sub, cur, cents, updated in raw:
        cad = rates.to_cad(cents, cur, on)
        if cad is None:
            missing.add(cur)
        out.append(Acct(id_, origin, conn, name, mask, type_, sub, cur, cents, cad or 0, updated))
    return out, missing


def _fingerprint(on: date, cents: int, name: str, n: int) -> str:
    return hashlib.sha256(f"{on}|{cents}|{normalize_merchant(name)}|{n}".encode()).hexdigest()


async def load(session: AsyncSession, user_id: uuid.UUID, start: date, end: date) -> Ledger:
    # Read further back than asked, so a refund finds last month's purchase and
    # every screen agrees on it. Trimmed again before returning.
    asked, start = start, start - REFUND_WINDOW
    cats = await load_categories(session, user_id)
    rates = await load_rates(session, start)
    accounts, missing = await load_accounts(session, user_id, rates, end)
    types = {a.id: a.type for a in accounts}

    t = v1.transactions
    v1_rows = (
        await session.execute(
            select(t)
            .where(t.c.user_id == user_id, t.c.date >= start, t.c.date <= end)
            .order_by(t.c.date, t.c.created_at, t.c.id)
        )
    ).mappings()
    v2_rows = await session.scalars(
        select(Transaction)
        .where(Transaction.user_id == user_id, Transaction.date >= start, Transaction.date <= end)
        .order_by(Transaction.date, Transaction.created_at, Transaction.id)
    )
    # (key, overlay key, row fields..., the user already chose this in V1)
    rows: list[dict] = [
        {
            "key": f"v1:{r['id']}",
            "okey": f"v1:{r['plaid_transaction_id'] or r['id']}",
            "account_id": r["account_id"],
            "date": r["date"],
            "cents": r["amount_cents"],
            "currency": r["currency"],
            "name": r["name"],
            "merchant_name": r["merchant_name"],
            "category_id": r["category_id"],
            "pending": r["pending"],
            "is_transfer": r["is_transfer"],
            "pinned": r["category_source"] == "USER",
        }
        for r in v1_rows
    ]
    has_v2 = False
    for x in v2_rows:
        has_v2 = True
        rows.append(
            {
                "key": f"v2:{x.id}",
                "okey": f"v2:{x.external_id}",
                "account_id": x.account_id,
                "date": x.date,
                "cents": x.amount_cents,
                "currency": x.currency,
                "name": x.name,
                "merchant_name": x.merchant_name,
                "category_id": x.category_id,
                "pending": x.pending,
                "is_transfer": x.is_transfer,
                "pinned": False,
            }
        )

    overlays = list(await session.scalars(select(Overlay).where(Overlay.user_id == user_id)))
    by_key = {o.txn_key: o for o in overlays}
    rules = {
        r.pattern: r.category_id
        for r in await session.scalars(select(Rule).where(Rule.user_id == user_id))
    }
    seen: Counter[tuple] = Counter()
    present = {r["okey"] for r in rows}
    orphans: dict[str, Overlay] = {o.fingerprint: o for o in overlays if o.txn_key not in present}

    entries: list[Entry] = []
    legs: list[Leg] = []
    for r in rows:
        merchant = normalize_merchant(r["merchant_name"]) or normalize_merchant(r["name"])
        ident = (r["date"], r["cents"], normalize_merchant(r["name"]))
        fp = _fingerprint(r["date"], r["cents"], r["name"], seen[ident])
        seen[ident] += 1
        # V1 re-imports a bank under new ids; the fingerprint finds the edit.
        o = by_key.get(r["okey"]) or orphans.pop(fp, None)

        category_id, transfer = r["category_id"], r["is_transfer"]
        chosen = r["pinned"]
        if o and o.category_id:
            category_id, chosen = o.category_id, True
        elif not chosen and merchant in rules:
            category_id, chosen = rules[merchant], True
        cat = cats.get(category_id) if category_id else None
        if chosen and cat:
            transfer = cat.group == "TRANSFER"

        cad = rates.to_cad(r["cents"], r["currency"], r["date"])
        if cad is None:
            if r["date"] >= asked:
                missing.add(r["currency"])
            cad = 0
        base = Entry(
            key=r["key"], part=0, account_id=r["account_id"],
            account_type=types.get(r["account_id"]), date=r["date"], cents=cad,
            native_cents=r["cents"], currency=r["currency"], name=r["name"], merchant=merchant,
            display=r["merchant_name"] or r["name"], category=cat, pending=r["pending"],
            is_transfer=transfer, excluded=bool(o and o.excluded), note=o.note if o else None,
            edited=o is not None, fingerprint=fp,
        )  # fmt: skip
        if has_v2:
            legs.append(
                Leg(uuid.UUID(r["key"][3:]), r["account_id"], r["cents"], r["date"],
                    r["currency"], pinned_non_transfer=chosen and not transfer)
            )  # fmt: skip
        parts = (o.splits if o else None) or []
        if parts and sum(p["amount_cents"] for p in parts) != r["cents"]:
            # The bank changed the amount after the split. Guessing the new
            # parts would be wrong, so it goes back to Review.
            parts, base = [], base if transfer else replace(base, category=None)
        if parts:
            left = cad
            for i, part in enumerate(parts):
                last = i == len(parts) - 1
                share = left if last else round(cad * part["amount_cents"] / r["cents"])
                left -= share
                c = cats.get(uuid.UUID(part["category_id"]))
                entries.append(
                    replace(base, part=i, cents=share, native_cents=part["amount_cents"],
                            category=c, is_transfer=bool(c and c.group == "TRANSFER"))
                )  # fmt: skip
        else:
            entries.append(base)

    if has_v2:
        # V1 pairs its own accounts. Only V2 can see both sides when one leg
        # is in V1 and the other in a bank linked or imported here.
        paired = {str(i) for pair in find_pairs(legs) for i in pair}
        entries = [replace(e, is_transfer=True) if e.key[3:] in paired else e for e in entries]
    shown = [e for e in _mark_refunds(entries) if e.date >= asked]
    return Ledger(shown, accounts, cats, missing)


def _mark_refunds(entries: list[Entry]) -> list[Entry]:
    """An uncategorized credit is a refund only if we saw the purchase."""
    bought: dict[str, list[Entry]] = defaultdict(list)
    out = []
    for e in sorted(entries, key=lambda e: (e.date, e.cents < 0)):
        if e.cents > 0 and not e.is_transfer and len(e.merchant) > 2:
            bought[e.merchant].append(e)
        elif e.cents < 0 and not e.is_transfer and e.slug == UNCATEGORIZED:
            match = next(
                (
                    p
                    for p in reversed(bought.get(e.merchant, []))
                    if p.cents >= -e.cents and e.date - p.date <= REFUND_WINDOW
                ),
                None,
            )
            if match:
                # Money back on something left out of the totals is left out too.
                e = replace(
                    e,
                    refund=True,
                    category=match.category,
                    excluded=e.excluded or match.excluded,
                )
        out.append(e)
    return out


async def find(session: AsyncSession, user_id: uuid.UUID, key: str) -> tuple[date, str] | None:
    """Date and overlay key of one of *this user's* transactions."""
    origin, _, raw = key.partition(":")
    try:
        id_ = uuid.UUID(raw)
    except ValueError:
        return None
    if origin == "v1":
        t = v1.transactions
        row = (
            await session.execute(
                select(t.c.date, t.c.plaid_transaction_id).where(
                    t.c.id == id_, t.c.user_id == user_id
                )
            )
        ).first()
        return (row[0], f"v1:{row[1] or id_}") if row else None
    x = await session.scalar(
        select(Transaction).where(Transaction.id == id_, Transaction.user_id == user_id)
    )
    return (x.date, f"v2:{x.external_id}") if x else None
