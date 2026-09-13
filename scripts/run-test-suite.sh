#!/usr/bin/env bash
# -----------------------------------------------------------------------------
# Dedicated test configuration for the Hokm Arena test harness.
#
# The smoke suites boot nothing themselves — they expect an API server on
# HOKM_API (default http://localhost:8080). This script documents the exact
# server configuration each suite needs and runs them in order:
#
#   · Multiplayer smoke — RATE_LIMIT_PROFILE=test on the server (relaxed
#     happy-path budgets; reports.create stays at production limits so the
#     deliberate 429 check still fires). Slow-ish turn timers are FINE
#     (documented baseline: TURN_TIMEOUT_MS=3000).
#     Its phases 16/17 (bot fill + reconnect grace) are env-timed; to cover
#     them start the server with the calibrated bot configuration:
#     RATE_LIMIT_PROFILE=test TURN_TIMEOUT_MS=3000 HAND_BREAK_MS=2500 \\
#     BOT_FILL_WAIT_SECONDS=3 RECONNECT_GRACE_SECONDS=10 \\
#     PRESENCE_TTL_MS=1500 BOT_MOVE_DELAY_MS=600 BOT_SWEEP_INTERVAL_MS=400
#     With production bot timings the launcher reads /health/stats and SKIPS
#     those scenarios with instructions instead of stalling for minutes.
#   · Timer reliability — requires FAST server timers
#     (TURN_TIMEOUT_MS < 1000; suggested 700/600 or 400/400). The suite's
#     internal deadlines are calibrated for fast timers; with a slow server
#     the launcher verifies the precondition from /health/stats and SKIPS
#     the suite with instructions instead of running it into false failures.
#   · Admin smoke — requires Telegram configuration
#     (TELEGRAM_BOT_TOKEN + ADMIN_IDS on both the server and this script).
#
# Suite selection: SUITES="smoke,timers,admin" (default: all)
# Examples:
#   ./scripts/run-test-suite.sh                          # everything the env allows
#   SUITES="timers" ./scripts/run-test-suite.sh           # just the timer suite
#   SKIP_ADMIN=1 ./scripts/run-test-suite.sh              # legacy alias for SUITES without admin
# -----------------------------------------------------------------------------
set -u

API="${HOKM_API:-http://localhost:8080}"
HERE="$(cd "$(dirname "$0")" && pwd)"

SUITES="${SUITES:-all}"
case ",$SUITES," in *,smoke,*) RUN_SMOKE=1;; *) RUN_SMOKE=0;; esac
case ",$SUITES," in *,timers,*) RUN_TIMERS=1;; *) RUN_TIMERS=0;; esac
case ",$SUITES," in *,admin,*) RUN_ADMIN=1;; *) RUN_ADMIN=0;; esac
if [ "$SUITES" = "all" ]; then RUN_SMOKE=1; RUN_TIMERS=1; RUN_ADMIN=1; fi
if [ "${SKIP_ADMIN:-0}" = "1" ]; then RUN_ADMIN=0; fi

say() { printf '\n\033[1m== %s ==\033[0m\n' "$1"; }
pass_or_exit() {
  if [ "$1" -ne 0 ]; then
    echo "SUITE FAILED (exit $1) — aborting the run."
    exit "$1"
  fi
}

if ! curl -sf "$API/api/healthz" > /dev/null; then
  echo "No API server on $API — start one first, e.g.:"
  echo "  RATE_LIMIT_PROFILE=test TURN_TIMEOUT_MS=3000 \\"
  echo "    pnpm --filter @workspace/api-server exec node dist/index.mjs"
  exit 1
fi

STATS="$(curl -sf "$API/api/health/stats")"
PROFILE="$(printf '%s' "$STATS" | sed -n 's/.*"rateLimitProfile":"\([a-z]*\)".*/\1/p')"
TURN_MS="$(printf '%s' "$STATS" | sed -n 's/.*"turnTimeoutMs":\([0-9]*\).*/\1/p')"
say "Server: profile=${PROFILE:-unknown} turnTimeoutMs=${TURN_MS:-unknown}"

if [ "$RUN_SMOKE" = "1" ]; then
  if [ "${PROFILE:-}" != "test" ]; then
    say "WARNING: profile is '${PROFILE:-unknown}', not 'test'."
    echo "The smoke suite may hit production rate budgets (it retries 429s once,"
    echo "so it still completes, but the dedicated test config is preferred):"
    echo "  restart the server with RATE_LIMIT_PROFILE=test"
  fi
  say "Multiplayer smoke suite (test profile expected)"
  node "$HERE/smoke-multiplayer.mjs"
  pass_or_exit $?
else
  say "Multiplayer smoke suite — SKIPPED (SUITES=$SUITES)"
fi

if [ "$RUN_TIMERS" = "1" ]; then
  if [ -z "${TURN_MS:-}" ]; then
    say "Timer suite — SKIPPED (server does not report turnTimeoutMs; update the API server build)"
  elif [ "$TURN_MS" -gt 999 ]; then
    say "Timer suite — SKIPPED (server TURN_TIMEOUT_MS=${TURN_MS}ms ≥ 1000ms)"
    echo "The timer suite needs a fast-timer server; its internal deadlines are"
    echo "calibrated for TURN_TIMEOUT_MS < 1000. Restart the server with e.g.:"
    echo "  RATE_LIMIT_PROFILE=test TURN_TIMEOUT_MS=700 HAND_BREAK_MS=600 node dist/index.mjs"
    echo "and rerun with:  SUITES=timers ./scripts/run-test-suite.sh"
  else
    say "Timer reliability suite (fast timers verified: ${TURN_MS}ms)"
    node "$HERE/test-timers.mjs"
    pass_or_exit $?
  fi
else
  say "Timer suite — SKIPPED (SUITES=$SUITES)"
fi

if [ "$RUN_ADMIN" = "1" ]; then
  if [ -z "${TELEGRAM_BOT_TOKEN:-}" ] || [ -z "${ADMIN_IDS:-}" ]; then
    say "Admin smoke — SKIPPED (no Telegram configuration in this environment)"
    echo "  export TELEGRAM_BOT_TOKEN=... ADMIN_IDS=... to include it."
  else
    say "Admin smoke suite (requires Telegram configuration)"
    node "$HERE/smoke-admin.mjs"
    pass_or_exit $?
  fi
else
  say "Admin smoke — SKIPPED (SUITES=$SUITES)"
fi

say "ALL REQUESTED SUITES PASSED ✅"
