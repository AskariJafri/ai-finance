export type Plan = { name: string; bank_links: number; goals: number; budgets: number; asks_per_day: number; forecast_days: number; investing_plans: boolean };
export type Me = { email: string; full_name: string | null; buffer_cents: number; next_payday: string | null; pay_every_days: number | null; count_card_debt: boolean; onboarded: boolean; plan: Plan; v1_connected: boolean };
export type Status = "ok" | "short_history" | "stale" | "no_accounts";
export type Point = { date: string; mid: number; low: number; high: number };
export type Today = {
  date: string; data_age_days: number | null; history_days: number; safe_to_invest_cents: number; everyday_cents: number;
  headroom: { status: Status; cents: number; until: string; until_is_payday: boolean; per_day_cents: number; days: number; parts: { key: "cash" | "cards" | "bills" | "goals" | "buffer"; cents: number }[] };
  forecast: Point[]; events: { date: string; cents: number; label: string; kind: string }[];
  next_bills: { date: string; cents: number; label: string }[];
  month: { spend_cents: number; income_cents: number; last_month_same_point_cents: number };
  refused_bank: string | null; refused_bank_id: string | null;
  likely_pay: { id: string; name: string; cents: number; category_id: string } | null;
  review_count: number; unconverted: string[]; has_accounts: boolean;
};
export type Item = {
  key: string; merchant?: string; kind: "connection" | "low_balance" | "price_change" | "new_bill" | "duplicate" | "uncategorized"; title: string;
  cents?: number; previous_cents?: number; every?: string; date?: string; count?: number; txn_ids?: string[]; series_key?: string;
  connection_id?: string; health?: Health; origin?: "v1" | "v2"; updated_at?: string | null;
};
export type Category = { id: string; name: string; slug: string; group: "expense" | "income" | "transfer"; color: string | null; bucket: string | null };
export type Txn = {
  id: string; part: number; date: string; name: string; display: string; merchant: string; cents: number; native_cents: number; currency: string;
  account: string | null; account_id: string; category: { id: string; name: string; slug: string } | null; flow: string; pending: boolean; excluded: boolean; note: string | null; edited: boolean;
};
export type TxnPage = { items: Txn[]; total: number; spend_cents: number; income_cents: number; accounts: { id: string; name: string; mask: string | null }[] };
export type EditResult = { changed: number; undo: Record<string, unknown>[]; remembered: { pattern: string; category_id: string | null }[] };
export type Budget = { id: string; category_id: string; name: string; amount_cents: number; rollover: boolean; carried_cents: number; available_cents: number; spent_cents: number; left_cents: number };
export type Budgets = { month: string; elapsed: number; budgets: Budget[]; unbudgeted_cents: number };
export type Goal = { id: string; name: string; target_cents: number; saved_cents: number; monthly_cents: number; target_date: string | null; done: boolean; remaining_cents: number; finish: string | null; needed_monthly_cents: number | null; on_track: boolean | null };
export type Series = { key: string; name: string; every: string; cents: number; next_date: string; last_date: string | null; seen: number; previous_cents: number | null; status: string; monthly_cents: number };
export type Bills = { series: Series[]; monthly_cents: number; calendar: { date: string; cents: number; label: string }[]; paydays: string[]; dismissed: string[] };
export type Health = "ok" | "stale" | "needs_login" | "error";
export type PlaidKeys = { client_id_end: string; env: "sandbox" | "production" };
export type ConnectionList = { connections: Connection[]; can_link: boolean; plaid_keys?: PlaidKeys | null };
export type Connection = { id: string; origin: "v1" | "v2"; kind: "plaid" | "manual"; name: string; health: Health; updated_at: string | null; accounts: { id: string; name: string; mask: string | null; type: string; currency: string; native_cents: number; cents: number }[] };
export type NetWorth = { cash_cents: number; debt_cents: number; invested_cents: number | null; net_cents: number; complete: boolean; unconverted: string[]; history: { date: string; cents: number }[] };
export type Room = { plan: "TFSA" | "RRSP" | "FHSA"; room_cents: number; as_of: string; contributed_cents: number; left_cents: number; outdated: boolean };
export type MonthRow = { month: string; spend_cents: number; income_cents: number; categories: { id: string | null; name: string; cents: number }[] };
export type Message = { id: string; role: "user" | "assistant"; content: string; source: "ai" | "computed" | null; facts: { label: string; value: string }[] };

// --- V1's investing engine: amounts are CAD dollars, not cents.
export type Position = { symbol: string; name: string | null; qty: number; currency: string; is_synced: boolean; price: number; price_date: string; avg_cost: number; market_value: number; unrealized_pl: number; unrealized_pl_pct: number; day_pl: number | null; day_change_pct: number | null; weight: number };
export type Portfolio = { connected: boolean; prices_as_of: string | null; account: { equity: number; cash: number; invested: number; unrealized_pl: number; unrealized_pl_pct: number; day_pl: number | null; day_pl_pct: number | null } | null; positions: Position[]; stale_symbols: string[]; disclaimer: string };
export type Holding = { id: string; symbol: string; name: string | null; qty: number; avg_cost: number; currency: string; is_synced: boolean };
export type Order = { id: string; kind: string; symbol: string; side: "buy" | "sell"; qty: number | null; notional: number | null; est_value: number; reason: string; status: string; created_at: string; broker_order_id: string | null; status_detail: string | null };
export type Broker = { id: string; account_name: string | null; institution_name: string | null; number_masked: string | null; cash: number; total_value: number; currency: string; trading_enabled: boolean; status: string; last_synced_at: string | null };
export type DeployPlan = { amount: number; sizing: "shares" | "dollars"; picks: { symbol: string; name: string | null; qty: number; price: number; est_value: number; weight: number; confidence: number; rationale: string }[]; passed: { symbol: string; action: string; reason: string }[]; invested: number; cash_remaining: number; considered: number; source: string; note: string; disclaimer: string };
export type Action = { symbol: string; name: string | null; side: "buy" | "sell"; action: "EXIT" | "TRIM" | "ADD" | "NEW"; amount: number; qty: number | null; price: number; current_weight: number; projected_weight: number; confidence: number; reason: string; signal?: string | null };
export type ActionRun = { id: string; status: "running" | "done" | "failed"; error: string | null; created_at: string; result: { equity: number; cash_before: number; cash_after: number; sizing: "shares" | "dollars"; actions: Action[]; holds: { symbol: string; weight: number; reason: string }[]; source: string; ai_note?: string | null; note: string; factors: { breaches: { message: string; binding: boolean }[] } | null; disclaimer: string } | null };
export type SeriesPoint = { date: string; value: number };
export type Metrics = { cagr: number | null; ann_vol: number | null; sharpe: number | null; max_drawdown: number | null; trades: number };
export type Backtest = { equity_curve: SeriesPoint[]; benchmark_curve: SeriesPoint[]; metrics: Metrics; benchmark_metrics: Metrics; data_start: string | null; disclaimer: string };
export type Risk = { portfolio: { ann_vol: number | null; sharpe: number | null; max_drawdown: number | null; beta: number | null; var_95: number | null; var_95_amount_cad: number | null }; concentration: { effective_n: number; top_symbol: string | null; top_weight: number | null } | null; per_position: { symbol: string; weight: number; ann_vol: number | null; beta: number | null; max_drawdown: number | null }[]; reason: string | null; data_quality: { days_used: number }; disclaimer: string };
export type Projection = { start_value: number; months: number[]; bands: Record<"p5" | "p25" | "p50" | "p75" | "p95", number[]>; prob_loss: number; assumptions: { mu_ann: number; window_days: number }; framing: string; disclaimer: string };
export type Scenario = { key: string; name: string; description: string; portfolio_impact: { amount: number; pct: number }; index_recovery: { months: number | null; note: string }; disclaimer: string };
export type Committee = { symbol: string; price: number | null; currency: string; action: string; confidence: number; summary: string; source: string; agents: { agent: string; name: string; stance: string; confidence: number; thesis: string }[]; disclaimer: string };
export type Paper = { account: { cash: number; invested: number; equity: number; unrealized_pl: number }; positions: { symbol: string; qty: number; avg_price: number; price: number | null; market_value: number; unrealized_pl: number }[]; disclaimer: string };
export type Watch = { id: string; symbol: string; name: string | null; price: number | null; currency: string; change_pct: number | null; stale: boolean };
