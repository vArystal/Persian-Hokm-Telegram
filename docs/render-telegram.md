<!-- SUPERSEDED: the two-service flow below is historical. Use docs/deploy.md — ONE service serves everything. -->

# Render free-tier launch guide

This project is prepared for a small free-tier demo with two Render services:

- `hokm-arena-api`: Express API plus the Telegram bot polling loop.
- `hokm-arena-web`: static Vite frontend.

The blueprint is in the repository root as `render.yaml`.

Since Phase 3, the API service can also host the built frontend directly
(`vite build` output is served by the Express server with SPA fallback), so a
single service is enough for a minimal free-tier deployment. The two-service
blueprint remains the default.

Phase 3 added real player accounts (Telegram + guest), real 4-player
rooms, a server-authoritative match engine, SSE live updates and presence
(`docs/phase-3-report.md`).

Phase 4 (final) added live table chat, a quick-match queue that auto-starts a
table once four players wait, a live-tables list with spectating, and
persistent daily-reward streaks (`docs/phase-4-report.md`).

After deploying Phase 4, run the database migration once so the new
`player_rewards` table is created:

```text
pnpm --filter @workspace/db run push
```

(Only when `DATABASE_URL` is set; without it the server runs in-memory.)

## 1. Create the Telegram bot

1. Open Telegram and message `@BotFather`.
2. Run `/newbot`.
3. Choose a display name, then a username ending in `bot`.
4. Copy the token into Render as the secret `TELEGRAM_BOT_TOKEN`.
5. Do not commit the token, put it in chat, or add it to `.env` files checked into Git.

The bot uses long polling, so no Telegram webhook is required for this free-tier build.

## 2. Deploy the Render Blueprint

1. Push this repository to GitHub or GitLab.
2. In Render, choose **New → Blueprint**.
3. Select the repository and approve `render.yaml`.
4. Enter the secret value for `TELEGRAM_BOT_TOKEN`.
5. Let both services deploy.
6. Copy the public URL of `hokm-arena-web`.
7. Set `TELEGRAM_WEB_APP_URL` on `hokm-arena-api` to that URL.
8. Redeploy the API service.

`VITE_API_URL` is wired from the API service in the Blueprint. If Render shows it without the `https://` scheme, edit the web service environment variable to the complete API URL, for example:

```text
https://hokm-arena-api.onrender.com
```

## 3. Run the bot

Open the bot in Telegram and send:

```text
/start
```

Implemented commands:

- `/start` — welcome screen and Mini App button
- `/rooms` — open-room summary
- `/profile` — player summary
- `/shop` — shop summary

The inline buttons work without any paid Telegram service. The Mini App button only appears after `TELEGRAM_WEB_APP_URL` is set.

## 4. Free-tier limitations

This is a complete playable 13-card demo deployment, not a 24/7 production service:

- Render free web services can sleep after inactivity.
- When the API sleeps, Telegram polling pauses until the service wakes.
- Without `DATABASE_URL`, rooms, balances, cosmetics, and matches reset after a restart or sleep.
- With `DATABASE_URL`, player profiles and match snapshots persist; room history, inventory ownership, and full matchmaking persistence are still production upgrades.
- The API and bot are intentionally in one process to avoid requiring a paid background worker.
- A persistent database, always-on bot worker, and Telegram Stars payments belong in the production upgrade.

## 5. Local run

Install and start the current Replit workflows:

```bash
pnpm install
pnpm --filter @workspace/api-server run dev
pnpm --filter @workspace/hokm-arena run dev
```

To run the bot locally, provide the token through the environment/secrets UI and set:

```text
TELEGRAM_BOT_MODE=polling
TELEGRAM_WEB_APP_URL=https://your-public-frontend.example
```

The API must receive a `PORT` value. Vite also requires `BASE_PATH` and `PORT`. For persistence, also provide a PostgreSQL `DATABASE_URL`; the API automatically falls back to memory when it is absent. Optional match tuning (defaults in parentheses): `TURN_TIMEOUT_MS` (30000 ms) per turn before the server auto-plays for an AFK player, `HAND_BREAK_MS` (5000 ms) pause between hands of the same match, and `HANDS_TO_WIN` (7) hands needed to win a match.

## 6. Deployment smoke checks

After Render deploys, check:

```bash
curl https://your-api-host.onrender.com/api/healthz
curl https://your-api-host.onrender.com/api/tables/arena-table/state
curl https://your-api-host.onrender.com/api/shop/catalog
```

Expected health output:

```json
{"status":"ok"}
```
