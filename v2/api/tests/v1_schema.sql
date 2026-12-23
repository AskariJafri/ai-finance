SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;
SET default_tablespace = '';
SET default_table_access_method = heap;
CREATE TABLE public.accounts (
    user_id uuid NOT NULL,
    plaid_item_id uuid NOT NULL,
    plaid_account_id character varying(120) NOT NULL,
    name character varying(200) NOT NULL,
    official_name character varying(200),
    mask character varying(20),
    type character varying(40),
    subtype character varying(40),
    currency character varying(3) NOT NULL,
    current_balance_cents bigint NOT NULL,
    available_balance_cents bigint,
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.action_plan_runs (
    user_id uuid NOT NULL,
    status character varying(12) NOT NULL,
    period date NOT NULL,
    input_key character varying(64) NOT NULL,
    request json NOT NULL,
    result json,
    error text,
    finished_at timestamp with time zone,
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.ai_insights (
    user_id uuid NOT NULL,
    kind character varying(40) NOT NULL,
    period character varying(7) NOT NULL,
    content text NOT NULL,
    model character varying(80),
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.alembic_version (
    version_num character varying(32) NOT NULL
);
CREATE TABLE public.analysis_sessions (
    user_id uuid NOT NULL,
    symbol character varying(16) NOT NULL,
    action character varying(8) NOT NULL,
    confidence double precision NOT NULL,
    summary character varying(600) NOT NULL,
    source character varying(8) NOT NULL,
    payload json NOT NULL,
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.autotrade_runs (
    user_id uuid NOT NULL,
    dry_run boolean NOT NULL,
    scanned integer NOT NULL,
    executed integer NOT NULL,
    summary character varying(400) NOT NULL,
    decisions json NOT NULL,
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.autotrader_configs (
    user_id uuid NOT NULL,
    enabled boolean NOT NULL,
    dry_run boolean NOT NULL,
    max_positions integer NOT NULL,
    per_trade_cents bigint NOT NULL,
    universe character varying(400) NOT NULL,
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.brokerage_connections (
    user_id uuid NOT NULL,
    brokerage_account_id character varying(120) NOT NULL,
    account_name character varying(120),
    institution_name character varying(120),
    number_masked character varying(32),
    currency character varying(3) NOT NULL,
    cash_cents bigint NOT NULL,
    total_value_cents bigint NOT NULL,
    trading_enabled boolean NOT NULL,
    status character varying(20) NOT NULL,
    last_synced_at timestamp with time zone,
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.categories (
    user_id uuid,
    name character varying(80) NOT NULL,
    slug character varying(80) NOT NULL,
    "group" character varying(20) NOT NULL,
    icon character varying(40),
    color character varying(9),
    is_system boolean NOT NULL,
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    budget_bucket character varying(10)
);
CREATE TABLE public.category_rules (
    user_id uuid,
    match_type character varying(20) NOT NULL,
    pattern character varying(200) NOT NULL,
    category_id uuid NOT NULL,
    source character varying(30) NOT NULL,
    priority integer NOT NULL,
    hit_count integer NOT NULL,
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.chat_messages (
    session_id uuid NOT NULL,
    role character varying(12) NOT NULL,
    content text NOT NULL,
    source character varying(16),
    model character varying(80),
    context_used json,
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.chat_sessions (
    user_id uuid NOT NULL,
    title character varying(120) NOT NULL,
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.committee_verdict_cache (
    user_id uuid NOT NULL,
    symbol character varying(16) NOT NULL,
    held boolean NOT NULL,
    period date NOT NULL,
    payload json NOT NULL,
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.holdings (
    user_id uuid NOT NULL,
    symbol character varying(16) NOT NULL,
    qty double precision NOT NULL,
    avg_cost_cents bigint NOT NULL,
    currency character varying(3) NOT NULL,
    name character varying(120),
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_synced boolean DEFAULT false NOT NULL,
    broker_value_cents bigint,
    broker_valued_at timestamp with time zone,
    book_value_cad_cents bigint,
    book_value_estimated boolean DEFAULT true NOT NULL
);
CREATE TABLE public.macro_briefs (
    as_of date NOT NULL,
    topic character varying(24) NOT NULL,
    source character varying(16) NOT NULL,
    regime character varying(12) NOT NULL,
    summary text NOT NULL,
    payload json NOT NULL,
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.merchants (
    normalized_name character varying(200) NOT NULL,
    display_name character varying(200) NOT NULL,
    default_category_id uuid,
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.news_snapshots (
    symbol character varying(16) NOT NULL,
    as_of date NOT NULL,
    source character varying(16) NOT NULL,
    coverage character varying(12) NOT NULL,
    article_count integer NOT NULL,
    flags character varying(200) NOT NULL,
    worst_severity integer NOT NULL,
    payload json NOT NULL,
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.paper_accounts (
    user_id uuid NOT NULL,
    cash_cents bigint NOT NULL,
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.paper_positions (
    user_id uuid NOT NULL,
    symbol character varying(16) NOT NULL,
    qty double precision NOT NULL,
    avg_price_cents bigint NOT NULL,
    opened_by character varying(12) NOT NULL,
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.paper_trades (
    user_id uuid NOT NULL,
    symbol character varying(16) NOT NULL,
    side character varying(4) NOT NULL,
    qty double precision NOT NULL,
    price_cents bigint NOT NULL,
    source character varying(12) NOT NULL,
    note character varying(200),
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.plaid_credentials (
    user_id uuid NOT NULL,
    client_id character varying(120) NOT NULL,
    secret_encrypted text NOT NULL,
    plaid_env character varying(20) NOT NULL,
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.plaid_items (
    user_id uuid NOT NULL,
    plaid_item_id character varying(120) NOT NULL,
    institution_id character varying(120),
    institution_name character varying(200),
    access_token_encrypted text NOT NULL,
    transactions_cursor text,
    status character varying(20) NOT NULL,
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.portfolio_targets (
    user_id uuid NOT NULL,
    symbol character varying(12) NOT NULL,
    weight double precision NOT NULL,
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.price_bars (
    symbol character varying(12) NOT NULL,
    date date NOT NULL,
    close double precision NOT NULL,
    adjustment character varying(10) NOT NULL,
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.proposed_orders (
    user_id uuid NOT NULL,
    batch_id uuid NOT NULL,
    kind character varying(20) NOT NULL,
    symbol character varying(12) NOT NULL,
    side character varying(10) NOT NULL,
    order_type character varying(10) NOT NULL,
    qty double precision,
    notional_cents bigint,
    limit_price_cents bigint,
    est_value_cents bigint NOT NULL,
    reason text NOT NULL,
    status character varying(20) NOT NULL,
    status_detail text,
    broker_order_id character varying(64),
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    brokerage_account_id character varying(120)
);
CREATE TABLE public.transactions (
    user_id uuid NOT NULL,
    account_id uuid NOT NULL,
    plaid_transaction_id character varying(120),
    merchant_id uuid,
    category_id uuid,
    name character varying(400) NOT NULL,
    merchant_name character varying(200),
    amount_cents bigint NOT NULL,
    currency character varying(3) NOT NULL,
    date date NOT NULL,
    pending boolean NOT NULL,
    category_source character varying(20) NOT NULL,
    category_confidence double precision NOT NULL,
    raw json,
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_transfer boolean DEFAULT false NOT NULL,
    transfer_group_id uuid
);
CREATE TABLE public.user_settings (
    user_id uuid NOT NULL,
    monthly_income_override_cents bigint,
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    invest_cash_cents bigint DEFAULT '0'::bigint NOT NULL,
    snaptrade_user_id character varying(120),
    snaptrade_secret_encrypted text
);
CREATE TABLE public.users (
    email character varying(320) NOT NULL,
    password_hash character varying(255) NOT NULL,
    full_name character varying(200),
    is_active boolean NOT NULL,
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.watchlist_items (
    user_id uuid NOT NULL,
    symbol character varying(16) NOT NULL,
    name character varying(120),
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.alembic_version
    ADD CONSTRAINT alembic_version_pkc PRIMARY KEY (version_num);
ALTER TABLE ONLY public.accounts
    ADD CONSTRAINT pk_accounts PRIMARY KEY (id);
ALTER TABLE ONLY public.action_plan_runs
    ADD CONSTRAINT pk_action_plan_runs PRIMARY KEY (id);
ALTER TABLE ONLY public.ai_insights
    ADD CONSTRAINT pk_ai_insights PRIMARY KEY (id);
ALTER TABLE ONLY public.analysis_sessions
    ADD CONSTRAINT pk_analysis_sessions PRIMARY KEY (id);
ALTER TABLE ONLY public.autotrade_runs
    ADD CONSTRAINT pk_autotrade_runs PRIMARY KEY (id);
ALTER TABLE ONLY public.autotrader_configs
    ADD CONSTRAINT pk_autotrader_configs PRIMARY KEY (id);
ALTER TABLE ONLY public.brokerage_connections
    ADD CONSTRAINT pk_brokerage_connections PRIMARY KEY (id);
ALTER TABLE ONLY public.categories
    ADD CONSTRAINT pk_categories PRIMARY KEY (id);
ALTER TABLE ONLY public.category_rules
    ADD CONSTRAINT pk_category_rules PRIMARY KEY (id);
ALTER TABLE ONLY public.chat_messages
    ADD CONSTRAINT pk_chat_messages PRIMARY KEY (id);
ALTER TABLE ONLY public.chat_sessions
    ADD CONSTRAINT pk_chat_sessions PRIMARY KEY (id);
ALTER TABLE ONLY public.committee_verdict_cache
    ADD CONSTRAINT pk_committee_verdict_cache PRIMARY KEY (id);
ALTER TABLE ONLY public.holdings
    ADD CONSTRAINT pk_holdings PRIMARY KEY (id);
ALTER TABLE ONLY public.macro_briefs
    ADD CONSTRAINT pk_macro_briefs PRIMARY KEY (id);
ALTER TABLE ONLY public.merchants
    ADD CONSTRAINT pk_merchants PRIMARY KEY (id);
ALTER TABLE ONLY public.news_snapshots
    ADD CONSTRAINT pk_news_snapshots PRIMARY KEY (id);
ALTER TABLE ONLY public.paper_accounts
    ADD CONSTRAINT pk_paper_accounts PRIMARY KEY (id);
ALTER TABLE ONLY public.paper_positions
    ADD CONSTRAINT pk_paper_positions PRIMARY KEY (id);
ALTER TABLE ONLY public.paper_trades
    ADD CONSTRAINT pk_paper_trades PRIMARY KEY (id);
ALTER TABLE ONLY public.plaid_credentials
    ADD CONSTRAINT pk_plaid_credentials PRIMARY KEY (id);
ALTER TABLE ONLY public.plaid_items
    ADD CONSTRAINT pk_plaid_items PRIMARY KEY (id);
ALTER TABLE ONLY public.portfolio_targets
    ADD CONSTRAINT pk_portfolio_targets PRIMARY KEY (id);
ALTER TABLE ONLY public.price_bars
    ADD CONSTRAINT pk_price_bars PRIMARY KEY (id);
ALTER TABLE ONLY public.proposed_orders
    ADD CONSTRAINT pk_proposed_orders PRIMARY KEY (id);
ALTER TABLE ONLY public.transactions
    ADD CONSTRAINT pk_transactions PRIMARY KEY (id);
ALTER TABLE ONLY public.user_settings
    ADD CONSTRAINT pk_user_settings PRIMARY KEY (id);
ALTER TABLE ONLY public.users
    ADD CONSTRAINT pk_users PRIMARY KEY (id);
ALTER TABLE ONLY public.watchlist_items
    ADD CONSTRAINT pk_watchlist_items PRIMARY KEY (id);
ALTER TABLE ONLY public.ai_insights
    ADD CONSTRAINT uq_ai_insights_user_kind_period UNIQUE (user_id, kind, period);
ALTER TABLE ONLY public.autotrader_configs
    ADD CONSTRAINT uq_autotrader_user UNIQUE (user_id);
ALTER TABLE ONLY public.brokerage_connections
    ADD CONSTRAINT uq_brokerage_user_account UNIQUE (user_id, brokerage_account_id);
ALTER TABLE ONLY public.categories
    ADD CONSTRAINT uq_categories_user_slug UNIQUE (user_id, slug);
ALTER TABLE ONLY public.holdings
    ADD CONSTRAINT uq_holdings_user_symbol UNIQUE (user_id, symbol);
ALTER TABLE ONLY public.macro_briefs
    ADD CONSTRAINT uq_macro_briefs_as_of_topic UNIQUE (as_of, topic);
ALTER TABLE ONLY public.news_snapshots
    ADD CONSTRAINT uq_news_snapshots_symbol_as_of UNIQUE (symbol, as_of);
ALTER TABLE ONLY public.paper_accounts
    ADD CONSTRAINT uq_paper_account_user UNIQUE (user_id);
ALTER TABLE ONLY public.paper_positions
    ADD CONSTRAINT uq_paper_pos_user_symbol UNIQUE (user_id, symbol);
ALTER TABLE ONLY public.price_bars
    ADD CONSTRAINT uq_price_bars_symbol_date UNIQUE (symbol, date);
ALTER TABLE ONLY public.category_rules
    ADD CONSTRAINT uq_rule_user_type_pattern UNIQUE (user_id, match_type, pattern);
ALTER TABLE ONLY public.portfolio_targets
    ADD CONSTRAINT uq_targets_user_symbol UNIQUE (user_id, symbol);
ALTER TABLE ONLY public.committee_verdict_cache
    ADD CONSTRAINT uq_verdict_cache_key UNIQUE (user_id, symbol, held, period);
ALTER TABLE ONLY public.watchlist_items
    ADD CONSTRAINT uq_watchlist_user_symbol UNIQUE (user_id, symbol);
CREATE UNIQUE INDEX ix_accounts_plaid_account_id ON public.accounts USING btree (plaid_account_id);
CREATE INDEX ix_accounts_plaid_item_id ON public.accounts USING btree (plaid_item_id);
CREATE INDEX ix_accounts_user_id ON public.accounts USING btree (user_id);
CREATE INDEX ix_action_plan_runs_input_key ON public.action_plan_runs USING btree (input_key);
CREATE INDEX ix_action_plan_runs_user_id ON public.action_plan_runs USING btree (user_id);
CREATE INDEX ix_ai_insights_user_id ON public.ai_insights USING btree (user_id);
CREATE INDEX ix_analysis_sessions_user_id ON public.analysis_sessions USING btree (user_id);
CREATE INDEX ix_autotrade_runs_user_id ON public.autotrade_runs USING btree (user_id);
CREATE INDEX ix_autotrader_configs_user_id ON public.autotrader_configs USING btree (user_id);
CREATE INDEX ix_brokerage_connections_user_id ON public.brokerage_connections USING btree (user_id);
CREATE INDEX ix_categories_slug ON public.categories USING btree (slug);
CREATE INDEX ix_categories_user_id ON public.categories USING btree (user_id);
CREATE INDEX ix_category_rules_pattern ON public.category_rules USING btree (pattern);
CREATE INDEX ix_category_rules_user_id ON public.category_rules USING btree (user_id);
CREATE INDEX ix_chat_messages_session_id ON public.chat_messages USING btree (session_id);
CREATE INDEX ix_chat_sessions_user_id ON public.chat_sessions USING btree (user_id);
CREATE INDEX ix_committee_verdict_cache_period ON public.committee_verdict_cache USING btree (period);
CREATE INDEX ix_committee_verdict_cache_user_id ON public.committee_verdict_cache USING btree (user_id);
CREATE INDEX ix_holdings_user_id ON public.holdings USING btree (user_id);
CREATE INDEX ix_macro_briefs_as_of ON public.macro_briefs USING btree (as_of);
CREATE UNIQUE INDEX ix_merchants_normalized_name ON public.merchants USING btree (normalized_name);
CREATE INDEX ix_news_snapshots_as_of ON public.news_snapshots USING btree (as_of);
CREATE INDEX ix_news_snapshots_symbol ON public.news_snapshots USING btree (symbol);
CREATE INDEX ix_paper_accounts_user_id ON public.paper_accounts USING btree (user_id);
CREATE INDEX ix_paper_positions_user_id ON public.paper_positions USING btree (user_id);
CREATE INDEX ix_paper_trades_user_id ON public.paper_trades USING btree (user_id);
CREATE UNIQUE INDEX ix_plaid_credentials_user_id ON public.plaid_credentials USING btree (user_id);
CREATE UNIQUE INDEX ix_plaid_items_plaid_item_id ON public.plaid_items USING btree (plaid_item_id);
CREATE INDEX ix_plaid_items_user_id ON public.plaid_items USING btree (user_id);
CREATE INDEX ix_portfolio_targets_user_id ON public.portfolio_targets USING btree (user_id);
CREATE INDEX ix_price_bars_date ON public.price_bars USING btree (date);
CREATE INDEX ix_price_bars_symbol ON public.price_bars USING btree (symbol);
CREATE INDEX ix_proposed_orders_batch_id ON public.proposed_orders USING btree (batch_id);
CREATE INDEX ix_proposed_orders_user_id ON public.proposed_orders USING btree (user_id);
CREATE INDEX ix_transactions_account_id ON public.transactions USING btree (account_id);
CREATE INDEX ix_transactions_category_id ON public.transactions USING btree (category_id);
CREATE INDEX ix_transactions_date ON public.transactions USING btree (date);
CREATE INDEX ix_transactions_is_transfer ON public.transactions USING btree (is_transfer);
CREATE UNIQUE INDEX ix_transactions_plaid_transaction_id ON public.transactions USING btree (plaid_transaction_id);
CREATE INDEX ix_transactions_transfer_group_id ON public.transactions USING btree (transfer_group_id);
CREATE INDEX ix_transactions_user_id ON public.transactions USING btree (user_id);
CREATE UNIQUE INDEX ix_user_settings_user_id ON public.user_settings USING btree (user_id);
CREATE UNIQUE INDEX ix_users_email ON public.users USING btree (email);
CREATE INDEX ix_watchlist_items_user_id ON public.watchlist_items USING btree (user_id);
ALTER TABLE ONLY public.accounts
    ADD CONSTRAINT fk_accounts_plaid_item_id_plaid_items FOREIGN KEY (plaid_item_id) REFERENCES public.plaid_items(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.accounts
    ADD CONSTRAINT fk_accounts_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.action_plan_runs
    ADD CONSTRAINT fk_action_plan_runs_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.ai_insights
    ADD CONSTRAINT fk_ai_insights_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.analysis_sessions
    ADD CONSTRAINT fk_analysis_sessions_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.autotrade_runs
    ADD CONSTRAINT fk_autotrade_runs_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.autotrader_configs
    ADD CONSTRAINT fk_autotrader_configs_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.brokerage_connections
    ADD CONSTRAINT fk_brokerage_connections_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.categories
    ADD CONSTRAINT fk_categories_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.category_rules
    ADD CONSTRAINT fk_category_rules_category_id_categories FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.category_rules
    ADD CONSTRAINT fk_category_rules_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.chat_messages
    ADD CONSTRAINT fk_chat_messages_session_id_chat_sessions FOREIGN KEY (session_id) REFERENCES public.chat_sessions(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.chat_sessions
    ADD CONSTRAINT fk_chat_sessions_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.committee_verdict_cache
    ADD CONSTRAINT fk_committee_verdict_cache_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.holdings
    ADD CONSTRAINT fk_holdings_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.merchants
    ADD CONSTRAINT fk_merchants_default_category_id_categories FOREIGN KEY (default_category_id) REFERENCES public.categories(id) ON DELETE SET NULL;
ALTER TABLE ONLY public.paper_accounts
    ADD CONSTRAINT fk_paper_accounts_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.paper_positions
    ADD CONSTRAINT fk_paper_positions_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.paper_trades
    ADD CONSTRAINT fk_paper_trades_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.plaid_credentials
    ADD CONSTRAINT fk_plaid_credentials_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.plaid_items
    ADD CONSTRAINT fk_plaid_items_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.portfolio_targets
    ADD CONSTRAINT fk_portfolio_targets_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.proposed_orders
    ADD CONSTRAINT fk_proposed_orders_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.transactions
    ADD CONSTRAINT fk_transactions_account_id_accounts FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.transactions
    ADD CONSTRAINT fk_transactions_category_id_categories FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE SET NULL;
ALTER TABLE ONLY public.transactions
    ADD CONSTRAINT fk_transactions_merchant_id_merchants FOREIGN KEY (merchant_id) REFERENCES public.merchants(id) ON DELETE SET NULL;
ALTER TABLE ONLY public.transactions
    ADD CONSTRAINT fk_transactions_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.user_settings
    ADD CONSTRAINT fk_user_settings_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.watchlist_items
    ADD CONSTRAINT fk_watchlist_items_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
