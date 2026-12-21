# Product

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

One Expo / React Native codebase ships to iOS, Android, and the web (Vercel). Each OS gets its own platform conventions: tab bar and navigation stack, swipe-back and system Back, safe areas.

## Users

One person in Canada managing their own money in CAD. They check in on a phone a few times a week, in short sessions, usually at home in the evening. Each visit has one of three jobs:
- Am I on track this month?
- What needs sorting (uncategorised transactions, budgets running hot)?
- Should I change anything in my portfolio?

## Product Purpose

Personal finance plus AI-assisted investing in one app:
- Bank transactions come in via Plaid and are categorised automatically, with a monthly budget (50/30/20) and reports.
- Investment holdings are mirrored from Wealthsimple via SnapTrade, or entered by hand.
- AI answers "What should I do?" with a TRIM, HOLD or ADD verdict per holding, and builds buy plans for new cash.

Success means the user knows their position in seconds and acts on what matters, without wading through tools.

## Positioning

Budgeting and investing in one place, where the AI suggests and the person decides. Trades are only ever recommended. A live order needs explicit approval, every time.

## Capabilities and Constraints

- Tabs: Home, Activity, Invest, Ask. Settings is reached from Home.
- Invest tools: Holdings, Watchlist, Risk, Projections, Stress test, Backtest, Rebalance, AI committee, Auto-trader, Invest cash, and a Practice (paper) account.
- AI runs on a hosted LLM with free-tier quotas. Slow AI work runs in the background, and progress has to survive leaving the screen.
- Practice trading uses simulated money and must never be mistaken for real trading.
- CAD throughout. USD holdings are converted, and the rate is shown.

## Product Principles

1. Show where you stand first. Tools come one tap later.
2. The AI suggests and the person decides. AI output is always labelled, gives its reason, and never acts on its own.
3. No urgency theatre: no countdowns, streaks or alarm colours around money decisions.
4. Every empty, error or stale state says what happened and what to do next.

## Accessibility & Inclusion

- WCAG AA contrast in light and dark.
- Text follows the system text size.
- Touch targets are at least 44 pt (iOS) and 48 dp (Android).
- Colour is never the only signal: gains and losses carry a sign and an arrow.
- Respect Reduce Motion.
