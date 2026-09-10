# Hokm Arena

A Persian-first Telegram Hokm arena with live rooms, player progression, daily rewards, rankings, and a polished table experience.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 8080 in the current workflow)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only; run once after deploying Phase 4 to create `player_rewards`)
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
- `artifacts/api-server/src/routes/hokm.ts` — room, profile, lobby, ranking, daily reward, server-authoritative table, and cosmetics API.
- `artifacts/api-server/src/telegram/bot.ts` — optional Telegram polling bot enabled by `TELEGRAM_BOT_TOKEN`.
- `lib/api-spec/openapi.yaml` — source of truth for the shared API contract.
- `render.yaml` — free-tier Render Blueprint for the API/bot and static frontend.
- `docs/render-telegram.md` — Render, BotFather, environment variable, and smoke-test instructions.

## Architecture decisions

- The current game core uses a server-driven 52-card deal with 13 cards per player, follow-suit validation, rotating trick leaders, automatic AI turns, visible partial tricks, server-sent table events, persistent match snapshots when `DATABASE_URL` is available, and a rematch reset.
- The UI is RTL-first and uses Persian visual cues while keeping route and API identifiers stable for future English/localized surfaces.
- The API currently uses small in-memory fixtures so the lobby is useful immediately; persistent economy and player data will move to PostgreSQL in the economy phase.

## Product

The finished product includes an RTL lobby, persistent daily-reward streaks, open-room browsing and creation, ranking preview, player progression profile, a playable 52-card/13-trick table with legal follow-suit play, rotating leaders, and live table events; real Telegram/guest accounts, server-authoritative 4-player matches with redacted views, SSE live updates and presence, rematch support; live table chat with rate limiting, a quick-match queue that auto-starts a table once four players wait, a live-tables list with spectating; a rotating cosmetics shop with ownership and purchases; an optional Telegram polling bot; and a single-service Render free-tier deployment blueprint.

## User preferences

- The user prefers English-only responses.

## Gotchas

- After changing `lib/api-spec/openapi.yaml`, run `pnpm --filter @workspace/api-spec run codegen` before consuming generated hooks or schemas.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
