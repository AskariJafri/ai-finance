"""Read a bank's CSV export. Guesses the columns, and always shows the guess."""

from __future__ import annotations

import csv
import io
import re
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal

MAX_ROWS = 5000
MAX_CHARS = 2_000_000
FORMATS = ("%Y-%m-%d", "%Y/%m/%d", "%m/%d/%Y", "%d/%m/%Y", "%d-%m-%Y", "%b %d, %Y",
           "%d %b %Y", "%d-%b-%Y", "%Y%m%d")  # fmt: skip
HEADERS = {
    "date": ("transaction date", "date posted", "posted date", "date", "posting date"),
    "name": ("description 1", "description", "payee", "merchant", "details", "name", "memo"),
    "amount": ("cad$", "amount", "amount (cad)", "transaction amount"),
    "debit": ("debit", "withdrawals", "withdrawal", "debits", "money out"),
    "credit": ("credit", "deposits", "deposit", "credits", "money in"),
}


@dataclass(frozen=True)
class Parsed:
    date: date
    name: str
    cents: int  # + out, - in


@dataclass(frozen=True)
class Result:
    rows: list[Parsed]
    skipped: int
    columns: dict[str, str]
    #: True when day and month could be swapped and nothing settles it.
    ambiguous_dates: bool


# Bounded on purpose: "1e999000" is a number to Decimal, and a frozen server to us.
_AMOUNT = re.compile(r"\(?[-+]?(?:[0-9]{1,12}(?:\.[0-9]{0,8})?|\.[0-9]{1,8})\)?-?")


def money(value: str) -> int | None:
    s = re.sub(r"[$\s]", "", value[:60]).replace("\u2212", "-")
    if re.search(r",[0-9]{2}\)?-?$", s) and s.count(",") == 1:
        s = s.replace(".", "").replace(",", ".")  # 1.234,56
    s = s.replace(",", "")
    if not _AMOUNT.fullmatch(s):
        return None
    negative = s.startswith("(") and s.endswith(")")
    if s.endswith("-"):
        s, negative = s[:-1], True
    cents = int((Decimal(s.strip("()")) * 100).to_integral_value())
    return -cents if negative else cents


def _date(value: str, fmt: str) -> date | None:
    try:
        return datetime.strptime(value.strip(), fmt).date()  # noqa: DTZ007
    except ValueError:
        return None


def _pick_format(values: list[str]) -> tuple[str | None, bool]:
    fits = [f for f in FORMATS if values and all(_date(v, f) for v in values)]
    swap = "%m/%d/%Y" in fits and "%d/%m/%Y" in fits
    same = all(_date(v, "%m/%d/%Y") == _date(v, "%d/%m/%Y") for v in values) if swap else True
    return (fits[0] if fits else None), swap and not same


def _by_header(header: list[str]) -> dict[str, int]:
    names = [h.strip().lower() for h in header]
    out = {}
    for field, options in HEADERS.items():
        for option in options:
            if option in names:
                out[field] = names.index(option)
                break
    return out


def _by_shape(rows: list[list[str]]) -> dict[str, int]:
    """TD and CIBC export no header: date, description, debit, credit[, balance]."""
    width = min(len(r) for r in rows)
    dates = [i for i in range(width) if _pick_format([r[i] for r in rows])[0]]
    if not dates:
        return {}
    rest = [i for i in range(width) if i not in dates]
    numeric = [
        i
        for i in rest
        if any(r[i].strip() for r in rows)
        and all(not r[i].strip() or money(r[i]) is not None for r in rows)
    ]
    words = [i for i in rest if i not in numeric and any(re.search("[A-Za-z]", r[i]) for r in rows)]
    if not words or not numeric:
        return {}
    out = {"date": dates[0], "name": words[0]}

    # A cheque or reference number is not an amount.
    def cents(i: int) -> bool:
        return any(re.search(r"[.,][0-9]{2}\)?-?\s*$", r[i]) for r in rows)

    def signed(i: int) -> bool:
        return any((money(r[i]) or 0) < 0 for r in rows)

    real = [i for i in numeric if cents(i)]
    if len(real) >= 2 or any(signed(i) for i in real):
        numeric = real
    elif real:
        numeric = [i for i in numeric if i in real or i > words[0]]

    first = numeric[0]
    if not signed(first):
        blank = {i for i in rest if all(not r[i].strip() for r in rows)}
        pair = next((i for i in numeric[1:] if i == first + 1), None)
        if (
            pair
            and not signed(pair)
            and all(not (money(r[first]) and money(r[pair])) for r in rows)
        ):
            return out | {"debit": first, "credit": pair}
        # Only purchases, or only deposits: the other column is there but empty.
        if first + 1 in blank:
            return out | {"debit": first}
        if first - 1 in blank:
            return out | {"credit": first}
    return out | {"amount": first}


def parse(text: str, *, spending_is_negative: bool = True, day_first: bool = False) -> Result:
    if len(text) > MAX_CHARS:
        raise ValueError("That file is too large. Export a shorter date range.")
    text = text.lstrip("\ufeff")
    try:
        dialect: type[csv.Dialect] = csv.Sniffer().sniff(text[:4000], delimiters=",;\t")
    except csv.Error:
        dialect = csv.excel
    try:
        table = [r for r in csv.reader(io.StringIO(text), dialect) if any(c.strip() for c in r)]
    except csv.Error as exc:
        raise ValueError("That file could not be read as a CSV.") from exc
    if not table:
        raise ValueError("That file has no rows.")
    if len(table) > MAX_ROWS:
        raise ValueError(f"That file has more than {MAX_ROWS} rows. Export a shorter range.")

    cols, header_at = {}, -1
    for i, row in enumerate(table[:15]):
        cols = _by_header(row)
        if "date" in cols and "name" in cols and ({"amount", "debit", "credit"} & cols.keys()):
            header_at = i
            break
    header = table[header_at] if header_at >= 0 else []
    body = table[header_at + 1 :]
    if header_at < 0:
        cols = _by_shape(body)
    if "date" not in cols or "name" not in cols:
        raise ValueError("Could not find date, description and amount columns.")

    need = max(cols.values())
    usable = [r for r in body if len(r) > need]
    fmt, ambiguous = _pick_format([r[cols["date"]] for r in usable])
    if fmt is None:
        # A footer or total row should not sink the file.
        good = [r for r in usable if any(_date(r[cols["date"]], f) for f in FORMATS)]
        fmt, ambiguous = _pick_format([r[cols["date"]] for r in good])
    if fmt is None:
        raise ValueError("Could not read the dates in that file.")
    if ambiguous and day_first:
        fmt = "%d/%m/%Y"

    if header_at < 0 and "amount" in cols:
        # No header and nothing negative: far more likely purchases than pay.
        # The switch on the import screen still reverses it.
        if all((money(r[cols["amount"]]) or 0) >= 0 for r in usable):
            spending_is_negative = not spending_is_negative

    rows: list[Parsed] = []
    for r in usable:
        on, name = _date(r[cols["date"]], fmt), r[cols["name"]].strip()
        if "amount" in cols:
            value = money(r[cols["amount"]])
            cents = None if value is None else (-value if spending_is_negative else value)
        else:
            out = money(r[cols["debit"]]) if "debit" in cols else None
            into = money(r[cols["credit"]]) if "credit" in cols else None
            cents = abs(out) if out else (-abs(into) if into else None)
        if on and name and cents:
            rows.append(Parsed(on, name[:400], cents))
    if not rows:
        raise ValueError("No transactions could be read from that file.")
    label = {k: (header[v].strip() if header else f"Column {v + 1}") for k, v in cols.items()}
    return Result(rows, len(body) - len(rows), label, ambiguous)
