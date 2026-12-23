"""Banks linked in V2, file imports, syncing and balance snapshots."""

from __future__ import annotations

import hashlib
import uuid
from collections import Counter
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Any

import httpx
from sqlalchemy import delete, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from headroom import limits
from headroom import v1_tables as v1
from headroom.config import PRODUCT_NAME, settings
from headroom.db import now
from headroom.domain import csv_import
from headroom.domain.calendar import today
from headroom.domain.normalization import normalize_merchant
from headroom.errors import AppError, Conflict, Invalid, NotFound, V1Crashed
from headroom.http import get_http
from headroom.models import (
    Account,
    BalanceSnapshot,
    Connection,
    LinkAttempt,
    Overlay,
    PlaidKeys,
    Transaction,
    V1Credential,
)
from headroom.security import decrypt, encrypt
from headroom.services.ledger import load_accounts, load_rates
from headroom.services.money import profile_for
from headroom.v1_client import V1Client

HOSTS = {"sandbox": "https://sandbox.plaid.com", "production": "https://production.plaid.com"}
STALE_DAYS = 3
# Plaid's detailed categories, mapped to V1's slugs. Unknown ones stay
# uncategorized and go to Review: a wrong guess is worse than a question.
PFC = {
    "INCOME_WAGES": "salary",
    "INCOME_SALARY": "salary",
    "FOOD_AND_DRINK_GROCERIES": "groceries",
    "FOOD_AND_DRINK_RESTAURANT": "restaurants",
    "FOOD_AND_DRINK_FAST_FOOD": "restaurants",
    "FOOD_AND_DRINK_COFFEE": "coffee",
    "RENT_AND_UTILITIES_RENT": "rent",
    "LOAN_PAYMENTS_MORTGAGE_PAYMENT": "rent",
    "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT": "credit-card-payment",
    "TRANSFER_IN_ACCOUNT_TRANSFER": "transfer",
    "TRANSFER_OUT_ACCOUNT_TRANSFER": "transfer",
}
PFC_PRIMARY = {
    "RENT_AND_UTILITIES": "utilities",
    "TRANSPORTATION": "transport",
    "TRAVEL": "travel",
    "ENTERTAINMENT": "entertainment",
    "GENERAL_MERCHANDISE": "shopping",
    "MEDICAL": "health",
    "INCOME": "income-other",
}


class PlaidError(AppError):
    status, code = 502, "bank_link_failed"


@dataclass(frozen=True)
class Keys:
    client_id: str
    secret: str = field(repr=False)
    env: str


async def keys_for(session: AsyncSession, user_id: uuid.UUID) -> Keys | None:
    """The user's own keys, else the server's if it has any. The same order as V1."""
    row = await session.scalar(select(PlaidKeys).where(PlaidKeys.user_id == user_id))
    if row:
        return Keys(row.client_id, decrypt(row.secret_encrypted), row.env)
    if settings.plaid_enabled:
        return Keys(settings.plaid_client_id, settings.plaid_secret, settings.plaid_env)
    return None


async def keys_status(session: AsyncSession, user_id: uuid.UUID) -> dict[str, Any] | None:
    row = (
        await session.execute(
            select(PlaidKeys.client_id, PlaidKeys.env).where(PlaidKeys.user_id == user_id)
        )
    ).first()
    return {"client_id_end": row.client_id[-4:], "env": row.env} if row else None


async def _has_banks(session: AsyncSession, user_id: uuid.UUID) -> bool:
    mine = select(Connection.id).where(Connection.user_id == user_id, Connection.kind == "plaid")
    return await session.scalar(mine.limit(1)) is not None


async def save_keys(
    session: AsyncSession, user_id: uuid.UUID, client_id: str, secret: str
) -> dict[str, Any] | None:
    """Check the keys with Plaid, then store them. Plaid tells us which kind they are."""
    for env in ("production", "sandbox"):
        try:
            await plaid(
                Keys(client_id, secret, env),
                "/institutions/get",
                {"count": 1, "offset": 0, "country_codes": settings.plaid_country_codes.split(",")},
            )
            break
        except PlaidError as exc:
            # Plaid says "invalid field" when an ID is mistyped.
            if exc.code not in ("invalid_api_keys", "invalid_field"):
                raise
    else:
        raise Invalid("Plaid didn’t accept these keys. Check the client ID and secret.")
    old = await keys_for(session, user_id)
    # A bank only answers to the Plaid account that linked it. A new secret is fine.
    if old and (old.client_id, old.env) != (client_id, env) and await _has_banks(session, user_id):
        raise Conflict(
            "Your connected banks use your current Plaid account. Remove them first.",
            code="keys_in_use",
        )
    values = {
        "client_id": client_id,
        "secret_encrypted": encrypt(secret),
        "env": env,
        "updated_at": now(),
    }
    await session.execute(
        insert(PlaidKeys)
        .values(id=uuid.uuid4(), user_id=user_id, **values)
        .on_conflict_do_update(index_elements=[PlaidKeys.user_id], set_=values)
    )
    await session.commit()
    return await keys_status(session, user_id)


async def remove_keys(session: AsyncSession, user_id: uuid.UUID) -> None:
    if await _has_banks(session, user_id):
        raise Conflict("Remove your connected banks first.", code="keys_in_use")
    await session.execute(delete(PlaidKeys).where(PlaidKeys.user_id == user_id))
    await session.commit()


async def plaid(keys: Keys | None, path: str, body: dict[str, Any]) -> dict[str, Any]:
    if keys is None:
        raise PlaidError("Add your Plaid keys to connect a bank.", code="plaid_off", status=409)
    auth = {"client_id": keys.client_id, "secret": keys.secret}
    try:
        resp = await get_http().post(HOSTS[keys.env] + path, json=auth | body, timeout=30)
        data = resp.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise PlaidError("The bank connection service is not responding.") from exc
    if resp.status_code != 200:
        code = data.get("error_code") or "UNKNOWN"
        if code == "INVALID_API_KEYS":
            raise PlaidError("Plaid refused your keys. Update them in Settings.", code=code.lower())
        raise PlaidError(
            data.get("display_message") or "The bank connection was refused.", code=code.lower()
        )
    return data


def _check_return(redirect: str) -> None:
    allowed = settings.cors_origin_list + ["headroom://"]
    if not any(redirect == a or redirect.startswith(a.rstrip("/") + "/") for a in allowed):
        raise Invalid("Unknown return address.")


def _hosted(redirect: str) -> dict[str, Any]:
    # Never Plaid's "mobile app" mode, even from the app: it is refused without a
    # redirect_uri registered in Plaid's dashboard. The app opens a browser tab.
    return {"completion_redirect_uri": redirect, "is_mobile_app": False}


async def reconnect(
    session: AsyncSession, user_id: uuid.UUID, id_: uuid.UUID, redirect: str
) -> dict[str, str]:
    """A page to sign in to a linked bank again. The link and its history stay."""
    _check_return(redirect)
    p = v1.plaid_items
    if await session.scalar(select(p.c.id).where(p.c.id == id_, p.c.user_id == user_id)):
        body = {"redirect_uri": redirect, "is_mobile_app": False}  # see _hosted
        link = await V1Client(session, user_id).call("POST", "/plaid/link/reconnect", json=body)
        return {"url": link["url"]}
    conn = await session.scalar(
        select(Connection).where(
            Connection.id == id_, Connection.user_id == user_id, Connection.kind == "plaid"
        )
    )
    if conn is None or not conn.token_encrypted:
        raise NotFound("That bank was not found.")
    data = await plaid(
        await keys_for(session, user_id),
        "/link/token/create",
        {
            "client_name": PRODUCT_NAME,
            "language": "en",
            "country_codes": settings.plaid_country_codes.split(","),
            "user": {"client_user_id": str(user_id)},
            "access_token": decrypt(conn.token_encrypted),
            "hosted_link": _hosted(redirect),
        },
    )
    return {"url": data["hosted_link_url"]}


async def start_link(session: AsyncSession, user_id: uuid.UUID, redirect: str) -> dict[str, Any]:
    profile = await profile_for(session, user_id)
    count = await session.scalar(
        select(func.count()).where(Connection.user_id == user_id, Connection.kind == "plaid")
    )
    limits.check(profile.entitlement, "bank_links", count or 0)
    _check_return(redirect)
    data = await plaid(
        await keys_for(session, user_id),
        "/link/token/create",
        {
            "client_name": PRODUCT_NAME,
            "language": "en",
            "country_codes": settings.plaid_country_codes.split(","),
            "products": ["transactions"],
            "transactions": {"days_requested": 365},
            "user": {"client_user_id": str(user_id)},
            "hosted_link": _hosted(redirect),
        },
    )
    attempt = LinkAttempt(
        id=uuid.uuid4(), user_id=user_id, link_token_encrypted=encrypt(data["link_token"])
    )
    session.add(attempt)
    await session.commit()
    return {"attempt_id": attempt.id, "url": data["hosted_link_url"]}


async def finish_link(
    session: AsyncSession, user_id: uuid.UUID, attempt_id: uuid.UUID
) -> dict[str, Any]:
    """Ask Plaid what happened. The redirect itself proves nothing."""
    attempt = await session.scalar(
        select(LinkAttempt)
        .where(LinkAttempt.id == attempt_id, LinkAttempt.user_id == user_id)
        .with_for_update()
    )
    if attempt is None:
        raise NotFound("That bank link was not found.")
    if attempt.completed_at:
        return {"status": "done", "added": 0}
    keys = await keys_for(session, user_id)
    data = await plaid(
        keys, "/link/token/get", {"link_token": decrypt(attempt.link_token_encrypted)}
    )
    tokens = [
        r["public_token"]
        for s in data.get("link_sessions") or []
        for r in ((s.get("results") or {}).get("item_add_results") or [])
    ]
    if not tokens:
        return {"status": "waiting", "added": 0}
    ids = [await _add_item(session, user_id, t) for t in tokens]
    attempt.completed_at = now()
    await session.commit()
    for id_ in ids:
        conn = await session.get(Connection, id_)
        if conn:
            await sync_connection(session, conn)
    return {"status": "done", "added": len(ids)}


async def _add_item(session: AsyncSession, user_id: uuid.UUID, public_token: str) -> uuid.UUID:
    keys = await keys_for(session, user_id)
    got = await plaid(keys, "/item/public_token/exchange", {"public_token": public_token})
    token = got["access_token"]
    info = await plaid(keys, "/accounts/get", {"access_token": token})
    item = info["item"]
    inst, name = item.get("institution_id"), item.get("institution_name") or "Bank"
    masks = {a.get("mask") for a in info["accounts"] if a.get("mask")}

    p, a = v1.plaid_items, v1.accounts
    clash = await session.scalar(
        select(a.c.id)
        .join(p, p.c.id == a.c.plaid_item_id)
        .where(a.c.user_id == user_id, a.c.mask.in_(masks), p.c.institution_id == inst)
        .limit(1)
    )
    clash = clash or await session.scalar(
        select(Account.id)
        .join(Connection, Connection.id == Account.connection_id)
        .where(
            Account.user_id == user_id, Account.mask.in_(masks), Connection.institution_id == inst
        )
        .limit(1)
    )
    if clash:
        await plaid(keys, "/item/remove", {"access_token": token})
        raise Conflict(
            f"{name} is already connected. Linking it twice would count your money twice.",
            code="already_linked",
        )
    conn = Connection(
        id=uuid.uuid4(), user_id=user_id, kind="plaid", institution_id=inst, name=name,
        item_id=got["item_id"], token_encrypted=encrypt(token),
    )  # fmt: skip
    session.add(conn)
    await session.flush()
    return conn.id


def _cents(value: float | None) -> int | None:
    return None if value is None else round(value * 100)


async def sync_connection(session: AsyncSession, conn: Connection) -> dict[str, Any]:
    """Cursor and rows commit together, so an interrupted sync just repeats."""
    if conn.kind != "plaid" or not conn.token_encrypted:
        return {"name": conn.name, "ok": True, "added": 0}
    token, user_id = decrypt(conn.token_encrypted), conn.user_id
    keys = await keys_for(session, user_id)
    try:
        info = await plaid(keys, "/accounts/get", {"access_token": token})
        cursor, added, removed = conn.cursor, [], []
        for _ in range(100):
            page = await plaid(
                keys,
                "/transactions/sync",
                {"access_token": token, "count": 500} | ({"cursor": cursor} if cursor else {}),
            )
            added += page["added"] + page["modified"]
            removed += [r["transaction_id"] for r in page["removed"]]
            cursor = page["next_cursor"]
            if not page["has_more"]:
                break
    except PlaidError as exc:
        conn.status = "needs_login" if exc.code == "item_login_required" else "error"
        await session.commit()
        return {"name": conn.name, "ok": False, "error": str(exc)}

    ids: dict[str, uuid.UUID] = {}
    for x in info["accounts"]:
        bal = x["balances"]
        values = {
            "name": x["name"],
            "mask": x.get("mask"),
            "type": x["type"],
            "subtype": x.get("subtype"),
            "currency": bal.get("iso_currency_code") or "CAD",
            "balance_cents": _cents(bal.get("current")) or 0,
            "available_cents": _cents(bal.get("available")),
            "updated_at": now(),
        }
        ids[x["account_id"]] = (
            await session.execute(
                insert(Account)
                .values(id=uuid.uuid4(), user_id=user_id, connection_id=conn.id,
                        external_id=x["account_id"], **values)
                .on_conflict_do_update(index_elements=[Account.external_id], set_=values)
                .returning(Account.id)
            )
        ).scalar_one()  # fmt: skip
    slugs = await _system_slugs(session)
    for x in added:
        if x["account_id"] not in ids:
            continue
        pfc = x.get("personal_finance_category") or {}
        slug = PFC.get(pfc.get("detailed", "")) or PFC_PRIMARY.get(pfc.get("primary", ""))
        values = {
            "account_id": ids[x["account_id"]],
            "name": x["name"][:400],
            "merchant_name": (x.get("merchant_name") or None),
            "amount_cents": _cents(x["amount"]),
            "currency": x.get("iso_currency_code") or "CAD",
            "date": date.fromisoformat(x["date"]),
            "pending": x["pending"],
            "category_id": slugs.get(slug or ""),
            "is_transfer": slug in ("transfer", "credit-card-payment"),
        }
        await session.execute(
            insert(Transaction)
            .values(id=uuid.uuid4(), user_id=user_id, external_id=x["transaction_id"], **values)
            .on_conflict_do_update(index_elements=[Transaction.external_id], set_=values)
        )
        if was := x.get("pending_transaction_id"):
            # The posted row gets a new id. Carry the user's edit across.
            new = f"v2:{x['transaction_id']}"
            taken = select(Overlay.id).where(Overlay.user_id == user_id, Overlay.txn_key == new)
            if await session.scalar(taken) is None:
                await session.execute(
                    update(Overlay)
                    .where(Overlay.user_id == user_id, Overlay.txn_key == f"v2:{was}")
                    .values(txn_key=new)
                )
    if removed:
        await session.execute(
            delete(Transaction).where(
                Transaction.user_id == user_id, Transaction.external_id.in_(removed)
            )
        )
    conn.cursor, conn.status, conn.last_sync_at = cursor, "active", now()
    await session.commit()
    return {"name": conn.name, "ok": True, "added": len(added)}


async def _system_slugs(session: AsyncSession) -> dict[str, uuid.UUID]:
    c = v1.categories
    rows = await session.execute(select(c.c.slug, c.c.id).where(c.c.user_id.is_(None)))
    return {r[0]: r[1] for r in rows}


async def remove_connection(session: AsyncSession, user_id: uuid.UUID, id_: uuid.UUID) -> None:
    conn = await session.scalar(
        select(Connection).where(Connection.id == id_, Connection.user_id == user_id)
    )
    if conn is None:
        raise NotFound("That connection was not found.")
    if conn.token_encrypted:
        try:
            keys = await keys_for(session, user_id)
            await plaid(keys, "/item/remove", {"access_token": decrypt(conn.token_encrypted)})
        except PlaidError as exc:
            if exc.code != "item_not_found":  # already gone is what we wanted
                raise
    await session.delete(conn)
    await session.commit()


async def list_connections(session: AsyncSession, user_id: uuid.UUID) -> list[dict[str, Any]]:
    """Health of every feed, V1's included, worst first."""
    on = today()
    accounts, _ = await load_accounts(session, user_id, await load_rates(session, on), on)
    p = v1.plaid_items
    failed_at = await session.scalar(
        select(V1Credential.sync_failed_at).where(V1Credential.user_id == user_id)
    )
    rows = [
        (r["id"], "v1", "plaid", r["institution_name"] or "Bank", r["status"].lower())
        for r in (await session.execute(select(p).where(p.c.user_id == user_id))).mappings()
    ]
    rows += [
        (c.id, "v2", c.kind, c.name, c.status)
        for c in await session.scalars(select(Connection).where(Connection.user_id == user_id))
    ]
    out = []
    for id_, origin, kind, name, status in rows:
        mine = [a for a in accounts if a.connection_id == id_ and a.origin == origin]
        updated = min((a.updated_at for a in mine), default=None)
        age = (now() - updated).days if updated else None
        if status in ("login_required", "needs_login"):
            health = "needs_login"
        elif origin == "v1" and failed_at and (updated is None or failed_at > updated):
            health = "error"  # cleared by any later update, wherever it was made
        elif status != "active":
            health = "error"
        elif kind == "plaid" and (age is None or age > STALE_DAYS):
            health = "stale"
        else:
            health = "ok"
        out.append(
            {
                "id": id_,
                "origin": origin,
                "kind": kind,
                "name": name,
                "health": health,
                "updated_at": updated,
                "accounts": [
                    {
                        "id": a.id,
                        "name": a.name,
                        "mask": a.mask,
                        "type": a.type or "depository",
                        "currency": a.currency,
                        "native_cents": a.native_cents,
                        "cents": a.cents,
                    }
                    for a in mine
                ],
            }
        )
    order = {"needs_login": 0, "error": 1, "stale": 2, "ok": 3}
    return sorted(out, key=lambda c: (order[c["health"]], c["name"]))


# --- file import -------------------------------------------------------------


def parse_file(text: str, spending_is_negative: bool, day_first: bool) -> csv_import.Result:
    try:
        return csv_import.parse(
            text, spending_is_negative=spending_is_negative, day_first=day_first
        )
    except ValueError as exc:
        raise Invalid(str(exc), code="bad_file") from exc


async def import_rows(
    session: AsyncSession,
    user_id: uuid.UUID,
    parsed: csv_import.Result,
    *,
    account_id: uuid.UUID | None,
    account_name: str | None,
    account_type: str,
    currency: str,
    balance_cents: int,
) -> dict[str, Any]:
    if account_id:
        account = await session.scalar(
            select(Account)
            .join(Connection, Connection.id == Account.connection_id)
            .where(
                Account.id == account_id, Account.user_id == user_id, Connection.kind == "manual"
            )
        )
        if account is None:
            raise NotFound("That imported account was not found.")
        account.balance_cents, account.updated_at = balance_cents, now()
    else:
        if not account_name:
            raise Invalid("Name the account.")
        conn = Connection(id=uuid.uuid4(), user_id=user_id, kind="manual", name=account_name)
        session.add(conn)
        await session.flush()
        account = Account(
            id=uuid.uuid4(), user_id=user_id, connection_id=conn.id, name=account_name,
            type=account_type, currency=currency, balance_cents=balance_cents,
        )  # fmt: skip
        session.add(account)
        await session.flush()

    seen: Counter[tuple] = Counter()
    values = []
    for r in parsed.rows:
        # The nth identical row in a file is the nth identical purchase, so a
        # second export that overlaps the first adds only what is new.
        ident = (r.date, r.cents, normalize_merchant(r.name))
        raw = f"{account.id}|{ident}|{seen[ident]}"
        seen[ident] += 1
        values.append(
            {
                "id": uuid.uuid4(),
                "user_id": user_id,
                "account_id": account.id,
                "external_id": "csv:" + hashlib.sha256(raw.encode()).hexdigest(),
                "name": r.name,
                "amount_cents": r.cents,
                "currency": account.currency,
                "date": r.date,
                "pending": False,
                "is_transfer": False,
                "category_id": None,
            }
        )
    await _categorize_import(session, user_id, values)
    added = 0
    for i in range(0, len(values), 500):
        res = await session.execute(
            insert(Transaction)
            .values(values[i : i + 500])
            .on_conflict_do_nothing(index_elements=[Transaction.external_id])
            .returning(Transaction.id)
        )
        added += len(res.all())
    await session.commit()
    return {"account_id": account.id, "added": added, "already_there": len(values) - added}


async def _categorize_import(
    session: AsyncSession, user_id: uuid.UUID, values: list[dict[str, Any]]
) -> None:
    """V1's learned rules: the user's own first, then the shared ones."""
    r, c = v1.category_rules, v1.categories
    rows = (
        await session.execute(
            select(r.c.match_type, r.c.pattern, r.c.category_id, c.c.group)
            .join(c, c.c.id == r.c.category_id)
            .where((r.c.user_id == user_id) | r.c.user_id.is_(None))
            .order_by(r.c.user_id.is_(None), r.c.priority.desc(), func.length(r.c.pattern).desc())
        )
    ).all()
    for v in values:
        text = normalize_merchant(v["name"])
        for kind, pattern, category_id, group in rows:
            if text == pattern or (kind == "KEYWORD" and f" {pattern} " in f" {text} "):
                v["category_id"], v["is_transfer"] = category_id, group == "TRANSFER"
                break


# --- sync --------------------------------------------------------------------


async def sync_all(session: AsyncSession, user_id: uuid.UUID) -> dict[str, Any]:
    results = []
    p = v1.plaid_items
    bank = (
        await session.execute(select(p.c.institution_name).where(p.c.user_id == user_id).limit(1))
    ).first()
    if bank:
        name = bank[0] or "Your bank"
        mine = update(V1Credential).where(V1Credential.user_id == user_id)
        try:
            r = await V1Client(session, user_id).call("POST", "/plaid/sync", slow=True)
            results.append({"name": name, "ok": True, "added": r.get("added", 0)})
            await session.execute(mine.values(last_sync_at=now(), sync_failed_at=None))
            await session.commit()
        except V1Crashed:
            # V1 does not pass on why, but it answers and then fails here when
            # the bank refuses. Remember it, so the app stops saying "try again".
            await session.rollback()
            await session.execute(mine.values(sync_failed_at=now()))
            await session.commit()
            error = "the bank refused the update. It may want you to sign in again."
            results.append({"name": name, "ok": False, "error": error, "code": "bank_refused"})
        except AppError as exc:
            await session.rollback()
            results.append({"name": name, "ok": False, "error": str(exc), "code": exc.code})
    ids = list(
        await session.scalars(
            select(Connection.id).where(Connection.user_id == user_id, Connection.kind == "plaid")
        )
    )
    for id_ in ids:
        conn = await session.get(Connection, id_)
        if conn:
            results.append(await sync_connection(session, conn))
    await snapshot(session, user_id)
    return {"results": results, "ok": all(r["ok"] for r in results)}


async def portfolio(session: AsyncSession, user_id: uuid.UUID) -> dict[str, Any] | None:
    """V1's valued portfolio, or ``None`` when it cannot be read right now."""
    try:
        return await V1Client(session, user_id).call("GET", "/invest/portfolio")
    except AppError:
        await session.rollback()
        return None


def invested_cents(data: dict[str, Any] | None) -> int | None:
    if data is None:
        return None
    account = data.get("account")
    return round(account["equity"] * 100) if account else 0


async def snapshot(session: AsyncSession, user_id: uuid.UUID) -> dict[str, Any]:
    on = today()
    accounts, missing = await load_accounts(session, user_id, await load_rates(session, on), on)
    invested = invested_cents(await portfolio(session, user_id))
    values = {
        "cash_cents": sum(a.cents for a in accounts if a.is_cash),
        "debt_cents": sum(a.cents for a in accounts if a.is_debt),
        "invested_cents": invested,
    }
    # A failed read must not erase a good figure from earlier today.
    update = values if invested is not None else {k: values[k] for k in list(values)[:2]}
    if accounts or invested:
        await session.execute(
            insert(BalanceSnapshot)
            .values(id=uuid.uuid4(), user_id=user_id, date=on, **values)
            .on_conflict_do_update(
                index_elements=[BalanceSnapshot.user_id, BalanceSnapshot.date], set_=update
            )
        )
        await session.commit()
    return values | {"unconverted": sorted(missing)}


async def net_worth(session: AsyncSession, user_id: uuid.UUID, days: int = 365) -> dict[str, Any]:
    current = await snapshot(session, user_id)
    rows = await session.scalars(
        select(BalanceSnapshot)
        .where(
            BalanceSnapshot.user_id == user_id,
            BalanceSnapshot.date >= today() - timedelta(days=days),
        )
        .order_by(BalanceSnapshot.date)
    )
    history = [
        {
            "date": r.date,
            "cents": r.cash_cents - r.debt_cents + r.invested_cents,
        }
        for r in rows
        if r.invested_cents is not None
    ]
    invested = current["invested_cents"]
    return current | {
        "net_cents": current["cash_cents"] - current["debt_cents"] + (invested or 0),
        "complete": invested is not None,
        "history": history,
    }
