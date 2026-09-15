# Hokm Arena — Base44 Dev Environment

## Architecture

pnpm monorepo with three workspace areas:

- **`artifacts/hokm-arena`** — Vite 7 + React 19 SPA (Persian-first, RTL). Dev server on port 3000 with live reload. Requires `PORT` and `BASE_PATH` env vars to start (vite.config.ts throws without them). `VITE_API_URL` sets the API base URL (defaults to same-origin `''`).
- **`artifacts/api-server`** — Express 5 API. No live-reload dev server: the `dev` script runs `esbuild` once then starts. To pick up backend changes, rebuild + restart the `api` compose service. Requires `PORT` env. `DATABASE_URL` is optional in dev (falls back to in-memory) but provided here via local Postgres for full functionality.
- **`lib/db`** — Drizzle ORM + PostgreSQL. Migrations live in `lib/db/drizzle/` and are copied into `artifacts/api-server/dist/drizzle` during the API build. Run `pnpm --filter @workspace/api-server run migrate` after building.

## Running

```
docker compose -f docker-compose.base44.yml up -d --build
```

- `deps` one-shot service runs `pnpm install --frozen-lockfile`; `api` and `web` wait for it.
- `api` builds → migrates → starts, exposed on host port 8000 (internal 8080).
- `web` (Vite dev) exposed on host port 3000.
- PostgreSQL 16 runs as a compose service with healthcheck.

## Auth

Bearer-token based (not cookies). Login returns a token stored in `localStorage`; sent via `Authorization: Bearer` header. SSE streams pass the token as `access_token` query param. Guest login is enabled by default (`ALLOW_GUEST_AUTH` not `false`) — no Telegram needed to play. Telegram bot/login is optional, enabled by `TELEGRAM_BOT_TOKEN`.

## Key env vars

| Var | Required | Notes |
|-----|----------|-------|
| `PORT` | yes (both) | Vite and API each need it |
| `BASE_PATH` | yes (web) | Vite base path, use `/` |
| `DATABASE_URL` | no (dev) | Postgres connection string; without it the API runs in-memory |
| `SESSION_SECRET` | no | Falls back to random (sessions lost on restart) |
| `VITE_API_URL` | no (web) | API public URL for cross-origin; defaults to same-origin |
| `TELEGRAM_BOT_TOKEN` | no | Enables Telegram login + polling bot |
| `ALLOW_GUEST_AUTH` | no | Set to `false` to disable guest login |

## Gotchas

- `pnpm-workspace.yaml` sets `minimumReleaseAge: 1440` (1-day supply-chain delay). `--frozen-lockfile` bypasses resolution so this doesn't block installs from the lockfile.
- The API server has **no watch mode** — edit source, then `docker compose -f docker-compose.base44.yml restart api` to rebuild and restart.
- The frontend has live reload via Vite HMR.
- `vite.config.ts` loads Replit-specific plugins only when `REPL_ID` is set — not set here, so they're skipped.
- Workspace lib packages (`api-client-react`, `api-zod`, `db`) are consumed from source (no build step); esbuild bundles them for the API, Vite transpiles them for the frontend.
- `cors()` is enabled with default settings (all origins) — bearer-token auth works cross-origin without credentials.
