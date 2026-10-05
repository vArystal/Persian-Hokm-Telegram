#!/usr/bin/env bash
# Fast local smoke run — one command, no babysitting.
#
# Speed profile (per project owner, Phase 20):
#   - matches end at 3 hands instead of 7 (HANDS_TO_WIN=3)
#   - bots play within 0.6s, hands deal 0.8s apart, turn timer 5s
#   - referral/match assertions adapt via /health/stats.handsToWin
#
# Usage:
#   bash scripts/run-smoke.sh               # reuse the local hokm DB as-is
#   bash scripts/run-smoke.sh --fresh-db    # dropdb/createdb + migrate first
#                                          # (REQUIRED when stale season rows
#                                           exist — rankings/tournament checks)
set -euo pipefail
cd "$(dirname "$0")/.."

export DATABASE_URL="${HOKM_TEST_DATABASE_URL:-postgres://hokm:hokm@localhost:5432/hokm}"
export PORT=8080
export RATE_LIMIT_PROFILE=test
# REM-006: prove the dedicated SSE budget fires at the production value.
export RATE_LIMIT_SSE_CONNECT_MAX=20
export TELEGRAM_BOT_MODE=off
export HANDS_TO_WIN=3
export BOT_MOVE_DELAY_MS=600
export BOT_SWEEP_INTERVAL_MS=400
export TURN_TIMEOUT_MS=5000
export HAND_BREAK_MS=800
export BOT_FILL_WAIT_SECONDS=3
export RECONNECT_GRACE_SECONDS=10
export PRESENCE_TTL_MS=1500

if [[ "${1:-}" == "--fresh-db" ]]; then
  echo "[run-smoke] recreating local database hokm…"
  PGPASSWORD=hokm dropdb --if-exists -h localhost -U hokm hokm
  PGPASSWORD=hokm createdb -h localhost -U hokm hokm
fi

echo "[run-smoke] applying migrations…"
pnpm --filter @workspace/api-server run migrate

echo "[run-smoke] building api-server…"
pnpm --filter ./artifacts/api-server run build

echo "[run-smoke] starting api-server on :8080…"
# REM-006: server logs also tee'd to a file so the smoke suite can run the
# access-token canary redaction test against real log output.
export SMOKE_SERVER_LOG="/tmp/hokm-smoke-server.log"
node --enable-source-maps artifacts/api-server/dist/index.mjs > >(tee "$SMOKE_SERVER_LOG") 2>&1 &
SERVER_PID=$!
trap 'kill "$SERVER_PID" 2>/dev/null || true' EXIT

for _ in $(seq 1 40); do
  if curl -sf localhost:8080/api/health/stats >/dev/null 2>&1; then break; fi
  sleep 0.5
done

if curl -sf localhost:8080/api/health/stats | grep -q '"errors"'; then
  echo "[run-smoke] server up — handsToWin=$(curl -sf localhost:8080/api/health/stats | grep -o '"handsToWin":[0-9]*')"
else
  echo "[run-smoke] WARNING: /health/stats not responding"
fi

echo "[run-smoke] running smoke-multiplayer…"
SMOKE_TURN_TIMEOUT_MS="$TURN_TIMEOUT_MS" node scripts/smoke-multiplayer.mjs
