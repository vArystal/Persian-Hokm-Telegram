# Hokm Arena — Production Deploy Guide (canonical)

**ONE service. ONE container. ONE process.** The Dockerfile builds the
API *and* the web app; the API serves the SPA with fallback routing and
runs the Telegram bot. You never need a second service — a second one
would also fight over the bot token. This guide supersedes
`snapdeploy.md`, `render-telegram.md` and `deploy-free.md`.

**Do not scale horizontally** (multiple replicas / PM2 cluster / `WEB_CONCURRENCY>1`):
the rate limiter, SSE tickets and the live room/match state are in-process
by design. Extra processes would each keep their own budgets (limits
silently multiply per replica) and split the game state, and two processes
cannot both poll the same bot token. A production boot now refuses to
start when a multi-process environment is detected (finding #8). Scale
vertically instead.

## What you need (all free tier)

- GitHub repo `vArystal/Persian-Hokm-Telegram` (branch `main`)
- A Postgres connection string (Neon free tier)
- A Telegram bot token (from @BotFather)
- Your Telegram numeric user ID (for `ADMIN_IDS`)

## Railway — click by click

1. New Project → **Deploy from GitHub repo** → pick `Persian-Hokm-Telegram`,
   branch `main`. Railway detects the Dockerfile automatically.
   Name the service **`hokm-arena`** (the public URL is derived from it).
2. Do **not** set a custom Start command — the Dockerfile CMD
   (`migrate && start`) is correct and self-checks everything on boot.
3. Variables tab → **Bulk edit** → paste the block from `docs/deploy.env`
   (or the one your agent prepared for you) → Apply.
   `PORT=3000` is included on purpose: it aligns the app, the Dockerfile's
   `EXPOSE 3000`, and Railway's healthcheck target on the same port.
4. Settings → Healthcheck path: `/api/healthz` (Railway usually picks it up
   from the EXPOSE/healthcheck convention; verify it is set).
5. Deploy. Watch the logs — a healthy boot prints, in order:
   - `[boot] api-server starting …` + `[boot] env check` (all four vars must say `set`)
   - `Schema migrations applied` (no-op when DB is already at head)
   - `Database health check passed: 19/19 tables present`
   - `Server listening`
   - `Telegram bot polling started`
6. First boot fails only if an env var is missing — the `[boot] env check`
   line names it. Fix the variable, redeploy.
7. After the service is live, set `TELEGRAM_WEB_APP_URL` to the public URL
   (e.g. `https://hokm-arena-production.up.railway.app`) so the bot's Mini App
   button opens the game. Redeploy once more.

## Render (alternative)

Import the repo and pick **Blueprint** — `render.yaml` in the repo root
defines the same single service (docker runtime, `/api/healthz` healthcheck).
Render injects `PORT=10000`; the app listens on `$PORT` wherever it runs.

## Post-deploy verification

```bash
curl https://<your-url>/api/healthz        # {"status":"ok"}
curl https://<your-url>/api/health/stats   # {"rateLimitProfile":"production",...}
```

Then open the public URL in a browser (the SPA should load), and message
the bot on Telegram — it should respond within a second or two.
