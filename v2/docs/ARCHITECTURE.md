# V2 architecture

```
v2/app (Expo Router: static web + Android) ──► v2/api (FastAPI) ──► Postgres: schema v2 (read/write)
                                                    │                          public (read selected columns)
                                                    ├──► V1 API: sign-in, V1 bank sync, investing
                                                    ├──► Plaid (V2's own keys, optional)
                                                    └──► AI provider (optional)
```

## Rules that keep V1 safe

1. The API connects as `v2_app`. It can read listed columns of V1's tables, but not password hashes or bank tokens, and can write only in `v2`. `tests/test_api.py` proves the refusals.
2. No foreign keys or views point from `v2` to `public`, so V2 can't block a V1 migration or delete.
3. V1 stays the only writer of its own tables. Bank sync, holdings and orders go through V1's API.
4. `services/investing.py` lists every V1 route V2 may call. V1's bank link-exchange (it deletes the earlier bank) and auto-trader are left out. A test checks the list against V1's source.
5. `/health` fails when a V1 column that V2 reads disappears.

## Money rules

- Integer cents; positive is money out. V1's investing engine uses dollars, converted only where displayed.
- `services/ledger.py` is the only place that merges V1 rows, V2 rows, edits, splits, refunds and currency. Every total comes from it.
- Edits to V1 transactions are stored as overlays, matched by Plaid ID, then by fingerprint if V1 re-imports the row.
- Headroom = cash − card balances − bills due before payday − goal set-asides − buffer. It is hidden when data is over 14 days old.
- The forecast adds everyday spending as a range from recent history. "Safe to invest" uses the low end of the full forecast.
- USD converts at the latest cached rate. If there is none, the account is left out and named on screen.

## Sessions

V1 checks the password. V2 issues a 15-minute access token and a numbered, signed refresh token that changes on each use. An older number turning up means someone has a copy, so the session ends. Sessions last 30 days without use and 180 days at most. An account disabled in V1 is closed in V2 at once. V1's tokens are stored encrypted. Rate limits live in Postgres, because serverless instances share no memory.

On the web, the refresh token is in `localStorage`: the app and API are on different sites, so a cookie would be blocked as third-party. The page's security policy allows only its own scripts, by hash. Putting both under one custom domain would allow an HttpOnly cookie, and is worth doing before a public launch.

## Orders

An approval is recorded before it is sent and is sent at most once. If V1's reply is lost, the order is marked `unknown` and can only be sent again after the person confirms they checked their broker.

## AI

One JSON answer, checked against a schema, with every number checked against the supplied facts. A failure at any step falls back to the computed figures. There is a global daily cap, because V1 and V2 share a free quota, and use is logged in `v2.ai_usage`.

## Decisions

| Choice | Instead of | Why |
|---|---|---|
| Shared database, separate schema | Copying V1's data | No drift, nothing to migrate, rollback is one command |
| FastAPI | A new stack | V1's tested money rules could be reused |
| Expo Router, static web | Next.js plus React Native | One codebase for web and Android, with real HTML for public pages |
| Hand-made SVG charts | A chart library | One small component with keyboard and table access |
| Gateway to V1 for investing | Porting the engine | Two copies of trading rules would drift apart |
