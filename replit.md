# Hokm Arena

A Persian-first Telegram Hokm arena with live rooms, player progression, daily rewards, rankings, and a polished table experience.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 8080 in the current workflow)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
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

- The fast launch build uses a server-driven five-trick quick match with lightweight AI replies and server-sent table events; the full 13-card ruleset remains a later gameplay upgrade.
- The UI is RTL-first and uses Persian visual cues while keeping route and API identifiers stable for future English/localized surfaces.
- The API currently uses small in-memory fixtures so the lobby is useful immediately; persistent economy and player data will move to PostgreSQL in the economy phase.

## Product

The current phase includes an RTL lobby, daily reward claim, open-room browsing and creation, ranking preview, player progression profile, a playable five-trick quick match with server-backed AI replies and live table events, table chat, a rotating cosmetics shop with ownership and purchases, an optional Telegram polling bot, and a Render free-tier deployment blueprint.

## User preferences

- The user prefers English-only responses.

## Gotchas

- After changing `lib/api-spec/openapi.yaml`, run `pnpm --filter @workspace/api-spec run codegen` before consuming generated hooks or schemas.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
