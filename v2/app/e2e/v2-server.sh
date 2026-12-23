#!/usr/bin/env bash
cd "$(dirname "$0")/../../api" || exit 1
export ENVIRONMENT=test DATABASE_URL="${E2E_DB:-postgresql://v2_app:v2_app@127.0.0.1:5440/v2e2e}"
export V1_API_URL=http://127.0.0.1:8010/api/v1 CORS_ORIGINS=http://localhost:8081,http://127.0.0.1:8081
export PLAID_CLIENT_ID= PLAID_SECRET= LLM_API_KEY= LLM_FALLBACKS= CRON_SECRET=e2e-cron-secret-only
exec "${V2_PYTHON:-.venv/Scripts/python.exe}" -m uvicorn headroom.main:app --host 127.0.0.1 --port 8020 --log-level warning
