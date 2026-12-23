# V2 implementation report

"Headroom" is a working name, held in one constant per codebase. I have not checked trademarks.

**The product:** know what you can safely spend, and what you can safely invest. V2 runs beside V1 on the same data. V1's code, schema and data are unchanged.

## What was built

| Area | New in V2 | Improved on V1 | Reused from V1 |
|---|---|---|---|
| **Today** | Safe-to-spend until payday, 90-day cash forecast as a range, bills ahead, spare cash | Refunds reduce spending; USD is converted | Income and transfer rules |
| **Review** | One queue: uncategorized, new bills, price rises, double charges, broken connections. Bulk edits with undo | Suggestions take one AI call, not one per merchant | |
| **Activity** | Splits, notes, exclusions, merchant rules, CSV export | Search and filters | V1 transactions, read-only |
| **Plan** | Category budgets with rollover, goals, bill calendar | 50/30/20 becomes a starting point | |
| **Wealth** | Net-worth history, TFSA/RRSP/FHSA room | Account, cash and contribution-room checks before approving an order; growth assumptions shown; plain-word reasons | Investing engine, risk tools, practice account |
| **Ask** | Answers list the figures used | Any number not in your figures discards the answer | |
| **Accounts** | Several banks, CSV import, connection health, sessions you can end, data export, deletion | Token-reuse detection, sign-in limits | V1 accounts and passwords |
| **Public** | Landing, pricing, privacy, onboarding | | |

**Not carried over:** the auto-trader stays in V1.

## Test results

Run on 2026-12-23 on Windows, against a throwaway Postgres.

| Check | Result |
|---|---|
| V2 API tests on real Postgres | 131 passed |
| V2 API lint and type check | Clean |
| App unit tests, including WCAG contrast of both palettes | 11 passed |
| App lint, type check, production web build | Clean |
| Browser tests: desktop, phone (dark), Firefox, WebKit | 46 passed. Includes axe accessibility checks and the live security policy |
| V1 backend suite, rerun | 539 passed |
| V1 files, and its `public` schema and rows on a private copy | No change |
| Reconciliation: 682 V1 transactions on that copy | All present, amounts equal. 281 are USD, converted by V2. 2 were marked as transfers by hand, which V2 honours |

The browser tests run V1's real code. The broker, bank, market data and AI were mocks.

### Not tested
- Real bank links through Plaid.
- The AI on the live site by a signed-in user. Six questions were tried against the real models with invented figures: no invented numbers. Category suggestions were 14 of 15 right.
- A real broker order. None was placed, and none will be by a test.
- A physical phone.
- The CI workflow on GitHub, because nothing has been pushed.
- Heavy load.

## Independent reviews

Three separate reviewer agents tried to break the finished build. The main problems found, all fixed and covered by tests unless noted:

| Review | Worst findings |
|---|---|
| Security | A tiny CSV could freeze the server; four investing actions succeeded but reported failure; a stolen session could go unnoticed; a lost reply could lead to a second real order |
| Money logic | Some bank files imported purchases as income; pay on the 15th and month-end was read as every two weeks; hand-typed bills were charged twice; yearly bills were missed |
| UX | A failed order was announced as sent; "safe to spend" and "spare cash" looked like separate money; a projection hid its 29% growth assumption |

## Found by the first real use (2026-12-23)

- The phone's bottom tabs did nothing on Android. They were links around a plain `View`, which only works in a browser. `native/` now holds tests that run components as Android does.
- A bank that ends its connection looked like a vague outage. V2 now names the bank and offers **Sign in again**, through a route added to V1 with the owner's approval (`POST /plaid/link/reconnect`, commit 0749cb6). It is V1's only change.
- Accounts whose balance rarely changes were called out of date after a successful update.
- A new account could only import CSV files, because V2 hid **Connect a bank** unless the server had Plaid keys. Each person now adds their own keys, as in V1. They are checked with Plaid, stored encrypted in `v2.plaid_keys` (migration 0003), and can't be swapped for another Plaid account while a bank is connected. Keys saved in V1 can't be read by V2, so they are entered once more.

**Left open:**
- `npm audit` reports 23 advisories in production dependencies. The ones reviewed were mostly in Expo's build tools, which aren't shipped to users. Forced upgrades would break the Expo version set.
- An edit to a *pending* V1 transaction is lost if its amount changes when it posts. V1 doesn't record the link between the two rows. Banks linked in V2 keep the edit.
- V1's own sign-in route has no rate limit, so V2's limit can be bypassed by calling V1 directly.

## Skills and tools

"Used" means it affected the work.

| Repository | Status | What happened |
|---|---|---|
| obra/superpowers | Installed for this project, used | Planning, test-first fixes, verification before claims |
| nextlevelbuilder/ui-ux-pro-max-skill | Installed, used | Source of the palette, form and undo rules, and chart guidance. Its glass effects and handwriting font were rejected as hard to read |
| coreyhaines31/marketingskills | 4 of its skills installed, used | Onboarding, copywriting, pricing and product positioning |
| AgriciDaniel/claude-seo | 1 skill installed, used | Technical SEO. The full plugin was not installed: it hooks every file read |
| wshobson/agents | 2 skills installed, used | API design and PostgreSQL table design |
| upstash/context7 | Used through its command line, no account | Current Expo Router documentation |
| eyaltoledano/claude-task-master | Tried, not used | It crashed on a missing module under this Node version, and would have duplicated existing task tracking |
| hesreallyhim/awesome-claude-code | Browsed | Nothing installed: its security-review and browser-testing entries overlap with what was already in use |
| davila7/claude-code-templates | Browsed | Nothing installed |
| thedotmack/claude-mem | Skipped on purpose | It records every session with analytics on by default. This project handles bank data |

**Agents:** the plan was one agent for the API and one for the app. I built both myself, because they changed together. The security, money-logic and UX reviews were done by separate agents. There was no separate product, SEO or database agent.

## Limits

- **Legal:** personalised buy and sell suggestions may need securities registration in Canada. Get advice before offering this to the public.
- **Suppliers:** Plaid and SnapTrade plans must cover other people's accounts, and the Vercel plan must allow commercial use.
- **Billing:** plan limits are enforced, but there is no checkout. Everyone has the full plan.
- **iPhone:** web only until there is an Apple Developer account.
- **V1 dependency:** sign-in, V1 bank sync and investing need V1 running. The money screens don't.
- **AI allowance:** V2 stops at 30 model calls a day in total, because it shares V1's free quota.

More: [competitive analysis](V2_COMPETITIVE_ANALYSIS.md) · [architecture](ARCHITECTURE.md) · [setup and deployment](SETUP_AND_DEPLOYMENT.md) · [data and rollback](DATA_AND_ROLLBACK.md)
