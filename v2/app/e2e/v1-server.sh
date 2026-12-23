#!/usr/bin/env bash
# V1 for end-to-end tests: this repo's own backend code, a throwaway database,
# and every outside service mocked. Started from an empty folder so that no .env
# (and so no real key) can be picked up.
R="$(cd "$(dirname "$0")/../../.." && pwd)"
D="$(mktemp -d)" && cd "$D" || exit 1
export PYTHONDONTWRITEBYTECODE=1 PYTHONPATH="$(cygpath -w "$R/backend" 2>/dev/null || echo "$R/backend")"
export ENVIRONMENT=test DATABASE_URL="${E2E_ADMIN_DB:-postgresql+asyncpg://postgres:postgres@127.0.0.1:5440/v2e2e}"
export PLAID_USE_MOCK=true SNAPTRADE_USE_MOCK=true SNAPTRADE_TRADING_ENABLED=true MARKET_DATA_USE_MOCK=true
export NEWS_USE_MOCK=true WEBSEARCH_USE_MOCK=true AI_ENABLED=false LLM_API_KEY= SEED_ON_STARTUP=true
exec "${V1_PYTHON:-python}" "$(cygpath -w "$R/v2/app/e2e/v1_mock_broker.py" 2>/dev/null || echo "$R/v2/app/e2e/v1_mock_broker.py")"
