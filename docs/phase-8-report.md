# Phase 8 — Verification & Persistence

**Date:** 2026-09-12 · **Status:** ✅ Complete (persistence bug fixed & verified live in Phase 9's carry-over)

Phase 8 was the production-verification pass: prove the PostgreSQL/Drizzle persistence
layer actually stores what the API serves, and package the project for free, no-credit-card
deployment.

## What was verified

- **Fresh-database migration:** `hokm_fresh` created from scratch; all 22 tables
  (`player_profiles`, `player_sessions`, `game_matches`, `match_records`, clans,
  missions, transactions, shop, tournaments, reports, audit…) built cleanly from the
  Drizzle migrations with the expected census.
- **Sessions persisted** — `player_sessions` rows appear for every login.
- **Profile persistence was silently broken and is now fixed.** Symptom: the API served
  profiles fine but `player_profiles` stayed empty. Cause: the in-memory `Player` type
  carries `createdAt` as an ISO **string**, and `saveProfile` spread it into drizzle
  `timestamp` columns expecting `Date` objects — every insert threw
  `value.toISOString is not a function` inside a silent `catch`.
  Fix: strip timestamp fields before insert (DB defaults apply).
  Verified live in a DB-backed run: profiles, coins (start + settlement), wins and
  timestamps all land in `player_profiles` (25+ rows from a single timer-test run).
- **Operational tooling present and documented:** `scripts/backup-db.sh`,
  `scripts/restore-db.sh`, `scripts/load-test.mjs`, plus free-deployment runbooks:
  `docs/deploy-free.md` (Render free tier + Neon free Postgres, no credit card)
  and `docs/render-telegram.md` (blueprint deploy).
- **Regression:** full 129-check smoke suite green on the documented clean baseline
  (`TURN_TIMEOUT_MS=3000 ADMIN_IDS=700000001 TELEGRAM_BOT_TOKEN=smoke-test-bot-token`,
  `SMOKE_TURN_TIMEOUT_MS=3000` for the script). Note: keep `HAND_BREAK_MS` at the
  documented default for smoke runs — shortening it raises poll density past the
  Phase 7 rate limits and 429-cascades the suite.

## Deliverable

`Persian-Hokm-Telegram.zip` — the full runnable package (server + bot + web client +
specs + scripts + docs), see `docs/deploy-free.md` for the no-credit-card deploy paths.
