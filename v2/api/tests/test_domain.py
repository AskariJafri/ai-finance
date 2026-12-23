from datetime import date, timedelta

import pytest

from headroom.domain.calendar import add_months
from headroom.domain.csv_import import parse
from headroom.domain.entries import Flow, spend_by_slug
from headroom.domain.forecast import (
    Event,
    Everyday,
    everyday,
    headroom,
    project,
    safe_to_invest,
    set_aside,
)
from headroom.domain.pay import manual_plan, plan_pay
from headroom.domain.planning import budget_state, goal_state, monthly_spend
from headroom.domain.recurring import apply_decisions, covers, detect, upcoming
from headroom.services.ask import Reply, grounded
from tests.factories import CATS, E, every

T = date(2026, 6, 20)


# --- flows -----------------------------------------------------------------
@pytest.mark.parametrize(
    "entry,flow",
    [
        (E(T, 500), Flow.SPEND),
        (E(T, 500, acct="credit"), Flow.SPEND),
        (E(T, 500, cat=None), Flow.SPEND),
        (E(T, -500, cat="salary"), Flow.PAY),
        (E(T, -500, cat=None), Flow.OTHER_INCOME),
        (E(T, -500, cat=None, acct="credit"), Flow.NONE),  # unexplained card credit
        (E(T, -500, cat="groceries", acct="credit"), Flow.REFUND),
        (E(T, -500, cat=None, acct="credit", refund=True), Flow.REFUND),
        (E(T, 500, is_transfer=True), Flow.NONE),
        (E(T, 500, cat="transfer"), Flow.NONE),
        (E(T, 500, excluded=True), Flow.NONE),
    ],
)
def test_flow(entry, flow):
    assert entry.flow is flow


def test_refund_reduces_its_category():
    assert spend_by_slug([E(T, 5000), E(T, -2000)]) == {"groceries": 3000}


# --- recurring -------------------------------------------------------------
def monthly(start, n, cents, **kw):
    amounts = cents if isinstance(cents, list) else [cents] * n
    return [E(add_months(start, i), amounts[i], **kw) for i in range(n)]


def test_monthly_subscription_and_next_date():
    rows = monthly(date(2026, 2, 28), 4, 1699, merchant="NETFLIX", cat="subscriptions")
    (s,) = detect(rows, date(2026, 6, 1))
    assert (s.every, s.amount_cents, s.next_date) == ("monthly", 1699, date(2026, 6, 28))
    assert s.previous_cents is None


def test_price_rise_is_reported():
    rows = monthly(date(2026, 1, 5), 5, [1699] * 4 + [2099], merchant="NETFLIX")
    (s,) = detect(rows, date(2026, 5, 20))
    assert (s.amount_cents, s.previous_cents) == (2099, 1699)


def test_variable_utility_counts_but_weekly_groceries_do_not():
    hydro = monthly(
        date(2026, 1, 9), 5, [9000, 11000, 8000, 10500, 9500], merchant="HYDRO", cat="utilities"
    )
    food = every(date(2026, 4, 4), 7, 10, [8000, 12000, 9100, 7000, 14000] * 2, merchant="LOBLAWS")
    assert [s.name for s in detect(hydro + food, date(2026, 5, 20))] == ["Hydro"]


def test_two_subscriptions_from_one_merchant():
    a = monthly(date(2026, 1, 3), 5, 399, merchant="APPLE", cat="subscriptions")
    b = monthly(date(2026, 1, 18), 5, 1499, merchant="APPLE", cat="subscriptions")
    assert [s.amount_cents for s in detect(a + b, date(2026, 5, 25))] == [399, 1499]


def test_cancelled_series_drops_out():
    rows = monthly(date(2026, 1, 5), 4, 1000, merchant="GYM")
    assert detect(rows, date(2026, 5, 10)) != []
    assert detect(rows, date(2026, 6, 5)) == []


def test_transfers_and_pending_never_become_bills():
    rows = monthly(date(2026, 1, 5), 5, 9900, merchant="X", is_transfer=True)
    rows += monthly(date(2026, 1, 5), 5, 9900, merchant="Y", pending=True)
    assert detect(rows, date(2026, 5, 20)) == []


def test_late_bill_is_due_now_and_31st_does_not_decay():
    rows = monthly(date(2026, 1, 5), 5, 1000, merchant="GYM")
    (s,) = detect(rows, date(2026, 6, 8))
    assert upcoming(s, date(2026, 6, 8), date(2026, 7, 10)) == [date(2026, 6, 8), date(2026, 7, 5)]
    rent = [
        E(d, 150000, merchant="RENT", cat="rent")
        for d in (date(2026, 1, 31), date(2026, 2, 28), date(2026, 3, 31), date(2026, 4, 30))
    ]
    (r,) = detect(rent, date(2026, 5, 2))
    assert upcoming(r, date(2026, 5, 2), date(2026, 7, 31))[-1].day >= 30


# --- pay -------------------------------------------------------------------
def pays(dates, cents=-200000):
    return [E(d, cents, merchant="ACME", cat="salary") for d in dates]


def test_biweekly_pay():
    ds = [date(2026, 3, 13) + timedelta(days=14 * i) for i in range(8)]
    p = plan_pay(pays(ds), T, 60)
    assert (p.cadence, p.amount_cents, p.dates[0]) == ("biweekly", 200000, date(2026, 7, 3))


def test_semimonthly_pay():
    ds = [date(2026, m, d) for m in range(1, 7) for d in (1, 15)]
    p = plan_pay(pays(ds), T, 60)
    assert p.cadence == "semimonthly"
    assert p.dates[:3] == (date(2026, 7, 1), date(2026, 7, 15), date(2026, 8, 1))


def test_monthly_pay_and_payday_today_is_not_future():
    ds = [date(2026, m, 20) for m in range(1, 7)]
    assert plan_pay(pays(ds), T, 60).dates[0] == date(2026, 7, 20)


def test_stopped_or_unclear_pay_is_none():
    ds = [date(2026, 1, 2) + timedelta(days=14 * i) for i in range(6)]
    assert plan_pay(pays(ds), T, 60) is None
    assert plan_pay(pays([date(2026, 5, 1), date(2026, 6, 1)]), T, 60) is None


def test_manual_payday_rolls_forward():
    p = manual_plan(date(2026, 6, 1), 14, 1, T, 30)
    assert p.dates == (date(2026, 6, 29), date(2026, 7, 13))


# --- headroom and forecast ---------------------------------------------------
def hr(**kw):
    base = dict(
        cash=300000,
        card_debt=50000,
        events=[],
        buffer=20000,
        today=T,
        payday=T + timedelta(days=10),
        history_days=90,
        data_age_days=0,
    )
    return headroom(**base | kw)


def test_headroom_adds_up():
    ev = [
        Event(T + timedelta(days=3), -100000, "Rent", "bill"),
        Event(T + timedelta(days=4), -10000, "Trip", "goal"),
        Event(T + timedelta(days=10), -99999, "Due on payday", "bill"),
        Event(T + timedelta(days=10), 200000, "Pay", "pay"),
    ]
    h = hr(events=ev)
    assert h.cents == 300000 - 50000 - 100000 - 10000 - 20000 == sum(v for _, v in h.parts)
    assert h.per_day_cents == 12000 and h.status == "ok"


def test_negative_headroom_is_shown_not_hidden():
    h = hr(cash=0)
    assert h.cents == -70000 and h.per_day_cents == 0


@pytest.mark.parametrize(
    "kw,status",
    [
        ({"data_age_days": 30}, "stale"),
        ({"history_days": 10}, "short_history"),
        ({"data_age_days": None}, "no_accounts"),
    ],
)
def test_headroom_says_when_it_cannot_be_trusted(kw, status):
    assert hr(**kw).status == status


def test_everyday_ignores_bills_and_caps_outliers():
    rows = [E(T - timedelta(days=i), 2000) for i in range(1, 91)]
    rows += [
        E(T - timedelta(days=5), 500000, merchant="SOFA"),
        E(T - timedelta(days=6), 150000, merchant="RENT", cat="rent"),
    ]
    d = everyday(rows, lambda e: e.merchant == "RENT", T)
    assert d.mean_cents == 2000 and d.history_days == 90
    assert everyday([], lambda e: False, T).history_days == 0


def test_projection_and_safe_to_invest():
    day = Everyday(1000, 500, 90)
    pts = project(100000, [Event(T + timedelta(days=5), 50000, "Pay", "pay")], day, T, 60)
    assert pts[0].mid == pts[0].low == 100000
    assert pts[5].mid == 100000 + 50000 - 5000
    assert pts[60].low < pts[60].mid < pts[60].high
    assert safe_to_invest(pts, 20000) == max(0, min(p.low for p in pts) - 20000)
    assert safe_to_invest(pts, 10**9) == 0


# --- planning ----------------------------------------------------------------
def test_rollover_carries_both_ways():
    rows = [E(date(2026, 4, 3), 30000), E(date(2026, 5, 3), 60000), E(date(2026, 6, 3), 10000)]
    cid = str(CATS["groceries"].id)
    spend = monthly_spend(rows)
    s = budget_state(50000, True, date(2026, 4, 1), date(2026, 6, 1), cid, spend)
    assert (s.carried_cents, s.left_cents) == (10000, 50000)
    s = budget_state(50000, False, date(2026, 4, 1), date(2026, 6, 1), cid, spend)
    assert (s.carried_cents, s.left_cents) == (0, 40000)


def test_goal_math():
    g = goal_state(100000, 40000, 10000, date(2026, 12, 1), T)
    assert g.needed_monthly_cents == 10000 and g.on_track and g.finish == date(2026, 12, 1)
    assert goal_state(100, 100, 0, None, T).done
    assert goal_state(100, 0, 0, None, T).finish is None
    assert goal_state(100, 0, 50, date(2026, 1, 1), T).on_track is False


def test_monthly_payday_stays_on_its_day():
    from headroom.domain.pay import manual_plan

    plan = manual_plan(date(2026, 1, 31), 30, 0, date(2026, 2, 1), 90)
    assert plan and plan.dates == (date(2026, 2, 28), date(2026, 3, 31), date(2026, 4, 30))


# --- found by the independent reviews ----------------------------------------
@pytest.mark.parametrize(
    "text,cents",
    [
        ("11/25/2026,LOBLAWS,82.10,,917.90\n11/26/2026,TIMS,4.10,,913.80\n", [8210, 410]),
        ('2026-11-25,"LOBLAWS",82.10,\n', [8210]),
        ("2026-11-25,PAY,,200.00,900.00\n", [-20000]),
        ("2026-11-25,IGA,82.10,0.00\n2026-11-26,PAY,0.00,200.00\n", [8210, -20000]),
        ("2026-11-25,LOBLAWS,82.10\n", [8210]),
        ("2026-11-25,LOBLAWS,-82.10,900.00\n", [8210]),
        ("Date;Description;Amount\n2026-11-25;LOBLAWS;-82,10\n", [8210]),
        ("Date;Description;Amount\n2026-11-25;LOYER;-1.234,56\n", [123456]),
        ('Date,Description,Amount\n2026-11-25,RENT,"-1,234.56"\n', [123456]),
        ("2026-11-25,1234,CHQ,-82.10,900\n", [8210]),
        ("2026-11-25,CHQ,1234,-82.10,900\n", [8210]),
        ("2026-11-25,INFINITY,-5.00\n", [500]),
    ],
)
def test_csv_layouts(text, cents):
    assert [r.cents for r in parse(text).rows] == cents


def test_fifteenth_and_month_end_is_not_biweekly():
    ds = [date(2026, 10, 15), date(2026, 10, 30), date(2026, 11, 13), date(2026, 11, 30),
          date(2026, 12, 15)]  # fmt: skip
    p = plan_pay(pays(ds), date(2026, 12, 16), 40)
    assert p.cadence == "semimonthly"
    assert p.dates[:3] == (date(2026, 12, 31), date(2027, 1, 15))


def test_early_monthly_pay_is_not_expected_twice():
    ds = [date(2026, 7, 1), date(2026, 7, 31), date(2026, 9, 1), date(2026, 10, 1),
          date(2026, 10, 30)]  # fmt: skip
    p = plan_pay(pays(ds), date(2026, 10, 30), 40)
    assert p.cadence == "monthly" and p.dates[0] == date(2026, 12, 1)


def test_payday_that_has_not_landed_counts_as_today():
    ds = [T - timedelta(days=14 * i) for i in range(6, 0, -1)]
    assert plan_pay(pays(ds), T, 30).dates[0] == T
    assert plan_pay(pays([*ds, T]), T, 30).dates[0] == T + timedelta(days=14)
    late = T + timedelta(days=5)  # five days on, it is no longer just late
    assert plan_pay(pays(ds), late, 30).dates[0] == T + timedelta(days=14)
    assert manual_plan(T, 14, 1, T, 30, []).dates[0] == T
    assert manual_plan(T, 14, 1, T, 30, [T]).dates[0] == T + timedelta(days=14)


def test_twice_a_month_set_by_hand():
    p = manual_plan(date(2026, 1, 15), 15, 1, date(2026, 1, 16), 50)
    assert p.dates == (date(2026, 1, 31), date(2026, 2, 15), date(2026, 2, 28))
    p = manual_plan(date(2026, 1, 1), 15, 1, date(2026, 1, 2), 40)
    assert p.dates == (date(2026, 1, 15), date(2026, 2, 1))


def test_one_subscription_does_not_hide_a_shop():
    rows = [E(T - timedelta(days=i), 3000 + 137 * i, merchant="AMAZON", cat="groceries")
            for i in range(1, 90, 4)]  # fmt: skip
    prime = [E(add_months(T, -i), 999, merchant="AMAZON", cat="subscriptions") for i in range(1, 6)]
    found = detect(rows + prime, T)
    assert [s.amount_cents for s in found] == [999]
    is_bill = covers(found)
    assert is_bill(prime[0]) and not is_bill(rows[0])
    assert everyday(rows + prime, is_bill, T).mean_cents > 0


def test_hidden_bill_stays_hidden_when_its_price_drifts():
    def sub(day, cents):
        return [E(add_months(day, -i), cents, merchant="APPLE", cat="subscriptions")
                for i in range(1, 6)]  # fmt: skip

    found = detect(sub(T, 1381) + sub(T - timedelta(days=9), 399), T)
    left = apply_decisions(found, {"APPLE#1388"}, set(), [])
    assert [s.amount_cents for s in left] == [399]


def test_rent_paid_early_once_is_still_rent():
    rows = [E(d, 180000, merchant="RENT", cat="rent")
            for d in (date(2026, 3, 1), date(2026, 4, 1), date(2026, 4, 24))]  # fmt: skip
    assert detect(rows, date(2026, 5, 2))


def test_goal_stops_at_its_target():
    ev = set_aside(50000, 1000, T, 60)
    assert -sum(e.cents for e in ev) == 1000
    assert -sum(e.cents for e in set_aside(30000, 10**9, T, 30)) == round(30000 * 30 / 30.4375)


FACTS = [
    {"id": "f0", "label": "Headroom until next payday", "value": "-$500.00"},
    {"id": "f1", "label": "Headroom ends on", "value": "December 5, 2026"},
]


@pytest.mark.parametrize(
    "answer,ok",
    [
        ("You are at -$500 until December 5.", True),
        ("You have $500.00 left.", False),
        ("You can safely spend $5k.", False),
        ("You have $5 million.", False),
        ("Spend five thousand dollars.", False),
        ("Spend 5 dollars.", False),
        ("I can't tell from your figures.", True),
    ],
)
def test_only_true_figures_pass(answer, ok):
    assert grounded(Reply(answer=answer, facts=["f0"]), FACTS, "How am I doing?") is ok
    if ok and "$" in answer:
        assert not grounded(Reply(answer=answer, facts=[]), FACTS, "How am I doing?")
