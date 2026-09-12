# Phase 10 — Telegram & admin acceptance report

Date: 2026-09-12 · Scope: bot-token/admin-ID secrets, Telegram Mini App initData
authentication, and the complete admin moderation flow.

## 1. Secrets configuration

`TELEGRAM_BOT_TOKEN` and `ADMIN_IDS` are no longer passed on the command line —
they live in the encrypted secret store (`.agents/.env` in this workspace; on
Render they are the `sync: false` dashboard variables from `render.yaml`). The
server reads them from `process.env`, and the acceptance script sources the
same store, so the API and the tests always validate against the identical
token. The configured admin is the real Telegram account (`tg-5866465296`).

- Server boot: sources the secret store, passes the values into the API process.
- `pnpm --filter @workspace/api-server run migrate-and-start` on Render uses
  the dashboard-injected equivalents.

## 2. Telegram Mini App initData authentication (`/auth/telegram`)

The server implements Telegram's exact algorithm
(`secret_key = HMAC_SHA256(bot_token, "WebAppData")`, sorted `k=v` pairs
joined by `\n`, constant-time hash comparison, 48-hour `auth_date` window).
Verified against a live server with `scripts/smoke-admin.mjs`:

| Case | Result |
|---|---|
| Correctly signed initData (admin's real Telegram ID) | 200 — session issued for `tg-…` |
| Tampered `hash` field | 401 rejected |
| initData signed with a different bot token | 401 rejected |
| `auth_date` older than 48 h | 401 rejected |
| Admin session resolves `/auth/me` | 200 |

## 3. Complete admin flow — all verified

Run as the real admin account via initData login:

1. **Login** — initData accepted, admin session minted. ✓
2. **Non-admin lockout** — a guest calling `GET /admin/reports` gets 403. ✓
3. **List reports** — the victim's fresh report appears (unresolved). ✓
4. **Resolve report** — `POST /admin/reports/:id/resolve` flips it to
   `resolved` with the admin's resolution text. ✓
5. **Grant coins/gems** — `+250 coins, +3 gems` applied exactly
   (500→750 / 5→8), transaction recorded, player notified. ✓
6. **Ban player** — victim's session immediately rejected with 403
   ("حساب شما توسط مدیریت مسدود شده است"); a *different* fresh Telegram
   user can still log in (bans are per-player, not global). ✓
7. **Unban player** — the same session token works again instantly (200). ✓
8. **Close room** — the victim's room is force-closed; it disappears from the
   lobby and room members receive a Persian closure notification. ✓
9. **Audit logs** — `GET /admin/audit` records every action above with
   actor (`tg-…` admin), target player/room, and metadata:
   `report.resolve`, `player.grant`, `player.ban`, `player.unban`,
   `room.close`. ✓

## 4. Artifacts

- `scripts/smoke-admin.mjs` — the Phase 10 acceptance suite
  (24 checks, deterministic, no timers involved). Run:

  ```bash
  set -a; . /app/.agents/.env; set +a   # or export the two vars
  node scripts/smoke-admin.mjs
  ```

- Final result: **24 passed, 0 failed.**

## 5. Production notes

- On Render the same checks hold: `render.yaml` injects
  `TELEGRAM_BOT_TOKEN` / `ADMIN_IDS` as secret dashboard variables, the
  Mini App sends real Telegram-signed `initData`, and moderation actions
  persist to Postgres (`audit_logs`, `abuse_reports`, `players.banned`).
- Banned players are refused at the auth middleware for every route
  (403 before any handler runs), so the ban covers live sessions, not
  just new logins.
