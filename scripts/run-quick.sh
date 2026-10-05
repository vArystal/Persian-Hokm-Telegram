#!/usr/bin/env bash
# Fast dev loop for SSE-hardening work (REM-006 and beyond):
# boots a server on :8090 and runs scripts/quick-sse-check.mjs against it.
# ~25s total (build ~0.3s + boot ~2s + checks ~15s) — vs ~4min for the full
# smoke suite. Use this while iterating; run run-smoke.sh --fresh-db before
# committing (full-suite safety net, per project convention).
#
# Usage: bash scripts/run-quick.sh
set -euo pipefail
cd "$(dirname "$0")/.."

export DATABASE_URL="${HOKM_TEST_DATABASE_URL:-postgres://hokm:hokm@localhost:5432/hokm}"
export PORT=8090
export RATE_LIMIT_PROFILE=test
export RATE_LIMIT_SSE_CONNECT_MAX=20   # production value → burst test trips at 21
export TELEGRAM_BOT_MODE=off

echo "[run-quick] building api-server…"
pnpm --filter ./artifacts/api-server run build

LOG_FILE="/tmp/hokm-quick-server.log"
echo "[run-quick] starting api-server on :8090 (logs → $LOG_FILE)…"
: > "$LOG_FILE"
node --enable-source-maps artifacts/api-server/dist/index.mjs > "$LOG_FILE" 2>&1 &
SERVER_PID=$!
trap 'kill "$SERVER_PID" 2>/dev/null || true' EXIT

for _ in $(seq 1 40); do
  if curl -sf localhost:8090/api/health/stats >/dev/null 2>&1; then break; fi
  sleep 0.5
done

echo "[run-quick] running quick-sse-check…"
HOKM_API=http://localhost:8090 SMOKE_SERVER_LOG="$LOG_FILE" node scripts/quick-sse-check.mjs
