# Phase 12 — Production Render & Neon Verification

**Date:** 2026-09-12 · **Status:** 🟡 In progress — local production-path verification complete; cloud deployment pending credentials

Phase 12 is the production verification pass: deploy to Render, attach a fresh
Neon Postgres, and prove the whole stack — schema, sessions, live connections,
Telegram bot, backups — works in the cloud, not just in the sandbox.

## Verified locally (production path, real persistence)

- **Fresh-database schema apply** — a brand-new `hokm_phase12` database was
  created and migrated via the exact command Render runs at boot
  (`pnpm --filter @workspace/api-server run migrate`). Result: **19/19 tables**,
  an exact 1:1 match with the bundled migration, covering every family:
  rooms/members, players (profiles, sessions, achievements, friends, missions ×2,
  notifications, rewards), matches + records, economy (transactions,
  shop_inventory), moderation (abuse_reports, audit_logs), clans, tournaments.
- **DB-backed server** — booted with `DATABASE_URL` + `NODE_ENV=production`;
  the startup health check reports "Database health check passed: 19/19 tables
  present" and "Database persistence enabled" (the Phase 8 fail-fast working).
- **Full multiplayer smoke suite against the DB-backed server: 128/0.**
  Live persistence confirmed mid-run: 11 sessions, 11 profiles, 73
  transactions, 2 matches, 1 match record written as the suite played.
- **Sessions** — real JWTs issued and persisted (`player_sessions` rows for
  every login; verified both during the run and on the restored copy).
- **Telegram settings (real bot, live API)** — `@Hokmgamebbot` verified via
  `getMe`; no webhook (long-polling mode, as the blueprint requires);
  `getWebhookInfo` clean; bot commands (/start /rooms /profile /shop) registered
  with Persian descriptions; **no competing poller** (getUpdates free → nothing
  else is deployed against this token).
- **Restart-resume (Render sleep/restart simulation)** — server killed and
  rebooted against the DB: the bot re-acquires Telegram polling immediately on
  boot. A Render free-tier sleep→wake runs this same boot path
  (migrate → start → poll), so the bot resumes responsiveness after wake.
- **Backup → restore → test database** — `scripts/backup-db.sh` produced a
  432 KB plain-SQL dump of the live smoke data; `scripts/restore-db.sh` rebuilt
  it into a fresh `hokm_restore_test` database; **all 19 tables restored with
  identical row counts**; the restored database boots the server cleanly
  (19/19 health check) and issues real JWTs.
- **VITE_API_URL wiring** — the blueprint wires `VITE_API_URL` on
  `hokm-arena-web` from the API service's host via `fromService`; the
  single-service fallback (API serving the built frontend with SPA fallback)
  was also verified live. Live cross-origin confirmation happens post-deploy.

## Pending — cloud verification (blocked on credentials)

1. Deploy `hokm-arena-api` + `hokm-arena-web` to Render (blueprint in
   `render.yaml`).
2. Attach a fresh **Neon** free-tier Postgres as `DATABASE_URL`.
3. Confirm schema auto-applies on Render's boot migrate step.
4. Confirm `VITE_API_URL`, SSE live updates, and sessions against the live URL.
5. Backup the Neon database and restore it into a Neon test branch.
6. Verify the bot survives a Render service restart (sleep→wake → polling
   resumes).

### Findings so far

- The production boot path is proven end-to-end locally — everything except
  the Neon/Render services themselves has been exercised against real
  persistence and the real Telegram API.
- Sandbox note: `DATABASE_URL` connections need a password (scram auth) —
  the local cluster now has one; Neon connection strings already include it.
