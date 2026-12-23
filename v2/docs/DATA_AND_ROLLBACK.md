# V2 data and rollback

## Nothing is migrated

V2 reads V1's transactions where they are. The first migration only creates schema `v2` and its tables; no V1 table, row, index or type changes.

| Data | Where it lives | Seen in V1? |
|---|---|---|
| V1 accounts, transactions, categories | `public` | Yes |
| Category changes, notes, splits, exclusions made in V2 | `v2.overlays`, `v2.rules` | No |
| Budgets, goals, bills, contribution room, questions | `v2` | No |
| Banks linked or files imported in V2 | `v2` | No |
| Holdings, cash, targets, orders changed in V2 | `public`, written by V1 | **Yes** |

## Roll back

1. Remove or pause the two V2 Vercel projects. V1 is unaffected.
2. Banks linked in V2: remove them first (Settings, or the user deleting their data), so Plaid access ends.
3. To delete V2's data for good, as the database owner:

```sql
DROP SCHEMA v2 CASCADE;
DROP OWNED BY v2_app;
DROP ROLE v2_app;
```

This permanently deletes everything in the `v2` rows above. It does not touch `public`. Trades and holdings changed through V2 are V1 data and stay.

## Changing V1 later

V2 reads the columns listed in `v2/api/headroom/v1_tables.py`. If a V1 migration renames or drops one, V2's `/health` turns red and names nothing private; update that file first. V1 migrations are otherwise free to run.
