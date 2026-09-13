<!-- SUPERSEDED: use docs/deploy.md for the current single-service deploy. -->

# Deploying Hokm Arena for Free — Runbook

The whole game deploys on free tiers with **no credit card**. Two options:

## Option A — SnapDeploy single container (recommended — fully cardless)

One free container runs the entire app (API + frontend in a single Node
process, Dockerfile at the repo root). Step-by-step:
**see [`snapdeploy.md`](snapdeploy.md)** — it is the current recommended path.

> Render's API now requires billing info on the account before creating
> services, so Option B below only works if that changes (or you add a card).

## Option B — Render Blueprint (legacy)

`render.yaml` already describes everything (API service + static frontend).

1. Push this repo to GitHub.
2. On [render.com](https://render.com) → **New → Blueprint** → pick the repo.
3. Create a free Postgres: [Neon](https://neon.tech) (free tier, no card) →
   copy the connection string.
4. In the Blueprint env screen set:
   - `DATABASE_URL` — the Neon connection string
   - `SESSION_SECRET` — any long random string
   - `TELEGRAM_BOT_TOKEN` — from [@BotFather](https://t.me/BotFather) (optional; enables the polling bot)
   - `ADMIN_IDS` — your Telegram numeric id (comma-separated for more admins)
5. Deploy. Verify with `curl https://<service>.onrender.com/api/healthz`.

Detailed BotFather + webhook notes: see `docs/render-telegram.md`.

> Free Render services sleep after ~15 min idle; the first request after
> sleep takes a few seconds to wake. The Telegram polling bot keeps a real
> server awake while it runs.

## Option B — Any Node host

```bash
pnpm install
pnpm --filter @workspace/api-spec run codegen
pnpm --filter @workspace/api-server run build
pnpm --filter @workspace/api-server run migrate-and-start   # env: PORT, DATABASE_URL, ...
# (migrate-and-start applies the Drizzle schema, then boots the API — in
# production the startup health check fails fast if the DB or tables are missing)
```

The frontend in `artifacts/hokm-arena` builds with Vite (`pnpm --filter
@workspace/hokm-arena run build`) and is a static bundle — host the `dist/`
folder anywhere (Render static site, Netlify, GitHub Pages). Point it at the
API with `VITE_API_URL`.

## Operations runbook

- **Health** — `GET /api/healthz` (liveness) and `GET /api/health/stats`
  (uptime, request/error counters, open rooms, online players, memory).
- **Backups** — `DATABASE_URL=... ./scripts/backup-db.sh` → plain-SQL dump in
  `backups/`. Schedule it daily (cron / GitHub Action) and keep a week.
- **Restore** — `DATABASE_URL=... ./scripts/restore-db.sh backups/<file>.sql`,
  then restart the API server so it rehydrates state.
- **Banning a player** — mint an admin session (`ADMIN_IDS` env), then
  `POST /api/admin/players/<id>/ban`. Banned players are rejected at auth.
- **Admin actions are audited** — `GET /api/admin/audit` lists them.

## Telegram Mini App manual test checklist

Run through this after any deploy (2–5 min):

1. Open the bot → **Menu Button → Open App**; lobby loads RTL, Persian intact.
2. Daily reward claim → streak counter grows; reload keeps it.
3. Create room → share code → join from a second Telegram account → start match.
4. Play a full hand to 7; settlement toast shows coins/XP/rating.
5. Quick match with bots → match starts within seconds, timers auto-play AFK.
6. Chat a normal message → delivered; chat profanity → rejected or masked.
7. Shop → buy an avatar → it equips and survives reload.
8. Mini App on a small phone (≤ 360px): lobby, table, and profile stay usable.

## Rate limit reference

- Global: 600 req/min per IP (env `RATE_LIMIT_GLOBAL_MAX`).
- Room create 10/min, quick-match join 15/min, tournament join 5/min,
  shop purchase 20/min, abuse report 10/min per player.
- Chat: burst limiter (5 per 10s) plus a profanity filter.
