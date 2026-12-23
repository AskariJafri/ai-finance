import uuid
from datetime import date, timedelta

from headroom.domain.entries import Cat, Entry

ACC = uuid.UUID(int=1)
CATS = {
    s: Cat(uuid.uuid5(uuid.NAMESPACE_DNS, s), s.title(), s, g, None, b)
    for s, g, b in [
        ("salary", "INCOME", None),
        ("income-other", "INCOME", None),
        ("groceries", "EXPENSE", "needs"),
        ("subscriptions", "EXPENSE", "wants"),
        ("utilities", "EXPENSE", "needs"),
        ("rent", "EXPENSE", "needs"),
        ("uncategorized", "EXPENSE", "wants"),
        ("transfer", "TRANSFER", None),
    ]
}


def E(d, cents, merchant="SHOP", cat="groceries", acct="depository", **kw):
    return Entry(
        key=kw.pop("key", f"v1:{uuid.uuid4()}"),
        part=0,
        account_id=ACC,
        account_type=acct,
        date=d,
        cents=cents,
        native_cents=cents,
        currency="CAD",
        name=merchant,
        merchant=merchant,
        display=merchant.title(),
        category=CATS[cat] if cat else None,
        **kw,
    )


def every(start: date, gap: int, n: int, cents, **kw):
    amounts = cents if isinstance(cents, list) else [cents] * n
    return [E(start + timedelta(days=gap * i), amounts[i], **kw) for i in range(n)]
