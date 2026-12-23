from datetime import date, timedelta

import pytest

from headroom.domain.calendar import add_months
from headroom.domain.entries import Flow, spend_by_slug
from headroom.domain.forecast import Event, Everyday, everyday, headroom, project, safe_to_invest
from headroom.domain.pay import manual_plan, plan_pay
from headroom.domain.planning import budget_state, goal_state, monthly_spend
from headroom.domain.recurring import detect, upcoming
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
    d = everyday(rows, {"RENT"}, T)
    assert d.mean_cents == 2000 and d.history_days == 90
    assert everyday([], set(), T).history_days == 0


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
