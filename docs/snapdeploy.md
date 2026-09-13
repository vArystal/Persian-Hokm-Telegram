<!-- SUPERSEDED: use docs/deploy.md for the current single-service deploy. -->

# SnapDeploy Deployment Guide — Hokm Arena (single container)

This is the **cardless** production path: one free SnapDeploy container runs the
whole app (API + frontend in one Node process), with the database on Neon's
free tier. Total cost: **$0**, no credit card anywhere.

Why it works with auto-sleep: the app was built for it —
- `migrate.mjs` runs on boot, then the API rehydrates all live matches from
  Postgres — `game_rooms`, `room_members`, `game_matches` (verified in Phase 8
  with backup/restore cycles).
- The Telegram bot re-attaches `getUpdates` polling on every boot and drains
  the queue Telegram held while the container slept (verified in Phase 12 prep:
  messages sent while the server was down are delivered after restart).
- Free tier: 4 containers, 512 MB RAM each, auto-sleep after 15 min idle,
  auto-wake on request in ~60 s, free SSL subdomain, 10 deploys/day.

---

## What you need before starting

1. **SnapDeploy account** — https://snapdeploy.dev → *Get Started Free* (no card).
2. **Neon Postgres project** — https://console.neon.tech → *Create project* →
   copy the **connection string** (`postgres://…?sslmode=require`). No card
   asked on the free plan. Neon auto-suspends idle computes; the first request
   after a pause takes a few seconds to wake — that's normal.
3. **Telegram bot token** — the existing Hokm Arena bot token from BotFather.
4. **Your Telegram numeric user id** — for admin rights (message
   `@userinfobot` on Telegram to get it, or check an existing admin setup).

---

## Deploy — step by step (≈5 minutes)

1. **SnapDeploy dashboard → Create container** → choose **GitHub** as source.
2. **Authorize GitHub** and pick the repository
   `vArystal/Persian-Hokm-Telegram`, branch `main`.
3. The platform auto-detects the **`Dockerfile` in the repo root** — keep it
   ("Custom Docker" / use existing Dockerfile). Do not let it generate a
   different one.
4. **Add environment variables** (exact names, copy values carefully):

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | your Neon connection string, keep `?sslmode=require` |
   | `TELEGRAM_BOT_TOKEN` | the bot token from BotFather |
   | `SESSION_SECRET` | any long random string (see below) |
   | `ADMIN_IDS` | your Telegram numeric id (comma-separated for more admins) |
   | `TELEGRAM_WEB_APP_URL` | leave unset now; set to the deployed URL after step 6 |
   | `RATE_LIMIT_PROFILE` | `production` (default; optional) |
   | `NODE_ENV` / `TELEGRAM_BOT_MODE` / `PORT` | already baked in / injected — do not set |

   Generate a session secret locally with:
   `openssl rand -hex 32`

5. **Deploy.** First build takes a few minutes (pnpm install + builds).
   The container runs migrations automatically before starting the server.
6. **Copy the assigned URL** (`https://<name>.onrender…`-style subdomain —
   whatever SnapDeploy assigns, e.g. `https://hokm-arena-xxxx.snapdeploy.app`).
   Then set `TELEGRAM_WEB_APP_URL` to that URL in the container's env vars
   (so bot messages link to the mini app) and redeploy.

---

## Post-deploy verification checklist

Run against the live URL:

```bash
curl -s https://<your-subdomain>/api/healthz        # → {"status":"ok",...}
curl -s https://<your-subdomain>/api/health/stats   # → rate limit profile: production
```

Then, in Telegram:

- Send `/start@<bot>` (or open the mini app) → the bot must respond even
  after the container was asleep (cold wake adds ~60 s; Telegram queues
  messages in between — they arrive on wake).
- Create a room, join with a second account, play a hand → SSE updates flow.
- Let it sleep 15+ minutes, then send a message → it should wake, rehydrate,
  and answer.

## Neon backup/restore (same as local, verified)

- Backup: `pg_dump "$DATABASE_URL" -Fc -f hokm-backup.dump`
- Restore: `pg_restore -d "$DATABASE_URL" --clean --if-exists hokm-backup.dump`
- The server rehydrates all live rooms and matches from `game_rooms`,
  `room_members`, and `game_matches` on boot; the full 19-table schema is
  created by `migrate.mjs` automatically on container start.

## Operational notes

- **512 MB RAM** is enough for the API (measured well under it with SSE +
  polling active). The Vite build runs on SnapDeploy's build machine, not the
  container, so build memory is not a constraint.
- **10 deploys/day** on the free tier is plenty for this project's cadence.
- If the bot must be online 24/7 (not just when players are active),
  SnapDeploy's Always-On is $12/container/month — or keep free and accept
  the ~60 s cold wake; the game is playable either way.
- The Dockerfile bakes `TELEGRAM_BOT_MODE=polling` and `NODE_ENV=production`.
  No webhook setup is needed for the bot.
