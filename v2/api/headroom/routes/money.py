from __future__ import annotations

import csv
import io
import math
import uuid
from datetime import date, timedelta
from typing import Any, Literal

from fastapi import APIRouter, Query
from fastapi.responses import Response
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import delete, func, select, update
from sqlalchemy.dialects.postgresql import insert

from headroom import limits
from headroom.deps import DB, UserId
from headroom.domain.calendar import add_months, month_end, month_start, today
from headroom.domain.entries import UNCATEGORIZED, Entry
from headroom.domain.planning import budget_state, goal_state, monthly_spend
from headroom.domain.slugify import slugify, uniquify
from headroom.errors import Conflict, Invalid, NotFound
from headroom.models import (
    Budget,
    Category,
    Goal,
    Overlay,
    RecurringSeries,
    RegisteredRoom,
    ReviewDecision,
    Rule,
)
from headroom.security import rate_limit
from headroom.services import ask as ask_service
from headroom.services import banks, ledger, money, review
from headroom.services.money import profile_for

router = APIRouter()
MAX_CENTS = 100_000_000_000


# --- today -------------------------------------------------------------------
@router.get("/today")
async def today_view(user: UserId, db: DB) -> dict[str, Any]:
    m = await money.build(db, user)
    links = await banks.list_connections(db, user)
    refused = next((c for c in links if c["health"] in ("error", "needs_login")), None)
    items = await review.queue(db, user, m, links)
    h = m.headroom
    soon = m.today + timedelta(days=14)
    month = month_start(m.today)
    last = add_months(month, -1)
    through = min(month_end(last), last + timedelta(days=m.today.day - 1))
    prior = [e for e in m.ledger.entries if last <= e.date <= through]
    return {
        "date": m.today,
        "headroom": {
            "status": h.status,
            "cents": h.cents,
            "until": h.until,
            "until_is_payday": h.until_is_payday,
            "per_day_cents": h.per_day_cents,
            "days": h.days,
            "parts": [{"key": k, "cents": v} for k, v in h.parts],
        },
        "data_age_days": m.ledger.data_age(m.today),
        "refused_bank": refused and refused["name"],
        "refused_bank_id": refused and refused["id"],
        "history_days": m.everyday.history_days,
        "safe_to_invest_cents": m.safe_to_invest,
        "forecast": [
            {"date": p.date, "mid": p.mid, "low": p.low, "high": p.high} for p in m.points
        ],
        "events": [
            {"date": e.date, "cents": e.cents, "label": e.label, "kind": e.kind}
            for e in m.events
            if e.kind != "goal"
        ],
        "next_bills": [
            {"date": e.date, "cents": -e.cents, "label": e.label} for e in m.bills if e.date <= soon
        ][:6],
        "everyday_cents": round(m.everyday.mean_cents),
        "likely_pay": money.likely_pay(m),
        "month": money.month_totals(m.ledger.entries, month)
        | {"last_month_same_point_cents": sum(e.spend_cents for e in prior)},
        "review_count": len(items),
        "unconverted": sorted(m.ledger.unconverted),
        "has_accounts": bool(m.ledger.accounts),
    }


@router.get("/months")
async def months(
    user: UserId, db: DB, count: int = Query(default=6, ge=1, le=24)
) -> list[dict[str, Any]]:
    start = add_months(month_start(today()), 1 - count)
    led = await ledger.load(db, user, start, today())
    out = []
    for i in range(count):
        m = add_months(start, i)
        rows = [e for e in led.entries if month_start(e.date) == m]
        cats: dict[str, dict[str, Any]] = {}
        for e in rows:
            if e.spend_cents:
                c = e.category
                item = cats.setdefault(
                    e.slug,
                    {
                        "id": c.id if c else None,
                        "name": c.name if c else "Uncategorized",
                        "color": c.color if c else None,
                        "cents": 0,
                    },
                )
                item["cents"] += e.spend_cents
        out.append(
            {"month": m, "categories": sorted(cats.values(), key=lambda c: -c["cents"])}
            | money.month_totals(rows, m)
        )
    return out


# --- review --------------------------------------------------------------------
@router.get("/review")
async def review_view(user: UserId, db: DB) -> list[dict[str, Any]]:
    m = await money.build(db, user)
    return await review.queue(db, user, m, await banks.list_connections(db, user))


class Keys(BaseModel):
    keys: list[str] = Field(min_length=1, max_length=200)


@router.post("/review/dismiss", status_code=204)
async def dismiss(body: Keys, user: UserId, db: DB) -> None:
    await db.execute(
        insert(ReviewDecision)
        .values([{"id": uuid.uuid4(), "user_id": user, "key": k[:260]} for k in set(body.keys)])
        .on_conflict_do_nothing()
    )
    await db.commit()


@router.post("/review/restore", status_code=204)
async def restore(body: Keys, user: UserId, db: DB) -> None:
    keys = [k[:260] for k in body.keys]
    await db.execute(
        delete(ReviewDecision).where(ReviewDecision.user_id == user, ReviewDecision.key.in_(keys))
    )
    await db.commit()


@router.post("/review/suggest")
async def suggest(user: UserId, db: DB) -> dict[str, Any]:
    """Category suggestions. Nothing is applied until the user accepts."""
    await rate_limit(db, "suggest", str(user), 8, 24 * 60)
    led = await ledger.load(db, user, today() - review.LOOKBACK, today())
    names: dict[str, str] = {}
    for e in led.entries:
        if e.slug == UNCATEGORIZED and not e.is_transfer and not e.excluded and e.merchant:
            names.setdefault(e.merchant, e.display)
    merchants = list(names)[:40]
    if not merchants:
        return {"suggestions": {}, "available": True}
    slugs = {c.slug: c.name for c in led.categories.values() if c.slug != UNCATEGORIZED}
    got = await ask_service.suggest_categories(db, user, [names[m] for m in merchants], slugs)
    ids = {c.slug: c.id for c in led.categories.values()}
    return {
        "suggestions": {merchants[i]: ids[s] for i, s in got.items()},
        "available": bool(got),
    }


# --- activity --------------------------------------------------------------------
def entry_out(e: Entry, accounts: dict[uuid.UUID, str]) -> dict[str, Any]:
    c = e.category
    return {
        "id": e.key,
        "part": e.part,
        "date": e.date,
        "name": e.name,
        "display": e.display,
        "merchant": e.merchant,
        "cents": e.cents,
        "native_cents": e.native_cents,
        "currency": e.currency,
        "account": accounts.get(e.account_id),
        "account_id": e.account_id,
        "category": {"id": c.id, "name": c.name, "slug": c.slug, "color": c.color} if c else None,
        "flow": e.flow,
        "pending": e.pending,
        "excluded": e.excluded,
        "note": e.note,
        "edited": e.edited,
    }


def matches(
    e: Entry, q: str, category: uuid.UUID | None, account: uuid.UUID | None, kind: str
) -> bool:
    if q and q not in f"{e.name} {e.display} {e.note or ''} {abs(e.cents) / 100:.2f}".lower():
        return False
    if category and (e.category is None or e.category.id != category):
        return False
    if account and e.account_id != account:
        return False
    if kind == "uncategorized":
        return e.slug == UNCATEGORIZED and not e.is_transfer
    if kind == "in":
        return e.income_cents > 0
    if kind == "out":
        return e.spend_cents != 0
    return True


Kind = Literal["all", "uncategorized", "in", "out"]


async def _filtered(
    db: DB, user: uuid.UUID, q: str, category: uuid.UUID | None, account: uuid.UUID | None,
    kind: str, start: date | None, end: date | None,
) -> tuple[list[Entry], ledger.Ledger]:  # fmt: skip
    end = end or today()
    led = await ledger.load(db, user, start or end - timedelta(days=730), end)
    q = q.strip().lower()
    rows = [e for e in led.entries if matches(e, q, category, account, kind)]
    rows.sort(key=lambda e: (e.date, e.key, -e.part), reverse=True)
    return rows, led


@router.get("/transactions")
async def transactions(
    user: UserId,
    db: DB,
    q: str = Query(default="", max_length=100),
    category: uuid.UUID | None = None,
    account: uuid.UUID | None = None,
    kind: Kind = "all",
    start: date | None = None,
    end: date | None = None,
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
) -> dict[str, Any]:
    rows, led = await _filtered(db, user, q, category, account, kind, start, end)
    names = {a.id: a.name for a in led.accounts}
    return {
        "items": [entry_out(e, names) for e in rows[offset : offset + limit]],
        "total": len(rows),
        "spend_cents": sum(e.spend_cents for e in rows),
        "income_cents": sum(e.income_cents for e in rows),
        "accounts": [{"id": a.id, "name": a.name, "mask": a.mask} for a in led.accounts],
    }


def _safe(cell: str) -> str:
    # A spreadsheet runs cells that start like a formula.
    return "'" + cell if cell[:1] in ("=", "+", "-", "@", "\t", "\r") else cell


@router.get("/transactions.csv")
async def transactions_csv(
    user: UserId,
    db: DB,
    q: str = Query(default="", max_length=100),
    category: uuid.UUID | None = None,
    account: uuid.UUID | None = None,
    kind: Kind = "all",
    start: date | None = None,
    end: date | None = None,
) -> Response:
    # A copy of your data means all of it, unless you asked for less.
    start = start or date(2000, 1, 1)
    rows, led = await _filtered(db, user, q, category, account, kind, start, end)
    names = {a.id: a.name for a in led.accounts}
    buf = io.StringIO()
    out = csv.writer(buf)
    out.writerow(["Date", "Description", "Amount CAD", "Type", "Category", "Account", "Note"])
    for e in rows:
        out.writerow(
            [e.date, _safe(e.display), f"{-e.cents / 100:.2f}", e.flow.value,
             _safe(e.category.name if e.category else ""),
             _safe(names.get(e.account_id, "")), _safe(e.note or "")]
        )  # fmt: skip
    return Response(
        buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="transactions.csv"'},
    )


class Split(BaseModel):
    category_id: uuid.UUID
    amount_cents: int = Field(ge=-MAX_CENTS, le=MAX_CENTS)


class Edit(BaseModel):
    category_id: uuid.UUID | None = None
    note: str | None = Field(default=None, max_length=500)
    excluded: bool | None = None
    splits: list[Split] | None = Field(default=None, max_length=20)


class BulkEdit(BaseModel):
    ids: list[str] = Field(min_length=1, max_length=500)
    edit: Edit
    #: Also use this category for the merchant from now on.
    remember: bool = False


@router.post("/transactions/edit")
async def edit_transactions(body: BulkEdit, user: UserId, db: DB) -> dict[str, Any]:
    """Edit one or many, as an overlay. Returns what ``/undo`` needs."""
    sent = body.edit.model_fields_set
    if not sent:
        raise Invalid("Nothing to change.")
    found = [(i, await ledger.find(db, user, i)) for i in dict.fromkeys(body.ids)]
    if any(f is None for _, f in found):
        raise NotFound("A transaction was not found.")
    dates = [f[0] for _, f in found if f]
    led = await ledger.load(db, user, min(dates), max(dates))
    by_id: dict[str, list[Entry]] = {}
    for e in led.entries:
        by_id.setdefault(e.key, []).append(e)

    if body.edit.category_id and body.edit.category_id not in led.categories:
        raise NotFound("That category was not found.")
    splits = body.edit.splits
    if splits:
        if len(found) != 1:
            raise Invalid("Split one transaction at a time.")
        if any(s.category_id not in led.categories for s in splits):
            raise NotFound("That category was not found.")
        total = sum(e.native_cents for e in by_id[body.ids[0]])
        if len(splits) < 2 or sum(s.amount_cents for s in splits) != total:
            raise Invalid("The parts must add up to the full amount.")
        if any(s.amount_cents == 0 or (s.amount_cents > 0) != (total > 0) for s in splits):
            raise Invalid("Every part needs an amount in the same direction.")

    undo: list[dict[str, Any]] = []
    for id_, f in found:
        if f is None:
            continue
        key, first = f[1], by_id[id_][0]
        row = await db.scalar(
            select(Overlay)
            .where(
                Overlay.user_id == user,
                (Overlay.txn_key == key) | (Overlay.fingerprint == first.fingerprint),
            )
            .order_by((Overlay.txn_key == key).desc())
            .limit(1)
        )
        undo.append(
            {
                "id": id_,
                "category_id": row.category_id if row else None,
                "note": row.note if row else None,
                "excluded": bool(row and row.excluded),
                "splits": row.splits if row else None,
            }
        )
        if row is None:
            row = Overlay(user_id=user, txn_key=key, fingerprint=first.fingerprint, excluded=False)
            db.add(row)
        row.txn_key = key
        if "category_id" in sent:
            row.category_id = body.edit.category_id
            row.splits = None
        if "note" in sent:
            row.note = (body.edit.note or "").strip() or None
        if body.edit.excluded is not None:
            row.excluded = body.edit.excluded
        if "splits" in sent:
            row.splits = [s.model_dump(mode="json") for s in splits] if splits else None

    remembered: list[dict[str, Any]] = []
    if body.remember and body.edit.category_id:
        rules_now = {
            x.pattern: x.category_id
            for x in await db.scalars(select(Rule).where(Rule.user_id == user))
        }
        for merchant in {by_id[i][0].merchant for i, _ in found} - {""}:
            await db.execute(
                insert(Rule)
                .values(
                    id=uuid.uuid4(), user_id=user, pattern=merchant,
                    category_id=body.edit.category_id,
                )
                .on_conflict_do_update(
                    index_elements=[Rule.user_id, Rule.pattern],
                    set_={"category_id": body.edit.category_id},
                )
            )  # fmt: skip
            remembered.append({"pattern": merchant, "category_id": rules_now.get(merchant)})
    await db.commit()
    return {"changed": len(found), "undo": undo, "remembered": remembered}


class UndoRow(Edit):
    id: str


class RuleBefore(BaseModel):
    pattern: str = Field(max_length=200)
    category_id: uuid.UUID | None


class Undo(BaseModel):
    rows: list[UndoRow] = Field(min_length=1, max_length=500)
    #: What each merchant rule was before the edit; ``null`` means there was none.
    rules: list[RuleBefore] = Field(default_factory=list, max_length=500)


@router.post("/transactions/undo", status_code=204)
async def undo_edit(body: Undo, user: UserId, db: DB) -> None:
    cats = await ledger.load_categories(db, user)
    for r in body.rows:
        f = await ledger.find(db, user, r.id)
        if f is None:
            continue
        row = await db.scalar(
            select(Overlay).where(Overlay.user_id == user, Overlay.txn_key == f[1])
        )
        if row is None:
            continue
        parts = r.splits or []
        used = {s.category_id for s in parts} | ({r.category_id} if r.category_id else set())
        if used - cats.keys():
            raise NotFound("That category was not found.")
        if not (r.category_id or r.note or r.excluded or parts):
            await db.delete(row)
            continue
        row.category_id, row.note, row.excluded = r.category_id, r.note, bool(r.excluded)
        row.splits = [s.model_dump(mode="json") for s in parts] or None
    for x in body.rules:
        mine = (Rule.user_id == user) & (Rule.pattern == x.pattern)
        if x.category_id is None:
            await db.execute(delete(Rule).where(mine))
        elif x.category_id in cats:
            await db.execute(update(Rule).where(mine).values(category_id=x.category_id))
    await db.commit()


@router.get("/rules")
async def rules(user: UserId, db: DB) -> list[dict[str, Any]]:
    cats = await ledger.load_categories(db, user)
    rows = await db.scalars(select(Rule).where(Rule.user_id == user).order_by(Rule.pattern))
    return [
        {
            "id": r.id,
            "pattern": r.pattern,
            "category": cats[r.category_id].name if r.category_id in cats else None,
        }
        for r in rows
    ]


@router.delete("/rules/{rule_id}", status_code=204)
async def delete_rule(rule_id: uuid.UUID, user: UserId, db: DB) -> None:
    await db.execute(delete(Rule).where(Rule.id == rule_id, Rule.user_id == user))
    await db.commit()


@router.get("/categories")
async def categories(user: UserId, db: DB) -> list[dict[str, Any]]:
    return [
        {
            "id": c.id, "name": c.name, "slug": c.slug, "group": c.group.lower(),
            "color": c.color, "bucket": c.bucket,
        }
        for c in (await ledger.load_categories(db, user)).values()
    ]  # fmt: skip


class NewCategory(BaseModel):
    name: str = Field(min_length=1, max_length=60, pattern=r".*\S.*")
    group: Literal["expense", "income", "transfer"] = "expense"
    bucket: Literal["needs", "wants"] | None = None
    color: str | None = Field(default=None, pattern=r"^#[0-9A-Fa-f]{6}$")


@router.post("/categories", status_code=201)
async def add_category(body: NewCategory, user: UserId, db: DB) -> dict[str, Any]:
    cats = await ledger.load_categories(db, user)
    name = body.name.strip()
    if any(c.name.lower() == name.lower() for c in cats.values()):
        raise Conflict("You already have a category with that name.")
    row = Category(
        id=uuid.uuid4(), user_id=user, name=name,
        slug=uniquify(slugify(name), {c.slug for c in cats.values()}),
        group=body.group.upper(), color=body.color,
        budget_bucket=(body.bucket or "wants") if body.group == "expense" else None,
    )  # fmt: skip
    db.add(row)
    await db.commit()
    return {"id": row.id, "name": row.name, "slug": row.slug}


# --- plan: budgets ---------------------------------------------------------------
@router.get("/budgets")
async def budgets(user: UserId, db: DB, month: date | None = None) -> dict[str, Any]:
    on = today()
    m = month_start(month or on)
    rows = list(await db.scalars(select(Budget).where(Budget.user_id == user)))
    first = min([month_start(b.start_month) for b in rows if b.rollover] + [m])
    led = await ledger.load(db, user, first, month_end(m))
    spend = monthly_spend(led.entries)
    out, covered = [], set()
    for b in rows:
        c = led.categories.get(b.category_id)
        if c is None:
            continue
        covered.add(str(c.id))
        s = budget_state(
            b.amount_cents, b.rollover, b.start_month, m, str(c.id), spend, b.carry_cents
        )
        out.append(
            {
                "id": b.id, "category_id": c.id, "name": c.name, "color": c.color,
                "bucket": c.bucket, "amount_cents": b.amount_cents, "rollover": b.rollover,
                "carried_cents": s.carried_cents, "available_cents": s.available_cents,
                "spent_cents": s.spent_cents, "left_cents": s.left_cents,
            }
        )  # fmt: skip
    other = sum(v for (mm, cid), v in spend.items() if mm == m and cid not in covered)
    other += sum(e.spend_cents for e in led.entries if not e.category and month_start(e.date) == m)
    elapsed = 1.0 if m < month_start(on) else on.day / month_end(on).day
    return {
        "month": m,
        "elapsed": round(elapsed, 4),
        "budgets": sorted(out, key=lambda x: (x["left_cents"] >= 0, x["name"])),
        "unbudgeted_cents": other,
    }


class BudgetIn(BaseModel):
    category_id: uuid.UUID
    amount_cents: int = Field(ge=0, le=MAX_CENTS)
    rollover: bool = False


@router.put("/budgets")
async def save_budgets(body: list[BudgetIn], user: UserId, db: DB) -> dict[str, int]:
    if not 1 <= len(body) <= 100:
        raise Invalid("Send between 1 and 100 budgets.")
    cats = await ledger.load_categories(db, user)
    ids = {b.category_id for b in body}
    if any(i not in cats or cats[i].group != "EXPENSE" for i in ids):
        raise Invalid("Budgets need a spending category.")
    have = set(await db.scalars(select(Budget.category_id).where(Budget.user_id == user)))
    if ids - have:
        p = await profile_for(db, user)
        limits.check(p.entitlement, "budgets", len(have | ids) - 1)
    month = month_start(today())
    old = {b.category_id: b for b in await db.scalars(select(Budget).where(Budget.user_id == user))}
    rolling = [b.start_month for b in old.values() if b.rollover]
    led = await ledger.load(db, user, month_start(min([*rolling, month])), today())
    spend = monthly_spend(led.entries)
    for b in body:
        values: dict[str, Any] = {"amount_cents": b.amount_cents, "rollover": b.rollover}
        was = old.get(b.category_id)
        if was and (was.amount_cents, was.rollover) != (b.amount_cents, b.rollover):
            # Close the books on the old terms, so new ones only apply from now.
            state = budget_state(
                was.amount_cents, was.rollover, was.start_month, month,
                str(was.category_id), spend, was.carry_cents,
            )  # fmt: skip
            values |= {
                "start_month": month,
                "carry_cents": state.carried_cents if b.rollover else 0,
            }
        await db.execute(
            insert(Budget)
            .values({"id": uuid.uuid4(), "user_id": user, "category_id": b.category_id,
                     "start_month": month, "carry_cents": 0} | values)
            .on_conflict_do_update(
                index_elements=[Budget.user_id, Budget.category_id], set_=values)
        )  # fmt: skip
    await db.commit()
    return {"saved": len(body)}


@router.delete("/budgets/{budget_id}", status_code=204)
async def delete_budget(budget_id: uuid.UUID, user: UserId, db: DB) -> None:
    await db.execute(delete(Budget).where(Budget.id == budget_id, Budget.user_id == user))
    await db.commit()


@router.get("/budgets/suggest")
async def suggest_budgets(user: UserId, db: DB) -> dict[str, Any]:
    """50/30/20 shaped by the last three full months of real spending."""
    m0 = month_start(today())
    start = add_months(m0, -3)
    led = await ledger.load(db, user, start, m0 - timedelta(days=1))
    # Rent is what it is. Trimming it would only plan to fail.
    fixed = {s.slug for s in (await money.build(db, user)).series}
    active = {month_start(e.date) for e in led.entries}
    n = len(active)
    if not n:
        return {"income_cents": 0, "items": []}
    income = sum(e.income_cents for e in led.entries if e.flow == "pay") // n
    avg: dict[uuid.UUID, int] = {}
    for (_, cid), cents in monthly_spend(led.entries).items():
        avg[uuid.UUID(cid)] = avg.get(uuid.UUID(cid), 0) + cents
    items = []
    for bucket, share in (("needs", 0.5), ("wants", 0.3)):
        rows = [
            (led.categories[c], v // n)
            for c, v in avg.items()
            if v > 0
            and (led.categories[c].bucket or "wants") == bucket
            and led.categories[c].slug != UNCATEGORIZED
        ]
        bills = sum(v for c, v in rows if c.slug in fixed)
        total = sum(v for _, v in rows) - bills
        room = max(0, income * share - bills)
        # Only ever trims to fit. Someone spending less is not told to spend more.
        scale = max(0.5, min(1.0, room / total)) if income and total else 1.0
        for c, v in sorted(rows, key=lambda r: -r[1]):
            items.append(
                {
                    "category_id": c.id, "name": c.name, "bucket": bucket,
                    "average_cents": v,
                    "amount_cents": max(
                        500,
                        math.ceil(v / 500) * 500
                        if c.slug in fixed
                        else round(v * scale / 500) * 500,
                    ),
                }
            )  # fmt: skip
    return {"income_cents": income, "items": items}


# --- plan: goals -------------------------------------------------------------------
class GoalIn(BaseModel):
    name: str = Field(min_length=1, max_length=80, pattern=r".*\S.*")
    target_cents: int = Field(gt=0, le=MAX_CENTS)
    saved_cents: int = Field(default=0, ge=0, le=MAX_CENTS)
    monthly_cents: int = Field(default=0, ge=0, le=MAX_CENTS)
    target_date: date | None = None


def goal_out(g: Goal) -> dict[str, Any]:
    s = goal_state(g.target_cents, g.saved_cents, g.monthly_cents, g.target_date, today())
    return {
        "id": g.id, "name": g.name, "target_cents": g.target_cents, "saved_cents": g.saved_cents,
        "monthly_cents": g.monthly_cents, "target_date": g.target_date, "done": s.done,
        "remaining_cents": s.remaining_cents, "finish": s.finish,
        "needed_monthly_cents": s.needed_monthly_cents, "on_track": s.on_track,
    }  # fmt: skip


@router.get("/goals")
async def goals(user: UserId, db: DB) -> list[dict[str, Any]]:
    rows = await db.scalars(select(Goal).where(Goal.user_id == user).order_by(Goal.created_at))
    return [goal_out(g) for g in rows]


@router.post("/goals", status_code=201)
async def add_goal(body: GoalIn, user: UserId, db: DB) -> dict[str, Any]:
    p = await profile_for(db, user)
    n = await db.scalar(select(func.count()).where(Goal.user_id == user))
    limits.check(p.entitlement, "goals", n or 0)
    g = Goal(id=uuid.uuid4(), user_id=user, **body.model_dump())
    db.add(g)
    await db.commit()
    return goal_out(g)


@router.put("/goals/{goal_id}")
async def save_goal(goal_id: uuid.UUID, body: GoalIn, user: UserId, db: DB) -> dict[str, Any]:
    g = await db.scalar(select(Goal).where(Goal.id == goal_id, Goal.user_id == user))
    if g is None:
        raise NotFound("That goal was not found.")
    for k, v in body.model_dump().items():
        setattr(g, k, v)
    await db.commit()
    return goal_out(g)


@router.delete("/goals/{goal_id}", status_code=204)
async def delete_goal(goal_id: uuid.UUID, user: UserId, db: DB) -> None:
    await db.execute(delete(Goal).where(Goal.id == goal_id, Goal.user_id == user))
    await db.commit()


# --- plan: bills --------------------------------------------------------------------
@router.get("/bills")
async def bills(user: UserId, db: DB) -> dict[str, Any]:
    m = await money.build(db, user)
    hidden = await db.scalars(
        select(RecurringSeries.key).where(
            RecurringSeries.user_id == user, RecurringSeries.status == "dismissed"
        )
    )
    return {
        "series": [
            {
                "key": s.key, "name": s.name, "every": s.every, "cents": s.amount_cents,
                "next_date": s.next_date, "last_date": s.last_date, "seen": s.seen,
                "previous_cents": s.previous_cents, "status": s.status,
                "monthly_cents": s.monthly_cents,
            }
            for s in m.series
        ],
        "monthly_cents": sum(s.monthly_cents for s in m.series),
        "calendar": [{"date": e.date, "cents": -e.cents, "label": e.label} for e in m.bills],
        "paydays": list(m.pay.dates) if m.pay else [],
        "dismissed": list(hidden),
    }  # fmt: skip


class SeriesDecision(BaseModel):
    key: str = Field(min_length=1, max_length=220)
    status: Literal["confirmed", "dismissed", "detected"]


@router.post("/bills/decide", status_code=204)
async def decide(body: SeriesDecision, user: UserId, db: DB) -> None:
    """Keep or hide a detected bill. ``detected`` undoes either."""
    mine = (RecurringSeries.user_id == user) & (RecurringSeries.key == body.key)
    if body.status == "detected":
        await db.execute(delete(RecurringSeries).where(mine, RecurringSeries.status != "manual"))
    else:
        await db.execute(
            insert(RecurringSeries)
            .values(id=uuid.uuid4(), user_id=user, key=body.key, status=body.status)
            .on_conflict_do_update(
                index_elements=[RecurringSeries.user_id, RecurringSeries.key],
                set_={"status": body.status},
                where=RecurringSeries.status != "manual",
            )
        )
    await db.commit()


class ManualBill(BaseModel):
    name: str = Field(min_length=1, max_length=80, pattern=r".*\S.*")
    amount_cents: int = Field(gt=0, le=MAX_CENTS)
    every: Literal["weekly", "biweekly", "monthly", "quarterly", "yearly"]
    next_date: date


@router.post("/bills", status_code=201)
async def add_bill(body: ManualBill, user: UserId, db: DB) -> dict[str, str]:
    key = f"manual:{uuid.uuid4()}"
    db.add(RecurringSeries(user_id=user, key=key, status="manual", **body.model_dump()))
    await db.commit()
    return {"key": key}


@router.delete("/bills", status_code=204)
async def delete_bill(user: UserId, db: DB, key: str = Query(max_length=220)) -> None:
    await db.execute(
        delete(RecurringSeries).where(
            RecurringSeries.user_id == user,
            RecurringSeries.key == key,
            RecurringSeries.status == "manual",
        )
    )
    await db.commit()


# --- wealth --------------------------------------------------------------------------
@router.get("/net-worth")
async def net_worth(user: UserId, db: DB) -> dict[str, Any]:
    return await banks.net_worth(db, user)


Plan = Literal["TFSA", "RRSP", "FHSA"]


class RoomIn(BaseModel):
    room_cents: int = Field(ge=0, le=MAX_CENTS)
    as_of: date
    contributed_cents: int = Field(default=0, ge=0, le=MAX_CENTS)

    @model_validator(mode="after")
    def _not_future(self) -> RoomIn:
        if self.as_of > today():
            raise ValueError("as_of cannot be in the future")
        return self


@router.get("/room")
async def room(user: UserId, db: DB) -> list[dict[str, Any]]:
    rows = await db.scalars(select(RegisteredRoom).where(RegisteredRoom.user_id == user))
    return [
        {
            "plan": r.plan, "room_cents": r.room_cents, "as_of": r.as_of,
            "contributed_cents": r.contributed_cents,
            "left_cents": r.room_cents - r.contributed_cents,
            # Room changes every January 1, so last year's figure needs a check.
            "outdated": r.as_of.year < today().year,
        }
        for r in rows
    ]  # fmt: skip


@router.put("/room/{plan}", status_code=204)
async def save_room(plan: Plan, body: RoomIn, user: UserId, db: DB) -> None:
    await db.execute(
        insert(RegisteredRoom)
        .values(id=uuid.uuid4(), user_id=user, plan=plan, **body.model_dump())
        .on_conflict_do_update(
            index_elements=[RegisteredRoom.user_id, RegisteredRoom.plan], set_=body.model_dump()
        )
    )
    await db.commit()


@router.delete("/room/{plan}", status_code=204)
async def delete_room(plan: Plan, user: UserId, db: DB) -> None:
    await db.execute(
        delete(RegisteredRoom).where(RegisteredRoom.user_id == user, RegisteredRoom.plan == plan)
    )
    await db.commit()
