# V2 competitive analysis

Pages were read on **2026-12-23**. Quotes are from the linked pages. "Not stated" means the page I read does not say, which is **not** the same as "does not exist". Several products very likely have features marked – on pages I did not open. Nothing here comes from using the products: I had no accounts.

## Who was compared

| Product | What it is | Price on the page | Canada |
|---|---|---|---|
| [Monarch](https://monarch.com/pricing) | Budget, net worth, planning | Core US$99.99/yr or $14.99/mo; Plus $199.99/yr; 7-day trial | [Yes](https://monarch.com/canada) |
| [YNAB](https://ynab.com/pricing) | Zero-based budgeting | US$109/yr or $14.99/mo; 34-day trial, no card | "select US, Canadian, UK, and EU Banks" |
| [Copilot Money](https://copilot.money) | Tracking for Apple devices and web | $9/mo billed yearly at $109 (currency not stated) | Not stated |
| [Rocket Money](https://rocketmoney.com) | Subscriptions and bills | Not stated | Not stated |
| [Lunch Money](https://lunchmoney.app/pricing) | Budgeting for power users | $10/mo; yearly $60 to $150, you choose; 30-day trial | Yes, plus CSV and PDF import |
| [Origin](https://useorigin.com) | Budget, investing and AI advisor | Pricing page returned 404 | Not stated |
| [Wealthica](https://wealthica.com/pricing) | Investment aggregation | $50 to $250/yr (currency not stated); 14-day trial | Yes |
| [Passiv](https://passiv.com/pricing) | Portfolio rebalancing | $0 and $99/yr | Yes |
| [Wealthsimple](https://wealthsimple.com/en-ca) | Bank and broker | Account-based | Yes |

Pages I could not read: Monarch's features and Canadian-status help pages, Origin's pricing and a money.ca roundup (404 or 403). Claims that depended on them were dropped.

## What people complain about

Canadian App Store reviews, plus two articles. These are individual reviews, not a survey.

| Problem | Evidence |
|---|---|
| **Canadian bank syncing breaks** | Monarch: "Several of my accounts disconnect on a daily basis." (2025-11-10); "it's absolutely useless when your bank account won't sync!" (CIBC, 2024-09-22); "It says accounts synched but I don't see transactions." (RBC, 2024-11-05). Wealthica: "They stop working every other week." (2025-09-10) |
| **Support doesn't fix it** | Monarch: "Customer Service is practically useless for Canadian customers" (2024-10-06). Wealthica: "Support issues go unresolved." (2025-09-10) |
| **Price, and features moved behind it** | YNAB: "The irony is a monthly subscription for a budgeting app is not in the budget." (2021-10-28). Wealthica: "pretty much 95% of the app is now behind a paywall" (2023-12-11) |

Sources: App Store Canada listings for [Monarch](https://apps.apple.com/ca/app/id1459319842), [YNAB](https://apps.apple.com/ca/app/ynab/id1010865877) and [Wealthica](https://apps.apple.com/ca/app/id1189909042); [Million Dollar Journey on Passiv](https://milliondollarjourney.com/passiv-review.htm); [CPABC's 2026 roundup](https://bccpa.ca/news-events/cpabc-newsroom/2026/january/top-budgeting-apps-for-canadians-in-2026/).

## Feature matrix

✓ stated on a page I read · – not stated · for V2, ✓ means built and tested

| | Monarch | YNAB | Copilot | Rocket | Lunch Money | Origin | Wealthica | Passiv | **V1** | **V2** |
|---|---|---|---|---|---|---|---|---|---|---|
| Budgeting | ✓ | ✓ | ✓ | – | ✓ | ✓ | ✓ | – | 50/30/20 only | ✓ by category, with rollover |
| Recurring bills | – | – | ✓ | ✓ | – | – | – | – | – | ✓ |
| Forecasting | ✓ Plus plan | – | – | – | – | ✓ in menu only | – | – | – | ✓ 90 days, as a range |
| Safe-to-spend to next payday | – | – | – | – | – | – | – | – | – | ✓ |
| Figure withheld when data is old | – | – | – | – | – | – | – | – | – | ✓ |
| CSV import | – | – | – | – | ✓ | – | – | – | – | ✓ |
| Net worth | ✓ | ✓ | ✓ | – | – | – | – | – | – | ✓ |
| Rebalancing or trade plans | – | – | – | – | – | – | via Passiv | ✓ | ✓ | ✓ V1's engine |
| Spare cash linked to a trade plan | – | – | – | – | – | – | – | – | – | ✓ |
| AI assistant | – | MCP link | ✓ | ✓ | "No chatbots here" | ✓ | ✓ top plans | – | ✓ | ✓ shows its figures |

## Gaps and the bet

1. **None of the pages describes a payday-to-payday figure.** V2's lead number answers "what can I spend before I'm paid?"
2. **Everyday money and investing are sold separately in Canada.** Wealthica and Passiv start at the portfolio, and the budget apps stop before it. V2 goes from spare cash to a plan you approve.
3. **Broken syncing is the loudest complaint, and V2 can't fix the banks.** It uses the same kind of aggregator. What it can do is be honest: show the age of every balance, hold back the headline figure when data is old, and accept a CSV.

## Built because of this research

| Evidence | What changed in V2 |
|---|---|
| Accounts silently stop updating | Connection health on every account, problems in Review, safe-to-spend hidden after 14 days without an update |
| No fallback when a bank won't sync | CSV import that detects columns, previews first and never counts a row twice |
| Price complaints | A planned free plan that keeps safe-to-spend, import, export and deletion |
| Four of the eight describe an AI assistant; none of the pages says how figures are checked | Each answer lists its figures; any number that isn't one of them discards the answer |

## Where V2 is weaker

- **Bank coverage is no better than competitors'**, and new links need Plaid production access. This is the biggest risk, because it is what users complain about most.
- No shared household accounts, iPhone store app, receipt scanning, bill negotiation, or transaction import from PDF.
- It cannot match Wealthsimple's direct access to its own accounts, or Monarch's and YNAB's years of polish, support staff and help content.
- Forecasts depend on regular pay. For irregular income V2 falls back to a plain 30-day view.
- No user has tested it. The positioning is reasoned from evidence, not validated.

## Best next opportunities

1. Interview 8 to 10 Canadians with two or more banks: does the safe-to-spend figure match what they expect?
2. Shared households.
3. A second aggregator for the banks that fail most.
4. Irregular-income mode for freelancers.
