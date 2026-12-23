#!/usr/bin/env bash
# The whole suite in four parallel parts, each on its own throwaway database.
cd "$(dirname "$0")/.." || exit 1
P=${PYTHON:-.venv/Scripts/python.exe}; [ -x "$P" ] || P=python
A="role_cannot or block_v1 or allowlist or sign or rate_limited or rotation or encrypted or echoes or outage or refresh_then"
B="today or stale or headroom or usd or edit or splits or relink or refund or formulas or cross_user or budgets or bills or room"
T=$(mktemp -d); pids=()
run() { local n=$1; shift; timeout 90 "$P" -m pytest -q --tb=short -p no:cacheprovider "$@" >"$T/$n" 2>&1 & pids+=($!); }
run a tests/test_api.py -k "$A"
run b tests/test_api.py -k "($B) and not ($A)"
run c tests/test_api.py -k "not ($A) and not ($B)"
run d tests --ignore tests/test_api.py
rc=0; for p in "${pids[@]}"; do wait "$p" || rc=1; done
for f in "$T"/*; do grep -E "^E  |^tests.*(Error|: in )|^(FAILED|ERROR|INTERNALERROR)|passed|failed" "$f" | cut -c1-240; done
rm -rf "$T"; exit $rc
