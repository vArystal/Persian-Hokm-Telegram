# Phase 11 Report — Test-Harness Cleanup & Final Release

**Date:** 2026-09-12 · **Scope:** harden the test harness, give it a dedicated test configuration, split the admin smoke test out, verify everything against a live server.

## What shipped

### 1. Dedicated test configuration (`RATE_LIMIT_PROFILE=test`)
The smoke harness's traffic is far denser than a real player's, so the suite used to lean on a retry-once-on-429 hack inside `api()`. The server now has two named budget profiles (`artifacts/api-server/src/middlewares/rate-limit.ts`):

- **production** (default) — unchanged realistic budgets: global 600 req/min/player, room-create 10/min, purchases 20/min, quick-match 15/min, tournament join 5/min, reports 10/min.
- **test** (`RATE_LIMIT_PROFILE=test`) — happy-path budgets relaxed (global 6000, room-create 200, purchases 400, quick-match 300, tournament 100). `reports.create` deliberately stays at 10/min so the suite's deliberate report-spam 429 check still fires.
- Each limiter is now created from a **named budget** (`name: "rooms.create"`, …) instead of ad-hoc `{windowMs, max}` literals; `RATE_LIMIT_GLOBAL_MAX` still overrides the global budget.
- The active profile is exposed on `GET /api/health/stats` (`rateLimitProfile`), so scripts can verify they're running against the right configuration.

### 2. Crash-safe smoke suite (`scripts/smoke-multiplayer.mjs`)
- `api()` now catches transport-level failures (server down, connection reset) and returns `{status: 0, data: null}` instead of throwing mid-suite.
- 29 `checkpoint()` progress markers — on a crash the report says exactly which section failed.
- Failure registry + guaranteed complete summary: even when the suite crashes, it prints `===== SMOKE SUMMARY =====` with pass/fail counts, every failing check, the crash point, and exits non-zero. Verified live: an induced mid-suite crash produced a clean report instead of a raw stack.
- The suite prints the server's active rate-limit profile at startup and warns when it isn't `test`.
- The admin identity is no longer hardcoded — it uses the first id from `ADMIN_IDS` (fallback `700000001`).

### 3. Load test under production limits (`scripts/load-test.mjs`)
- 429 responses are counted separately as **throttled** and reported as intended behavior, not failures.
- Reports the server's rate-limit profile; fails only on transport errors or degraded throughput/latency.
- Verified against a **production-profile** server with `LOAD_ROUNDS=20`: room-create budget (10/min) trips as expected, throughput and p95 stay healthy. (Results below.)

### 4. Separate admin smoke test (`scripts/smoke-admin.mjs`)
Renamed from `verify-telegram-admin.mjs` and hardened: it refuses to run without Telegram configuration (`TELEGRAM_BOT_TOKEN` + `ADMIN_IDS` on both server and script) and prints setup instructions instead of failing confusingly. Its summary block now matches the multiplayer suite's format.

### 5. Timer suite fix (`scripts/test-timers.mjs`)
The admin identity was hardcoded to `700000001`, which broke section 5 (force-close → 403) against a server configured with the real admin. It now uses the first id from `ADMIN_IDS`. Result: **23 passed, 0 failed** (previously 16–21 passed with section-5/6 cascade failures).

### 6. Dedicated launcher (`scripts/run-test-suite.sh`)
One command for the whole harness. Reads the server's live configuration from `/api/health/stats` and runs only what that configuration supports:
- reports `profile` and `turnTimeoutMs` at startup;
- warns when the profile isn't `test` before running the smoke suite;
- **verifies the timer suite's precondition** — `turnTimeoutMs < 1000` — and skips it with exact restart instructions when the server is slow-timer (running it anyway produces false deadline failures);
- skips the admin smoke when Telegram secrets are absent, with the export lines needed;
- suite selection via `SUITES="smoke,timers,admin"`, plus a `SKIP_ADMIN=1` legacy alias.

To support this, `GET /api/health/stats` now also reports `turnTimeoutMs` and `handBreakMs` (route + OpenAPI spec + generated zod schema).

## Verification (live server runs)

All runs against a local server booted from `artifacts/api-server` with the documented dedicated test configuration (`RATE_LIMIT_PROFILE=test TURN_TIMEOUT_MS=3000` + the secret store's `TELEGRAM_BOT_TOKEN`/`ADMIN_IDS`), unless noted.

| Suite | Result |
|---|---|
| `test-timers.mjs` | **23 passed, 0 failed** — incl. the two Phase-9 failures (auto-deal after break now settles, match ends at exactly 7 hands) and admin force-close timer cleanup |
| `smoke-multiplayer.mjs` | **132 passed, 0 failed** — full e2e: auth, staked match, economy, seasons, missions, clans, tournament, replay, Stars, ranked quick-match, moderation, admin |
| `load-test.mjs` (production profile, `LOAD_ROUNDS=20`) | **PASSED** — 2,841 reqs, **2174 req/s**, p50 13.4ms / p95 37.3ms / p99 109.6ms, 0 transport errors, **1,442 × 429 throttled** (create budget 10/min tripping exactly as designed) |
| `smoke-admin.mjs` (Telegram-configured) | **24 passed, 0 failed** — initData auth, reports file/list/resolve, currency grant, ban/unban + access rejection, room close, audit log |
| `run-test-suite.sh` | **two documented configs, both green.** Config A (test profile, `TURN_TIMEOUT_MS=3000`): smoke 132/0 → timer suite correctly **skipped with restart instructions** (precondition `turnTimeoutMs < 1000` verified from health/stats) → admin 24/0. Config B (test profile, `TURN_TIMEOUT_MS=400`, `SUITES=timers`): precondition verified ("fast timers verified: 400ms") → timer suite **23/0** |

### Bugs found & fixed by the hardened harness
1. **Timer suite hardcoded admin `700000001`** → force-close got 403 against a server with the real admin; sections 5–6 cascaded (leaked turn timer). Now reads `ADMIN_IDS`. Same hardcode removed from the multiplayer suite.
2. **`sleep` scoping crash**: wrapping the suite body in `main()` left `api()`'s 429-retry `sleep` reference dangling — the chat rate-limit check crashed the suite. `sleep` hoisted to module scope. The crash-safety worked as designed: clean summary + crash point instead of a raw stack.
3. **Smoke at fast server timers (400ms)**: turn-timeout auto-plays race the suite's active play loop — the documented baseline is `TURN_TIMEOUT_MS=3000`; the suite now reports the server profile and the launcher warns when off-baseline.
4. **Timer-suite flake at 400ms**: the post-trump auto-play check used a fixed `TURN_TIMEOUT_MS+400` sleep — scheduling jitter at the fastest config could eat the margin. It now polls until the state changes (deadline `3×TURN_TIMEOUT_MS+1500`), making it immune to timer-granularity jitter at any config.

## Files touched

- `artifacts/api-server/src/middlewares/rate-limit.ts` — named budgets + profiles
- `artifacts/api-server/src/routes/hokm.ts` — 5 limiter call sites, health-stats profile + timer config fields
- `artifacts/api-server/src/routes/index.ts` — global limiter call site
- `lib/api-spec/openapi.yaml`, `lib/api-zod/src/generated/api.ts` — `rateLimitProfile` on HealthStats
- `scripts/smoke-multiplayer.mjs`, `scripts/load-test.mjs`, `scripts/test-timers.mjs`, `scripts/smoke-admin.mjs`, `scripts/run-test-suite.sh` (new)
- `replit.md`, `docs/phase-10-report.md` — references
