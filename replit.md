# Hokm Arena

A Persian-first Telegram Hokm arena with live rooms, turn timers, player progression (daily + weekly missions, seasons, achievements), stakes, clans, weekly tournaments, ranked matchmaking, match replay, Telegram Stars shop, and a polished table experience.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 8080 in the current workflow)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only; run after each phase that adds tables)
- `TELEGRAM_BOT_TOKEN=… TURN_TIMEOUT_MS=8000 node scripts/smoke-run` — full end-to-end smoke (see `scripts/`)
- `scripts/smoke-multiplayer.mjs` — the 100+ assertion multiplayer/e2e suite covering Phases 1–6 (auth, staked matches, timers, spectator/chat guards, settlement, ledger, seasons, weekly missions, clans, weekly tournament, replay, Stars, ranked quick-match)
- `scripts/test-timers.mjs` — focused Phase 9 turn-timer suite (auto-trump/auto-play on timeout, timeout settlement, timer cleanup on game end / force-close / room-empty); boot the server with small `TURN_TIMEOUT_MS`/`HAND_BREAK_MS` and pass the same values to the script
- `scripts/smoke-admin.mjs` — separate admin smoke test; requires Telegram configuration (`TELEGRAM_BOT_TOKEN` + `ADMIN_IDS` on both the server and the script) and refuses to run otherwise
- `scripts/run-test-suite.sh` — one-command harness; verifies the server's live config from /health/stats (profile + turnTimeoutMs), runs smoke (test profile), timer suite (only when turnTimeoutMs<1000, else skips with restart instructions), and admin smoke (when Telegram secrets are present); `SUITES=smoke,timers,admin` selects suites
- `RATE_LIMIT_PROFILE=test` — server env that relaxes the happy-path rate budgets for the harness while keeping `reports.create` at production limits (the deliberate 429 check must still fire); the active profile is reported by `GET /api/health/stats`
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/hokm-arena/src/App.tsx` — routed lobby, room browser, table, profile, and rankings experience.
- `artifacts/hokm-arena/src/index.css` — Persian night-game visual system, RTL foundation, and table motion styles.
- `artifacts/api-server/src/routes/hokm.ts` — room, profile, lobby, ranking, rewards, economy (stakes/ledger/Stars), seasons, weekly missions, clans, weekly tournament, replay, server-authoritative table, cosmetics, abuse reports, admin controls, audit, and health-stats API.
- `artifacts/api-server/src/lib/moderation.ts` — Persian/English chat profanity filter (reject severe, mask mild).
- `artifacts/api-server/src/middlewares/rate-limit.ts` — sliding-window limiter (global + per-endpoint buckets).
- `artifacts/api-server/src/lib/economy.ts` — seasons, weekly missions, clans, tournament state machines.
- `docs/phase-7-report.md` — latest phase report (security, moderation, admin, monitoring); `docs/phase-6-report.md` and `docs/phase-7-plan.md` close the blueprint to 100%.
- `scripts/smoke-multiplayer.mjs` — crash-safe end-to-end suite (complete summary even on mid-suite failure); `scripts/load-test.mjs` — concurrent-load benchmark that reports 429 throttles as expected behavior under production limits.
- `scripts/backup-db.sh` / `scripts/restore-db.sh` — database backup and recovery.
- `docs/deploy-free.md` — free-tier deployment + operations runbook + Mini App test checklist.
- `artifacts/api-server/src/telegram/bot.ts` — optional Telegram polling bot enabled by `TELEGRAM_BOT_TOKEN`.
- `lib/api-spec/openapi.yaml` — source of truth for the shared API contract.
- `render.yaml` — free-tier Render Blueprint for the API/bot and static frontend.
- `docs/render-telegram.md` — Render, BotFather, environment variable, and smoke-test instructions.

## Architecture decisions

- The current game core uses a server-driven 52-card deal with 13 cards per player, follow-suit validation, rotating trick leaders, automatic AI turns, visible partial tricks, server-sent table events, persistent match snapshots when `DATABASE_URL` is available, and a rematch reset.
- The UI is RTL-first and uses Persian visual cues while keeping route and API identifiers stable for future English/localized surfaces.
- Matches are a full competitive format: hands auto-redeal until one team takes 7 (HANDS_TO_WIN); turn timers (TURN_TIMEOUT_MS) auto-pick trump and auto-play for AFK players, and end-of-match settlement pays coins/XP/rating plus achievements, daily missions, notifications, match history, and friends (PostgreSQL-backed when DATABASE_URL is set, in-memory otherwise).

## Product

The finished product includes an RTL lobby, persistent daily-reward streaks, open-room browsing and creation, a real rankings board, player progression profile, a playable 52-card/13-trick table with legal follow-suit play, rotating leaders, and live table events; real Telegram/guest accounts, server-authoritative 4-player matches with redacted views, SSE live updates and presence; live table chat with rate limiting, a quick-match queue that auto-starts a table once four players wait, a live-tables list with spectating; a full match format (first to 7 hands) with auto-redeals, AFK turn timers that auto-play, and end-of-match settlement feeding coins, XP, rating, achievements, daily missions, a notification feed, match history, and friends; a rotating cosmetics shop with ownership and purchases; chat moderation and abuse reporting; admin controls (report review, room force-close, ban/unban, currency grants) with a full audit trail; global and per-endpoint rate limiting; health monitoring stats with structured error logging; and a single-service Render free-tier deployment blueprint with database backup and recovery scripts.

## User preferences

- The user prefers English-only responses.

## Gotchas

- After changing `lib/api-spec/openapi.yaml`, run `pnpm --filter @workspace/api-spec run codegen` before consuming generated hooks or schemas.
- Restart the dev server before each smoke run — cross-run state (rankings, tournament points) makes the suite flaky against a used server; the clean baseline is a fresh boot with `RATE_LIMIT_PROFILE=test TURN_TIMEOUT_MS=3000 ADMIN_IDS=700000001 TELEGRAM_BOT_TOKEN=smoke-test-bot-token` (and `SMOKE_TURN_TIMEOUT_MS=3000` for the smoke script).
- Phase 9 timer rules: a hand or match finished by a timeout auto-play settles through the same hooks as a manual play; `TURN_TIMEOUT_MS<=0` disables turn timers; `/health/stats` exposes `activeTurnTimers`/`activeHandTimers` for cleanup verification (see docs/phase-9-report.md).
- The global rate limit ceiling is `RATE_LIMIT_GLOBAL_MAX` (default 600/min per IP) — raise it when load testing.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details

## Sandbox env hazards

Three traps that make local verification lie. Check all three before trusting any DB-backed test result.

- **Postgres can die silently with a stale pid.** `pg_lsclusters` may show `down` between
  turns with no error in your session. A server booted while pg is down falls back to
  in-memory mode and API tests still "pass" (dedupe windows collapse, guests don't
  persist). Before any DB-backed verification: `pg_ctlcluster 15 main status`, start it
  if down, check the server log for `Database persistence enabled`, and re-seed fixtures
  after a restart (seeded rows die with the cluster).
- **Port 8080 gets held by leftover processes.** A stale `dist/index.mjs` from a previous
  run makes `run-smoke.sh` die with EADDRINUSE — or worse, smoke silently runs against
  the WRONG instance (wrong env → matches stall, bogus admin token → hash_mismatch).
  Kill stragglers via a `/proc` cmdline scan before booting; relaunch and
  `curl /api/healthz` before reuse.
- **An inherited `SESSION_SECRET` masks fail-fast tests.** The sandbox shell exports
  `SESSION_SECRET` (and `DATABASE_URL`), so `env NODE_ENV=production node ...` boots fine
  and hangs instead of failing. For missing-env boot checks always use
  `env -u SESSION_SECRET` (and unset any other key under test).
