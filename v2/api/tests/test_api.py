import asyncio
import json
import re
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

import asyncpg
import pytest

from headroom.config import settings
from headroom.domain.calendar import add_months, month_start, today
from tests.conftest import ADMIN_DB, API

T = today()


def ago(n):
    return T - timedelta(days=n)


async def household(bank, person):
    """Four months of ordinary life: pay every 14 days, rent, a phone bill, food."""
    chq = await bank.open(person, cents=400000)
    card = await bank.open(person, type="credit", cents=60000, mask="2222")
    for i in range(9):
        await bank.txn(
            person, chq, ago(4 + 14 * i), -200000, "ACME PAYROLL", "salary", group="INCOME"
        )
    for i in range(1, 5):
        await bank.txn(
            person, chq, add_months(T + timedelta(days=5), -i), 150000, "RENT CO", "rent"
        )
        await bank.txn(
            person, card, add_months(T + timedelta(days=3), -i), 6000, "ROGERS", "utilities"
        )
    for i in range(1, 100, 2):
        await bank.txn(person, card, ago(i), 4000 + i, "LOBLAWS", "groceries")
    return chq, card


# --- isolation ------------------------------------------------------------------
@pytest.mark.parametrize(
    "sql",
    [
        "update public.transactions set name='x'",
        "insert into public.categories(id,name,slug) values(gen_random_uuid(),'a','a')",
        "delete from public.users",
        "select password_hash from public.users",
        "select access_token_encrypted from public.plaid_items",
        "select secret_encrypted from public.plaid_credentials",
        "create table public.x(id int)",
        "create table v2.x(id int)",
        "update v2.alembic_version set version_num='x'",
    ],
)
async def test_role_cannot_touch_v1_or_schema(sql):
    conn = await asyncpg.connect(ADMIN_DB.replace("postgres:postgres", "v2_app:v2_app"))
    try:
        with pytest.raises(asyncpg.InsufficientPrivilegeError):
            await conn.execute(sql)
    finally:
        await conn.close()


async def test_nothing_in_v2_can_block_v1():
    conn = await asyncpg.connect(ADMIN_DB)
    try:
        fks = await conn.fetchval(
            "select count(*) from pg_constraint c join pg_class a on a.oid=c.conrelid"
            " join pg_class b on b.oid=c.confrelid where c.contype='f' and"
            " a.relnamespace='v2'::regnamespace and b.relnamespace='public'::regnamespace"
        )
        views = await conn.fetchval("select count(*) from pg_views where schemaname='v2'")
        assert (fks, views) == (0, 0)
    finally:
        await conn.close()


def test_investing_allowlist_matches_v1_source():
    """Every route V2 may call exists in V1, and the dangerous ones are shut."""
    from headroom.services.investing import READ, WRITE, allowed

    routes = set()
    for f in (API.parents[1] / "backend/app/api/v1").glob("*.py"):
        text = f.read_text(encoding="utf-8")
        prefix = re.search(r'APIRouter\(prefix="([^"]+)"', text)
        for method, path in re.findall(r'@router\.(\w+)\(\s*"([^"]*)"', text):
            full = (prefix.group(1) if prefix else "") + path
            routes.add((method.upper(), re.sub(r"\{[^}]+\}", str(uuid.UUID(int=1)), full)))
    assert len(routes) > 40
    used = {r for r in routes if allowed(*r)}
    for method, patterns in {"GET": READ, **WRITE}.items():
        for p in patterns:
            assert any(m == method and re.fullmatch(p, path) for m, path in used), (method, p)
    shut = [r for r in routes if re.search("plaid|autotrader|approve|auth|settings|chat", r[1])]
    assert shut and not any(allowed(*r) for r in shut)
    assert not allowed("GET", "/invest/../plaid/link/exchange")


# --- sessions ---------------------------------------------------------------------
async def test_sign_in_with_a_v1_account(api, me, outside):
    r = await api.post("/api/auth/sign-in", json={"email": me.email, "password": "wrong"})
    assert r.status_code == 401 and r.json()["code"] == "bad_credentials"
    r = await api.post("/api/auth/sign-in", json={"email": me.email, "password": "correct horse"})
    assert set(r.json()) == {"access_token", "refresh_token"}
    assert len(await me("GET", "/sessions")) == 2


async def test_login_is_rate_limited(api, join):
    p = await join()
    codes = [
        (await api.post("/api/auth/sign-in", json={"email": p.email, "password": "no"})).status_code
        for _ in range(10)
    ]
    assert codes[:8] == [401] * 8 and codes[8:] == [429] * 2
    conn = await asyncpg.connect(ADMIN_DB)
    await conn.execute("delete from v2.rate_limits")
    await conn.close()


async def test_refresh_rotation_and_reuse(api, me):
    async def rotate(t):
        return await api.post("/api/auth/refresh", json={"refresh_token": t})

    first = me.tokens["refresh_token"]
    second = (await rotate(first)).json()["refresh_token"]
    assert (await rotate(first)).status_code == 200  # lost reply, retried at once
    conn = await asyncpg.connect(ADMIN_DB)
    await conn.execute("update v2.sessions set rotated_at = now() - interval '1 hour'")
    await conn.close()
    r = await rotate(first)
    assert r.status_code == 401 and r.json()["code"] == "token_reused"
    assert (await rotate(second)).status_code == 401
    await me("GET", "/me", 401)  # the access token dies with the session


async def test_stolen_refresh_token_ends_the_session(api, me):
    async def rotate(t):
        return await api.post("/api/auth/refresh", json={"refresh_token": t})

    stolen = me.tokens["refresh_token"]
    a = (await rotate(stolen)).json()["refresh_token"]
    b = (await rotate(a)).json()["refresh_token"]  # the thief moves two steps on
    assert (await rotate(stolen)).json()["code"] == "token_reused"
    assert (await rotate(b)).status_code == 401


async def test_tabs_refreshing_together_agree(api, me):
    body = {"refresh_token": me.tokens["refresh_token"]}
    rs = await asyncio.gather(*(api.post("/api/auth/refresh", json=body) for _ in range(4)))
    tokens = {r.json()["refresh_token"] for r in rs}
    assert len(tokens) == 1
    sid = tokens.pop()
    forged = sid[:-1] + ("0" if sid[-1] != "0" else "1")
    assert (await api.post("/api/auth/refresh", json={"refresh_token": forged})).status_code == 401
    assert (await api.post("/api/auth/refresh", json={"refresh_token": sid})).status_code == 200


async def test_account_disabled_in_v1_is_closed_here(api, me, bank):
    await bank.conn.execute("update public.users set is_active=false where id=$1", me.id)
    await me("GET", "/me", 401)
    r = await api.post("/api/auth/refresh", json={"refresh_token": me.tokens["refresh_token"]})
    assert r.status_code == 401


async def test_sign_out_and_bad_tokens(api, me):
    await me("POST", "/auth/sign-out", 204)
    await me("GET", "/me", 401)
    assert (await api.get("/api/me")).status_code == 401
    r = await api.get("/api/me", headers={"Authorization": "Bearer nonsense"})
    assert r.status_code == 401


async def test_secrets_are_encrypted_at_rest(me):
    conn = await asyncpg.connect(ADMIN_DB)
    row = await conn.fetchrow("select * from v2.v1_credentials where user_id=$1", me.id)
    s = [dict(r) for r in await conn.fetch("select * from v2.sessions where user_id=$1", me.id)]
    await conn.close()
    assert not row["access_encrypted"].startswith("ey")
    assert me.tokens["refresh_token"] not in str(s)


async def test_validation_never_echoes_input(api):
    r = await api.post("/api/auth/sign-up", json={"email": "bad", "password": "hunter2"})
    assert r.status_code == 422 and "hunter2" not in r.text


# --- V1 outages ---------------------------------------------------------------------
async def test_money_screens_survive_v1_outage(me, bank, outside):
    await household(bank, me)
    outside.v1_down = True
    t = await me("GET", "/today")
    assert t["headroom"]["status"] == "ok"
    assert (await me("GET", "/v1/invest/portfolio", 503))["code"] == "v1_unavailable"
    nw = await me("GET", "/net-worth")
    assert nw["complete"] is False and nw["invested_cents"] is None and nw["history"] == []
    r = await me("POST", "/sync")
    assert r["ok"] is False


async def test_v1_token_refresh_then_broken(me, outside):
    outside.expired = True
    assert await me("GET", "/v1/invest/portfolio")
    outside.expired, outside.refresh_ok, outside.refresh_status = True, False, 429
    await me("GET", "/v1/invest/portfolio", 503)  # busy is not the same as refused
    assert (await me("GET", "/me"))["v1_connected"] is True
    outside.refresh_status = 401
    assert (await me("GET", "/v1/invest/portfolio", 409))["code"] == "v1_sign_in_needed"
    assert (await me("GET", "/me"))["v1_connected"] is False


# --- today ----------------------------------------------------------------------------
async def test_today_end_to_end(me, bank):
    await household(bank, me)
    t = await me("GET", "/today")
    h = t["headroom"]
    assert h["status"] == "ok" and h["until_is_payday"]
    assert h["until"] == str(T + timedelta(days=10))
    parts = {p["key"]: p["cents"] for p in h["parts"]}
    assert parts["cash"] == 400000 and parts["cards"] == -60000 and parts["buffer"] == -20000
    assert parts["bills"] == -156000
    assert h["cents"] == sum(parts.values())
    assert {b["label"] for b in t["next_bills"]} == {"RENT CO", "ROGERS"}
    assert len(t["forecast"]) == 91 and t["safe_to_invest_cents"] >= 0


async def test_empty_and_stale_states(me, bank):
    t = await me("GET", "/today")
    assert t["headroom"]["status"] == "no_accounts" and not t["has_accounts"]
    await bank.open(me, updated=datetime.now(UTC) - timedelta(days=40))
    t = await me("GET", "/today")
    assert t["headroom"]["status"] == "stale" and t["safe_to_invest_cents"] == 0


async def test_goals_and_buffer_lower_headroom(me, bank):
    await household(bank, me)
    before = (await me("GET", "/today"))["headroom"]["cents"]
    await me("PATCH", "/me", json={"buffer_cents": 50000})
    await me(
        "POST", "/goals", 201, json={"name": "Trip", "target_cents": 300000, "monthly_cents": 30438}
    )
    after = (await me("GET", "/today"))["headroom"]["cents"]
    assert after == before - 30000 - 9 * 1000


async def test_usd_is_converted_and_missing_rate_is_reported(me, bank):
    acc = await bank.open(me, currency="USD", cents=10000)
    assert (await me("GET", "/today"))["unconverted"] == ["USD"]
    await bank.conn.execute(
        "insert into price_bars(id,symbol,date,close,adjustment) values(gen_random_uuid(),'USDCAD',$1,1.4,'all')",
        ago(30),
    )
    try:
        await bank.txn(me, acc, ago(2), 1000, "STEAM", "shopping", currency="USD")
        assert (await me("GET", "/today"))["headroom"]["parts"][0]["cents"] == 14000
        (x,) = (await me("GET", "/transactions"))["items"]
        assert (x["cents"], x["native_cents"]) == (1400, 1000)
    finally:
        await bank.conn.execute("delete from price_bars")


# --- edits -------------------------------------------------------------------------------
async def edit(me, ids, status=200, remember=False, **e):
    return await me(
        "POST", "/transactions/edit", status, json={"ids": ids, "edit": e, "remember": remember}
    )


async def test_edit_remember_undo_never_touches_v1(me, bank):
    acc = await bank.open(me)
    a = await bank.txn(me, acc, ago(3), 1000, "MYSTERY SHOP 12")
    b = await bank.txn(me, acc, ago(2), 2000, "MYSTERY SHOP 99")
    groceries = str(await bank.cat("groceries"))
    r = await edit(me, [a], remember=True, category_id=groceries, note="hi")
    items = {x["id"]: x for x in (await me("GET", "/transactions"))["items"]}
    assert items[a]["category"]["slug"] == items[b]["category"]["slug"] == "groceries"
    assert items[a]["note"] == "hi"
    v1 = await bank.conn.fetchval(
        "select category_id from transactions where id=$1", uuid.UUID(a[3:])
    )
    assert v1 is None
    await me("POST", "/transactions/undo", 204, json={"rows": r["undo"], "rules": r["remembered"]})
    assert all(x["category"] is None for x in (await me("GET", "/transactions"))["items"])


async def test_splits_must_add_up_and_count_once(me, bank):
    acc = await bank.open(me)
    t = await bank.txn(me, acc, ago(1), 10000, "COSTCO", "groceries")
    g, h = str(await bank.cat("groceries")), str(await bank.cat("health"))
    await edit(
        me,
        [t],
        422,
        splits=[{"category_id": g, "amount_cents": 1}, {"category_id": h, "amount_cents": 2}],
    )
    await edit(
        me,
        [t],
        422,
        splits=[
            {"category_id": g, "amount_cents": 11000},
            {"category_id": h, "amount_cents": -1000},
        ],
    )
    await edit(
        me,
        [t],
        splits=[{"category_id": g, "amount_cents": 7000}, {"category_id": h, "amount_cents": 3000}],
    )
    r = await me("GET", "/transactions")
    assert r["total"] == 2 and r["spend_cents"] == 10000
    assert (await me("GET", f"/transactions?category={h}"))["spend_cents"] == 3000


async def test_edit_survives_v1_relink(me, bank):
    acc = await bank.open(me)
    t = await bank.txn(me, acc, ago(5), 4200, "CAFE X", "coffee")
    await edit(me, [t], note="keep me", excluded=True)
    await bank.conn.execute("delete from accounts where user_id=$1", me.id)
    acc = await bank.open(me)
    await bank.txn(me, acc, ago(5), 4200, "CAFE X", "coffee")
    await bank.txn(me, acc, ago(5), 4200, "CAFE X", "coffee")
    notes = sorted(x["note"] or "" for x in (await me("GET", "/transactions"))["items"])
    assert notes == ["", "keep me"]


async def test_refund_and_card_payment(me, bank):
    card = await bank.open(me, type="credit")
    await bank.txn(me, card, ago(9), 8000, "BEST BUY", "shopping")
    await bank.txn(me, card, ago(4), -3000, "BEST BUY")
    await bank.txn(me, card, ago(4), -50000, "PAYMENT RECEIVED")
    r = await me("GET", "/transactions")
    assert r["spend_cents"] == 5000 and r["income_cents"] == 0


async def test_csv_export_defuses_formulas(me, bank):
    acc = await bank.open(me)
    await bank.txn(me, acc, ago(1), 100, '=HYPERLINK("x")', "shopping")
    assert "'=HYPERLINK" in await me("GET", "/transactions.csv")


# --- another person's things ----------------------------------------------------------------
async def test_no_cross_user_access(join, bank, outside):
    a, b = await join(), await join()
    acc = await bank.open(a)
    t = await bank.txn(a, acc, ago(1), 100, "SECRET", "shopping")
    private = str(await bank.cat("private-cat", user=uuid.UUID(str(a.id))))
    cat = str(await bank.cat("groceries"))
    await a("PUT", "/budgets", json=[{"category_id": cat, "amount_cents": 1000}])
    g = await a("POST", "/goals", 201, json={"name": "G", "target_cents": 100})
    budget = (await a("GET", "/budgets"))["budgets"][0]["id"]
    session = (await a("GET", "/sessions"))[0]["id"]
    text = "Date,Description,Amount\n2026-01-02,X,-5.00\n"
    imp = await a(
        "POST", "/import", json={"text": text, "account_name": "Mine", "balance_cents": 0}
    )
    conn = next(c for c in (await a("GET", "/connections"))["connections"] if c["kind"] == "manual")

    assert (await b("GET", "/transactions"))["total"] == 0
    await edit(b, [t], 404, note="x")
    bt = await bank.txn(b, await bank.open(b), ago(1), 100, "MINE", "shopping")
    await edit(b, [bt], 404, category_id=private)
    await b("PUT", "/budgets", 422, json=[{"category_id": private, "amount_cents": 1}])
    await b("PUT", f"/goals/{g['id']}", 404, json={"name": "H", "target_cents": 1})
    await b("DELETE", f"/goals/{g['id']}", 204)
    await b("DELETE", f"/budgets/{budget}", 204)
    await b("DELETE", f"/sessions/{session}", 204)
    await b("DELETE", f"/connections/{conn['id']}", 404)
    await b(
        "POST",
        "/import",
        404,
        json={"text": text, "account_id": imp["account_id"], "balance_cents": 0},
    )
    # Everything of A's is still there.
    assert len(await a("GET", "/goals")) == 1 and (await a("GET", "/budgets"))["budgets"]
    assert (await a("GET", "/transactions"))["total"] == 2


# --- plan ---------------------------------------------------------------------------------------
async def test_budgets_suggest_and_spend(me, bank):
    await household(bank, me)
    s = await me("GET", "/budgets/suggest")
    assert {i["name"] for i in s["items"]} == {"Rent", "Utilities", "Groceries"}
    await me(
        "PUT",
        "/budgets",
        json=[
            {"category_id": i["category_id"], "amount_cents": i["amount_cents"], "rollover": True}
            for i in s["items"]
        ],
    )
    b = await me("GET", "/budgets")
    month = [x for x in (await me("GET", "/months?count=1"))[0]["categories"]]
    assert sum(x["spent_cents"] for x in b["budgets"]) == sum(c["cents"] for c in month)
    income = str(await bank.cat("salary", "INCOME"))
    await me("PUT", "/budgets", 422, json=[{"category_id": income, "amount_cents": 1}])


async def test_bills_decide_and_manual(me, bank):
    await household(bank, me)
    keys = {s["name"]: s["key"] for s in (await me("GET", "/bills"))["series"]}
    await me("POST", "/bills/decide", 204, json={"key": keys["ROGERS"], "status": "dismissed"})
    await me(
        "POST",
        "/bills",
        201,
        json={
            "name": "Daycare",
            "amount_cents": 90000,
            "every": "monthly",
            "next_date": str(T + timedelta(days=2)),
        },
    )
    b = await me("GET", "/bills")
    assert {s["name"] for s in b["series"]} == {"RENT CO", "Daycare"} and b["dismissed"] == [
        keys["ROGERS"]
    ]
    await me("POST", "/bills/decide", 204, json={"key": keys["ROGERS"], "status": "detected"})
    assert len((await me("GET", "/bills"))["series"]) == 3


async def test_room(me):
    await me(
        "PUT",
        "/room/TFSA",
        204,
        json={"room_cents": 700000, "as_of": str(T), "contributed_cents": 100000},
    )
    (r,) = await me("GET", "/room")
    assert r["left_cents"] == 600000 and r["outdated"] is False
    await me("PUT", "/room/TFSA", 422, json={"room_cents": 1, "as_of": str(T + timedelta(days=2))})
    await me("PUT", "/room/LIRA", 422, json={"room_cents": 1, "as_of": str(T)})


async def test_review_queue_dismiss_restore(me, bank):
    acc = await bank.open(me)
    await bank.txn(me, acc, ago(3), 9900, "GADGETS", "shopping")
    await bank.txn(me, acc, ago(3), 9900, "GADGETS", "shopping")
    await bank.txn(me, acc, ago(2), 1200, "WHO KNOWS")
    q = await me("GET", "/review")
    assert sorted(i["kind"] for i in q) == ["duplicate", "uncategorized"]
    k = {"keys": [q[0]["key"]]}
    await me("POST", "/review/dismiss", 204, json=k)
    assert len(await me("GET", "/review")) == 1
    await me("POST", "/review/restore", 204, json=k)
    assert len(await me("GET", "/review")) == 2


async def test_free_plan_limits(me, bank):
    await bank.conn.execute("update v2.profiles set entitlement='free' where user_id=$1", me.id)
    for i in range(3):
        r = await me("POST", "/goals", 201 if i < 2 else 402, json={"name": "g", "target_cents": 1})
    assert r["code"] == "plan_limit"
    await me("POST", "/v1/invest/actions/runs", 402, json={})
    assert len((await me("GET", "/today"))["forecast"]) == 31


# --- import --------------------------------------------------------------------------------------
TD = "01/15/2026,LOBLAWS 123,45.10,,900.00\n01/16/2026,PAYROLL,,2000.00,2900.00\n01/16/2026,TIM HORTONS,2.10,,2897.90\n"


async def test_import_headerless_and_overlap(me):
    p = await me("POST", "/import/preview", json={"text": TD})
    assert (p["count"], p["out_cents"], p["in_cents"]) == (3, 4720, 200000)
    r = await me(
        "POST", "/import", json={"text": TD, "account_name": "TD", "balance_cents": 289790}
    )
    assert r["added"] == 3
    more = TD + "01/17/2026,TIM HORTONS,2.10,,2895.80\n"
    r = await me(
        "POST",
        "/import",
        json={"text": more, "account_id": r["account_id"], "balance_cents": 289580},
    )
    assert (r["added"], r["already_there"]) == (1, 3)
    await me("POST", "/import/preview", 422, json={"text": "hello"})


async def test_transfer_pairs_across_v1_and_import(me, bank):
    acc = await bank.open(me)
    await bank.txn(me, acc, ago(5), 50000, "TO SAVINGS")
    text = f"Date,Description,Amount\n{ago(4)},FROM CHEQUING,500.00\n"
    await me("POST", "/import", json={"text": text, "account_name": "EQ", "balance_cents": 50000})
    r = await me("GET", "/transactions")
    assert r["total"] == 2 and (r["spend_cents"], r["income_cents"]) == (0, 0)


# --- plaid -----------------------------------------------------------------------------------------
def plaid_script(outside, mask="9999", inst="ins_9"):
    acct = {
        "account_id": f"acc-{uuid.uuid4()}",
        "name": "Chq",
        "mask": mask,
        "type": "depository",
        "subtype": "checking",
        "balances": {"current": 12.34, "available": 10, "iso_currency_code": "CAD"},
    }
    txn = {
        "account_id": acct["account_id"],
        "transaction_id": f"t-{uuid.uuid4()}",
        "name": "Loblaws",
        "merchant_name": "Loblaws",
        "amount": 5.67,
        "iso_currency_code": "CAD",
        "date": str(ago(1)),
        "pending": False,
        "personal_finance_category": {
            "primary": "FOOD_AND_DRINK",
            "detailed": "FOOD_AND_DRINK_GROCERIES",
        },
    }
    outside.plaid = {
        "/link/token/create": {"link_token": "lt", "hosted_link_url": "https://plaid.test/x"},
        "/link/token/get": {
            "link_sessions": [{"results": {"item_add_results": [{"public_token": "pt"}]}}]
        },
        "/item/public_token/exchange": {
            "access_token": "at-secret",
            "item_id": f"i-{uuid.uuid4()}",
        },
        "/accounts/get": {
            "accounts": [acct],
            "item": {"institution_id": inst, "institution_name": "RBC"},
        },
        "/transactions/sync": lambda b: {
            "added": [] if b.get("cursor") else [txn],
            "modified": [],
            "removed": [],
            "next_cursor": "c1",
            "has_more": False,
        },
        "/item/remove": {},
    }


async def link(me):
    s = await me("POST", "/connections/link", json={"redirect": "http://localhost:8081/connect"})
    return s["attempt_id"]


async def test_link_a_second_bank(me, bank, outside):
    await bank.open(me)
    await bank.cat("groceries")
    plaid_script(outside)
    a = await link(me)
    assert (await me("POST", f"/connections/link/{a}"))["added"] == 1
    assert (await me("POST", f"/connections/link/{a}"))["added"] == 0  # a repeat is harmless
    c = (await me("GET", "/connections"))["connections"]
    assert {x["origin"] for x in c} == {"v1", "v2"}
    (x,) = (await me("GET", "/transactions"))["items"]
    assert x["cents"] == 567 and x["category"]["slug"] == "groceries"
    assert not any("link/exchange" in p for _, h, p, _ in outside.calls if h == "v1.test")
    raw = await bank.conn.fetchval(
        "select token_encrypted from v2.connections where user_id=$1", me.id
    )
    assert "at-secret" not in raw


async def test_same_bank_twice_is_refused(me, bank, outside):
    await bank.open(me, mask="9999", institution="ins_9")
    plaid_script(outside)
    a = await link(me)
    assert (await me("POST", f"/connections/link/{a}", 409))["code"] == "already_linked"
    assert any(p == "/item/remove" for _, _, p, _ in outside.calls)
    assert len((await me("GET", "/connections"))["connections"]) == 1


async def test_link_waiting_foreign_attempt_and_bad_redirect(join, outside):
    a, b = await join(), await join()
    plaid_script(outside)
    outside.plaid["/link/token/get"] = {"link_sessions": []}
    attempt = await link(a)
    assert (await a("POST", f"/connections/link/{attempt}"))["status"] == "waiting"
    await b("POST", f"/connections/link/{attempt}", 404)
    await a("POST", "/connections/link", 422, json={"redirect": "http://localhost:8081.evil.com/"})


async def test_own_plaid_keys(join, bank, outside, monkeypatch):
    monkeypatch.setattr(settings, "plaid_client_id", "")
    a, b = await join(), await join()
    plaid_script(outside)
    start = {"redirect": "http://localhost:8081/connect"}
    assert (await a("GET", "/connections"))["can_link"] is False
    assert (await a("POST", "/connections/link", 409, json=start))["code"] == "plaid_off"

    outside.plaid["/institutions/get"] = lambda k: (
        {} if k["secret"].startswith("good") else (400, {"error_code": "INVALID_API_KEYS"})
    )
    keys = {"client_id": "mine1234", "secret": "bad"}
    await a("PUT", "/plaid-keys", 422, json=keys)
    ok, outside.plaid["/institutions/get"] = (
        outside.plaid["/institutions/get"],
        (400, {"error_code": "INVALID_FIELD"}),
    )
    assert "client ID" in (await a("PUT", "/plaid-keys", 422, json=keys))["message"]
    outside.plaid["/institutions/get"] = ok
    assert (await a("GET", "/connections"))["plaid_keys"] is None
    r = await a("PUT", "/plaid-keys", json=keys | {"secret": "good1"})
    assert r == {"client_id_end": "1234", "env": "production"}
    raw = await bank.conn.fetchval(
        "select secret_encrypted from v2.plaid_keys where user_id=$1", a.id
    )
    assert "good1" not in raw
    assert "good1" not in json.dumps(await a("GET", "/export"))

    # Only their owner can use them.
    assert (await a("GET", "/connections"))["can_link"] is True
    assert (await b("GET", "/connections"))["can_link"] is False
    await b("POST", "/connections/link", 409, json=start)
    outside.calls.clear()
    await a("POST", f"/connections/link/{await link(a)}")
    sent = {(h, x["client_id"], x["secret"]) for _, h, _, x in outside.calls if "plaid" in h}
    assert sent == {("production.plaid.com", "mine1234", "good1")}

    # With a bank connected, only the secret may change.
    await a("PUT", "/plaid-keys", json=keys | {"secret": "good2"})
    other = {"client_id": "other", "secret": "good3"}
    assert (await a("PUT", "/plaid-keys", 409, json=other))["code"] == "keys_in_use"
    await a("DELETE", "/plaid-keys", 409)
    assert (await a("POST", "/sync"))["ok"]
    (c,) = (await a("GET", "/connections"))["connections"]
    await a("DELETE", f"/connections/{c['id']}", 204)
    await a("DELETE", "/plaid-keys", 204)
    assert (await a("GET", "/connections"))["can_link"] is False


async def test_sandbox_plaid_keys_are_recognised(me, outside):
    def only_sandbox(_):
        ok = outside.calls[-1][1].startswith("sandbox")
        return {} if ok else (400, {"error_code": "INVALID_API_KEYS"})

    outside.plaid = {"/institutions/get": only_sandbox}
    r = await me("PUT", "/plaid-keys", json={"client_id": "abc", "secret": "def"})
    assert r["env"] == "sandbox"


async def test_bank_needs_login(me, outside):
    plaid_script(outside)
    await me("POST", f"/connections/link/{await link(me)}")
    outside.plaid["/accounts/get"] = (400, {"error_code": "ITEM_LOGIN_REQUIRED"})
    assert (await me("POST", "/sync"))["ok"] is False
    (c,) = (await me("GET", "/connections"))["connections"]
    assert c["health"] == "needs_login"
    assert (await me("GET", "/review"))[0]["kind"] == "connection"


# --- ask --------------------------------------------------------------------------------------------
async def test_ask_accepts_grounded_and_rejects_invented(me, bank, outside):
    await household(bank, me)
    outside.llm = lambda b: json.dumps(
        {"answer": "You have $4,000.00 in the bank.", "facts": ["f1"]}
    )
    r = await me("POST", "/ask", json={"question": "How much cash do I have?"})
    assert r["source"] == "ai" and r["facts"]
    outside.llm = json.dumps({"answer": "You will have $9,876.54 soon.", "facts": []})
    r = await me("POST", "/ask", json={"question": "How much cash do I have?"})
    assert r["source"] == "computed" and "9,876" not in r["content"]
    assert any("$4,000.00" in f["value"] for f in r["facts"])
    for bad in (None, "not json", '{"answer": 5}', '{"answer": ""}'):
        outside.llm = bad
        assert (await me("POST", "/ask", json={"question": "cash?"}))["source"] == "computed"
    assert len((await me("GET", "/ask"))["messages"]) == 12


async def test_ai_daily_cap_stops_calls(me, bank, outside, monkeypatch):
    from headroom.config import settings

    monkeypatch.setattr(settings, "ai_daily_calls_global", 0)
    outside.llm = json.dumps({"answer": "ok", "facts": []})
    r = await me("POST", "/ask", json={"question": "cash?"})
    assert r["source"] == "computed" and "daily limit" in r["content"]
    assert not any(h == "llm.test" for _, h, _, _ in outside.calls)


async def test_suggest_only_returns_real_categories(me, bank, outside):
    acc = await bank.open(me)
    await bank.cat("groceries")
    await bank.txn(me, acc, ago(1), 100, "FRESHCO")
    await bank.txn(me, acc, ago(1), 100, "ZZZ")
    outside.llm = json.dumps(
        {
            "items": [
                {"merchant": 0, "category": "groceries"},
                {"merchant": 1, "category": "made-up"},
                {"merchant": 7, "category": "groceries"},
            ]
        }
    )
    r = await me("POST", "/review/suggest")
    assert len(r["suggestions"]) == 1
    assert all(x["category"] is None for x in (await me("GET", "/transactions"))["items"])


# --- investing -----------------------------------------------------------------------------------------
async def test_orders_need_explicit_confirmation(me, bank, outside):
    oid = uuid.uuid4()
    outside.v1[("POST", f"/brokerage/orders/{oid}/approve")] = {"id": str(oid), "status": "filled"}
    await me("POST", f"/orders/{oid}/approve", 422, json={})
    await me("POST", f"/orders/{oid}/approve", 422, json={"confirm": False})
    await me("POST", f"/v1/brokerage/orders/{oid}/approve", 404, json={})
    assert not any("approve" in p for _, _, p, _ in outside.calls)
    assert (await me("POST", f"/orders/{oid}/approve", json={"confirm": True}))[
        "status"
    ] == "filled"
    n = await bank.conn.fetchval(
        "select count(*) from v2.audit_log where user_id=$1 and action='order.approve'", me.id
    )
    assert n == 1


async def test_failed_approval_is_not_retried(me, bank, outside):
    oid = uuid.uuid4()
    outside.v1[("POST", f"/brokerage/orders/{oid}/approve")] = (500, {})
    go, sent = {"confirm": True}, lambda: sum("approve" in p for _, _, p, _ in outside.calls)
    for _ in range(3):  # V1 may have placed it: pressing again must not send it twice
        r = await me("POST", f"/orders/{oid}/approve", 409, json=go)
        assert r["code"] == "order_unknown" and "Check your broker" in r["message"]
    assert sent() == 1
    outside.v1[("POST", f"/brokerage/orders/{oid}/approve")] = {"status": "submitted"}
    await me("POST", f"/orders/{oid}/approve", json=go | {"checked_broker": True})
    r = await me("POST", f"/orders/{oid}/approve", 409, json=go | {"checked_broker": True})
    assert r["code"] == "order_sent" and sent() == 2


async def test_refused_order_can_be_tried_again(me, bank, outside):
    oid = uuid.uuid4()
    url = ("POST", f"/brokerage/orders/{oid}/approve")
    outside.v1[url] = {"status": "failed", "status_detail": "Not tradable."}
    assert (await me("POST", f"/orders/{oid}/approve", json={"confirm": True}))[
        "status"
    ] == "failed"
    outside.v1[url] = (422, {"detail": "Connect a broker first."})
    await me("POST", f"/orders/{oid}/approve", 422, json={"confirm": True})
    outside.v1_down = True
    r = await me("POST", f"/orders/{oid}/approve", 409, json={"confirm": True})
    assert r["code"] == "order_unknown"


async def test_every_investing_write_is_audited(me, bank, outside):
    x = uuid.uuid4()
    for method, path in [
        ("POST", f"/invest/orders/proposed/{x}/executed"),
        ("POST", f"/invest/orders/proposed/{x}/reject"),
        ("POST", f"/brokerage/orders/{x}/refresh"),
        ("DELETE", f"/invest/watchlist/{x}"),
        ("DELETE", f"/invest/holdings/{x}"),
        ("PUT", "/invest/cash"),
    ]:
        outside.v1[(method, path)] = {}
        await me(method, f"/v1{path}", json={})
    n = await bank.conn.fetchval("select count(*) from v2.audit_log where user_id=$1", me.id)
    assert n == 6


# --- jobs, export, erase -----------------------------------------------------------------------------------
async def test_daily_job_auth_and_idempotence(api, me, bank, outside):
    await bank.open(me)
    assert (await api.get("/api/jobs/daily")).status_code == 401
    h = {"Authorization": "Bearer cron-secret-for-tests-only-123"}
    r = (await api.get("/api/jobs/daily", headers=h)).json()
    assert r["done"] >= 1
    job = "select status, updated_at from v2.jobs where user_id=$1"
    first = await bank.conn.fetchrow(job, me.id)
    assert first["status"] == "done"
    assert (await api.get("/api/jobs/daily", headers=h)).json()["done"] == 0
    assert await bank.conn.fetchrow(job, me.id) == first
    nw = await me("GET", "/net-worth")
    assert nw["net_cents"] == 500000 + 100000 and len(nw["history"]) == 1


async def test_export_has_no_secrets_and_erase_is_complete(me, bank, outside):
    acc = await bank.open(me)
    t = await bank.txn(me, acc, ago(1), 100, "A", "shopping")
    await edit(me, [t], note="mine")
    plaid_script(outside)
    await me("POST", f"/connections/link/{await link(me)}")
    x = json.dumps(await me("GET", "/export"))
    assert "mine" in x and "encrypted" not in x and "hash" not in x
    await me("POST", "/erase", 401, json={"password": "wrong"})
    assert (await me("POST", "/erase", json={"password": "correct horse"}))["erased"]
    tables = await bank.conn.fetch(
        "select table_name from information_schema.columns where table_schema='v2' and column_name='user_id'"
    )
    for (name,) in tables:
        assert (
            await bank.conn.fetchval(f"select count(*) from v2.{name} where user_id=$1", me.id) == 0
        ), name
    assert (
        await bank.conn.fetchval("select count(*) from public.transactions where user_id=$1", me.id)
        == 1
    )


async def test_health(api):
    r = await api.get("/health")
    assert r.json() == {"status": "ok", "database": True, "v1_schema": True}


def test_production_refuses_weak_settings(monkeypatch):
    from headroom.config import Settings

    good = {
        "session_secret": "s" * 40,
        "encryption_key": "QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVowMTIzNDU=",
        "database_ssl": True,
        "trust_proxy_headers": True,
        "cron_secret": "c" * 30,
        "cors_origins": "https://app.example.com",
        "v1_api_url": "https://v1.example.com/api/v1",
    }
    Settings(environment="production", _env_file=None, **good)
    for name, bad in [
        ("session_secret", "a"), ("encryption_key", "nope"), ("database_ssl", False),
        ("trust_proxy_headers", False), ("cron_secret", ""), ("cors_origins", "*"),
    ]:  # fmt: skip
        with pytest.raises(ValueError, match=name.upper()):
            Settings(environment="production", _env_file=None, **good | {name: bad})
    monkeypatch.setenv("VERCEL", "1")
    with pytest.raises(ValueError, match="ENVIRONMENT"):
        Settings(environment="local", _env_file=None)


def test_v1_schema_fixture_has_no_rows():
    sql = (Path(__file__).parent / "v1_schema.sql").read_text(encoding="utf-8")
    assert "COPY " not in sql and "INSERT " not in sql


def test_month_start():
    assert month_start(T).day == 1


# --- found by the independent reviews ------------------------------------------------
async def test_card_payment_pairs_when_v1_flagged_one_side(me, bank):
    card = await bank.open(me, type="credit")
    await bank.txn(me, card, ago(20), 150000, "SOFA SHOP", "shopping")
    await bank.txn(me, card, ago(5), -150000, "PAYMENT THANK YOU", transfer=True)
    text = f"Date,Description,Amount\n{ago(5)},TD VISA PREAUTH PYMT,-1500.00\n"
    await me("POST", "/import", json={"text": text, "account_name": "Chq", "balance_cents": 1})
    assert (await me("GET", "/transactions"))["spend_cents"] == 150000


async def test_refund_agrees_on_every_screen(me, bank):
    acc = await bank.open(me)
    first = month_start(T)
    await bank.txn(me, acc, first - timedelta(days=9), 30000, "GADGETS", "shopping")
    await bank.txn(me, acc, first, -30000, "GADGETS")
    await bank.txn(me, acc, first, 50000, "SOFAS", "shopping")
    for n in (1, 2):
        now = (await me("GET", f"/months?count={n}"))[-1]
        assert (now["spend_cents"], now["income_cents"]) == (20000, 0)
    cat = str(await bank.cat("shopping"))
    await me("PUT", "/budgets", json=[{"category_id": cat, "amount_cents": 60000}])
    assert (await me("GET", "/budgets"))["budgets"][0]["spent_cents"] == 20000


async def test_refund_of_an_excluded_purchase_is_excluded(me, bank):
    acc = await bank.open(me)
    t = await bank.txn(me, acc, ago(9), 100000, "GADGETS", "shopping")
    await bank.txn(me, acc, ago(4), -100000, "GADGETS")
    await bank.txn(me, acc, ago(3), 25000, "SHOES", "shopping")
    await edit(me, [t], excluded=True)
    assert (await me("GET", "/transactions"))["spend_cents"] == 25000


async def test_changing_a_budget_keeps_its_history(me, bank):
    acc = await bank.open(me)
    m0, cat = month_start(T), str(await bank.cat("shopping"))
    for i in range(1, 7):
        await bank.txn(me, acc, add_months(m0, -i), 50000, "SHOPS", "shopping")
    row = {"category_id": cat, "amount_cents": 50000, "rollover": True}
    await me("PUT", "/budgets", json=[row])
    await bank.conn.execute(
        "update v2.budgets set start_month=$1 where user_id=$2", add_months(m0, -6), me.id
    )
    await me("PUT", "/budgets", json=[row | {"amount_cents": 60000}])
    b = (await me("GET", "/budgets"))["budgets"][0]
    assert (b["carried_cents"], b["available_cents"]) == (0, 60000)


async def test_stale_split_returns_to_review(me, bank):
    acc = await bank.open(me)
    t = await bank.txn(me, acc, ago(3), 10000, "COSTCO", "groceries")
    a, b = str(await bank.cat("groceries")), str(await bank.cat("shopping"))
    parts = [{"category_id": a, "amount_cents": 3000}, {"category_id": b, "amount_cents": 7000}]
    await edit(me, [t], splits=parts)
    for cents in (12000, 0):
        await bank.conn.execute(
            "update public.transactions set amount_cents=$1 where id=$2", cents, uuid.UUID(t[3:])
        )
        r = await me("GET", "/transactions")
        assert r["total"] == 1 and r["spend_cents"] == cents
    await bank.conn.execute(
        "update public.transactions set amount_cents=12000 where id=$1", uuid.UUID(t[3:])
    )
    assert "uncategorized" in {i["kind"] for i in await me("GET", "/review")}


async def test_edit_follows_a_pending_purchase(me, bank, outside):
    plaid_script(outside)
    await me("POST", f"/connections/link/{await link(me)}")
    old = (await me("GET", "/transactions"))["items"][0]
    await edit(me, [old["id"]], excluded=True, note="work")
    page = outside.plaid["/transactions/sync"]
    page = page({}) if callable(page) else page
    was = await bank.conn.fetchrow("select * from v2.transactions where user_id=$1", me.id)
    account = await bank.conn.fetchval(
        "select external_id from v2.accounts where user_id=$1", me.id
    )
    new = {"account_id": account, "transaction_id": f"p-{uuid.uuid4()}", "name": "Loblaws",
           "merchant_name": "Loblaws", "amount": 60.0, "iso_currency_code": "CAD",
           "date": str(T), "pending": False, "pending_transaction_id": was["external_id"]}  # fmt: skip
    outside.plaid["/transactions/sync"] = page | {
        "added": [new], "modified": [], "removed": [{"transaction_id": was["external_id"]}],
    }  # fmt: skip
    await me("POST", "/sync")
    (x,) = (await me("GET", "/transactions"))["items"]
    assert (x["cents"], x["note"], x["excluded"]) == (6000, "work", True)


async def test_hand_typed_bill_is_not_charged_twice(me, bank):
    chq, _ = await household(bank, me)
    before = {p["key"]: p["cents"] for p in (await me("GET", "/today"))["headroom"]["parts"]}

    async def add(name, cents, on):
        body = {"name": name, "amount_cents": cents, "every": "monthly", "next_date": str(on)}
        await me("POST", "/bills", 201, json=body)

    await bank.txn(me, chq, ago(2), 90000, "KIDS PLACE", "rent")
    await add("Daycare", 90000, ago(2))  # already paid
    await add("My rent", 150000, T + timedelta(days=5))  # already detected
    after = {p["key"]: p["cents"] for p in (await me("GET", "/today"))["headroom"]["parts"]}
    assert after["bills"] == before["bills"]


async def test_yearly_bill_is_forecast(me, bank):
    acc = await bank.open(me)
    due = T + timedelta(days=3)
    for y in (1, 2):
        await bank.txn(me, acc, add_months(due, -12 * y), 180000, "INSURE CO", "insurance")
    (s,) = (await me("GET", "/bills"))["series"]
    assert s["every"] == "yearly" and s["next_date"] == str(due)


async def test_unnamed_pay_is_asked_about(me, bank):
    acc = await bank.open(me)
    for i in range(9):
        last = await bank.txn(me, acc, ago(4 + 14 * i), -200000, "NORTHWIND PAYROLL")
    salary = str(await bank.cat("salary", "INCOME"))
    t = await me("GET", "/today")
    assert t["likely_pay"]["name"] == "NORTHWIND PAYROLL" and not t["headroom"]["until_is_payday"]
    assert t["likely_pay"]["category_id"] == salary and last
    await edit(me, [t["likely_pay"]["id"]], category_id=salary, remember=True)
    t = await me("GET", "/today")
    assert t["likely_pay"] is None and t["headroom"]["until_is_payday"]


async def test_undo_restores_the_earlier_rule(me, bank):
    acc = await bank.open(me)
    t = await bank.txn(me, acc, ago(1), 100, "CORNER SHOP")
    a, b = str(await bank.cat("groceries")), str(await bank.cat("shopping"))
    await edit(me, [t], category_id=a, remember=True)
    r = await edit(me, [t], category_id=b, remember=True)
    undo = {"rows": r["undo"], "rules": r["remembered"]}
    await me("POST", "/transactions/undo", 204, json=undo)
    assert [x["category"] for x in await me("GET", "/rules")] == ["Groceries"]


async def test_hostile_csv_is_quick_and_refused(me):
    import time

    start = time.perf_counter()
    for cell in ("1e999000", "Infinity", "1e30", "NaN", "9" * 400):
        text = "Date,Description,Amount\n" + f"2026-01-02,x,{cell}\n" * 40
        await me("POST", "/import/preview", 422, json={"text": text})
    big = 'Date,Description,Amount\n2026-01-02,"' + "x" * 200_000 + '",1\n'
    await me("POST", "/import/preview", 422, json={"text": big})
    assert time.perf_counter() - start < 3


async def test_erase_when_the_bank_refuses(me, bank, outside):
    for i in range(3):
        await bank.conn.execute(
            "insert into v2.connections(id,user_id,kind,name,item_id,token_encrypted,status)"
            " values($1,$2,'plaid',$3,$4,$5,'active')",
            uuid.uuid4(), me.id, f"Bank {i}", uuid.uuid4().hex, _token(),
        )  # fmt: skip
    outside.plaid["/item/remove"] = (400, {"error_code": "INTERNAL_SERVER_ERROR"})
    r = await me("POST", "/erase", json={"password": "correct horse"})
    assert r["erased"] and len(r["bank_access_not_revoked"]) == 3


def _token():
    from headroom.security import encrypt

    return encrypt("access-token")


async def test_one_person_cannot_spend_everyones_ai(me, bank, outside):
    acc = await bank.open(me)
    await bank.txn(me, acc, ago(1), 100, "WHO KNOWS")
    outside.llm = "{}"
    for i in range(9):
        await me("POST", "/review/suggest", 200 if i < 8 else 429)
    for i in range(16):
        await me("POST", "/ask", 200 if i < 15 else 402, json={"question": "How much is left?"})
        await me("DELETE", "/ask", 204)


async def test_export_covers_what_the_user_made(me, bank):
    await me("POST", "/categories", 201, json={"name": "Dog care"})
    x = await me("GET", "/export")
    assert x["categories"][0]["name"] == "Dog care"
    assert {"chat", "accounts", "connections", "balance_snapshots", "review_items"} <= set(x)


# --- V1's bank updates ------------------------------------------------------------------
async def test_quiet_account_is_not_stale_after_an_update(me, bank, outside):
    """V1 stamps an account only when it changes; a savings balance may sit for months."""
    chq, _ = await household(bank, me)
    old = datetime.now(UTC) - timedelta(days=60)
    await bank.conn.execute("update accounts set updated_at=$2 where user_id=$1", me.id, old)
    assert (await me("GET", "/today"))["headroom"]["status"] == "stale"
    assert (await me("POST", "/sync"))["ok"] is True
    t = await me("GET", "/today")
    assert t["headroom"]["status"] == "ok" and t["refused_bank"] is None
    assert {c["health"] for c in (await me("GET", "/connections"))["connections"]} == {"ok"}


async def test_refused_bank_update_is_named_until_it_works(me, bank, outside):
    chq, _ = await household(bank, me)
    outside.v1[("POST", "/plaid/sync")] = (500, {"detail": "Internal Server Error"})
    r = (await me("POST", "/sync"))["results"][0]
    assert (r["name"], r["ok"], r["code"]) == ("TD", False, "bank_refused")
    assert (await me("GET", "/today"))["refused_bank"] == "TD"
    assert "connection" in {i["kind"] for i in await me("GET", "/review")}
    # An outage says nothing about the bank, and an update made in V1 clears it.
    outside.v1_down = True
    assert (await me("POST", "/sync"))["results"][0]["code"] == "v1_unavailable"
    outside.v1_down = False
    later = datetime.now(UTC) + timedelta(seconds=5)
    await bank.conn.execute("update accounts set updated_at=$2 where user_id=$1", me.id, later)
    assert (await me("GET", "/today"))["refused_bank"] is None


async def test_reconnect_keeps_the_link_for_v1_and_v2_banks(me, join, bank, outside):
    chq, _ = await household(bank, me)
    back = {"redirect": "headroom://connect?again=1", "mobile": True}
    outside.v1[("POST", "/plaid/link/reconnect")] = {"url": "https://bank.test/x"}
    outside.v1[("POST", "/plaid/sync")] = (500, {"detail": "no"})
    await me("POST", "/sync")
    t = await me("GET", "/today")
    path = f"/connections/{t['refused_bank_id']}/reconnect"
    assert (await me("POST", path, json=back))["url"] == "https://bank.test/x"
    assert outside.calls[-1][3] == {"redirect_uri": back["redirect"], "is_mobile_app": False}
    assert not any("link/exchange" in c[2] for c in outside.calls)
    await me("POST", path, 422, json={"redirect": "https://evil.test/", "mobile": False})
    stranger = await join()
    await stranger("POST", path, 404, json=back)

    plaid_script(outside)
    outside.v1[("POST", "/plaid/sync")] = {"added": 0}
    await me("POST", f"/connections/link/{await link(me)}")
    mine = next(c for c in (await me("GET", "/connections"))["connections"] if c["origin"] == "v2")
    r = await me("POST", f"/connections/{mine['id']}/reconnect", json=back)
    assert r["url"].startswith("https://")
    sent = outside.calls[-1][3]
    assert sent["access_token"] == "at-secret" and "products" not in sent
    # Plaid answers INVALID_FIELD to "mobile app" links without a registered address.
    started = [b for _, _, p, b in outside.calls if p == "/link/token/create"]
    assert len(started) == 2
    assert all(b["hosted_link"]["is_mobile_app"] is False for b in started)
