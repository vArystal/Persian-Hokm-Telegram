# Phase 25 — Admin Analytics + GDPR (Data Export & Account Deletion)

**Date:** 2026-09-15 · **Status:** ✅ Complete — 273/273 smoke checks green on a fresh DB; web UI verified in a real browser

Phase 25 added two production-operations features: a Tehran-timezone admin
analytics dashboard API (DAU, matches per day, average session length) and full
GDPR data-subject rights — one-click profile data export and permanent account
deletion — with a matching privacy card in the Mini App profile page.

## Admin analytics

- `lib/analytics.ts` (api-server): computes over player_sessions,
  match_records and room events using the existing Tehran day helper —
  DAU (distinct authenticated sessions per day), matches played per day
  (ranked only), and average session length in minutes.
- `GET /api/admin/analytics?days=N` (admin-only, 403 for regular players)
  returns `{ days, daily: [...], totals }`.
  Smoke asserts a non-admin request 403s and that the payload covers 7
  Tehran days with correct shapes.

## GDPR — export & delete

- `lib/gdpr.ts` (api-server):
  - `exportPlayerData()` — parallel reads across every player-owned table
    (profile, sessions, transactions, inventory, achievements, missions,
    rewards, wheel spins, referrals both sides, notifications, partnerships,
    friends, season-pass progress/claims/premium, clans, tournaments, match
    records via jsonb `?` operator, rooms, abuse reports, audit logs).
  - `deletePlayerData()` — transactional wipe of all of the above plus the
    player row itself; returns a per-section deleted-count report.
- Routes (auth-required, zod-validated, rate-limited):
  - `GET /api/profile/export` — full JSON dump (playerId + exportedAt).
  - `DELETE /api/profile/delete` — `{ ok, deleted: {...counts} }`; the
    session token is revoked so the old token 401s afterwards.
- Deletion is recorded in the audit log as `profile.delete`.

## Web UI (Mini App)

- `PrivacyCard` on the Profile page (`section-privacy`, fa/en keys):
  - "دریافت فایل داده‌ها" downloads `hokm-data-<playerId>.json` via a Blob.
  - "حذف حساب من" reveals an explicit destructive confirm
    (`button-delete-account` + cancel); on success the client drops the
    stored token and reboots into the login gate.
- i18n: `privacy.*` strings added to the fa catalog and the EN map in
  `i18n.tsx`.

## Spec & codegen

- `openapi.yaml` extended (AdminAnalytics, ProfileExport, ProfileDeleteReport
  + nested export item schemas); api-zod + api-client-react regenerated.
  No hand-edits to generated files (Phase 24 lesson).

## Verification

- `run-smoke.sh --fresh-db`: 273/273 passed — analytics coverage,
  export completeness (sessions, 12 transactions, match record, pass
  claims + premium unlock), delete report counts, old-token 401,
  export-after-delete 401, double-delete 401, audit `profile.delete`.
- Browser (playwright): privacy card renders on /profile, confirm flow
  toggles correctly, export downloads `hokm-data-guest-*.json`.

## Gotchas found

1. **pg `$1` used twice != two parameters.** Queries like
   `WHERE player_a_id = $1 OR player_b_id = $1` take **one** bind value;
   passing `[playerId, playerId]` fails at runtime with
   `bind message supplies 2 parameters, but prepared statement requires 1`.
   All 8 affected queries in `gdpr.ts` fixed to pass a single value.
2. The EN i18n strings for `privacy.*` first landed inside the `FA_EXTRA`
   dict (English text would have leaked into the fa locale) — moved into the
   real `EN` map in `i18n.tsx`.
3. `pnpm run build` (root, parallel) aborts sibling builds when the web
   build fails on missing `PORT`/`BASE_PATH`; build the web app with
   `PORT=8080 BASE_PATH=/` and packages individually for a clean signal.
