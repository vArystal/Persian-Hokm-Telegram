# Hokm Arena — Phase 3 Delivery Report

**Date:** 2026-09-10 · **Phase:** 3 — Real multiplayer, auth, live presence (from ~35% baseline)
**Status:** Complete · all 27 end-to-end smoke checks passing · full typecheck green

---

## What was delivered

Phase 3 turns the Hokm Arena from a single-player UI shell with hardcoded data into a
real, server-authoritative multiplayer experience inside Telegram.

### 1. Authentication (real)
- **Telegram login:** the API validates `initData` exactly per Telegram's spec
  (HMAC-SHA256, `WebAppData` secret key, sorted `k=v` pairs, 48-hour freshness).
  The web app auto-authenticates inside Telegram WebApp.
- **Guest login:** display-name-only browser play (`ALLOW_GUEST_AUTH=false` disables it).
- **Sessions:** signed HMAC tokens (30-day TTL), delivered as `Authorization: Bearer`
  or `hokm_session` cookie; SSE clients pass `?access_token=` since EventSource
  cannot send headers. Sessions are persisted in `player_sessions` for audit.
- **Secret strategy:** `SESSION_SECRET` → derived from `TELEGRAM_BOT_TOKEN` →
  ephemeral random (warned).

### 2. Real rooms & matchmaking
- Rooms are created/joined/started/left by real authenticated players
  (4 seats, ready-gating, host-only start, host reassignment on leave).
- Leaving mid-hand is blocked (Persian error surfaced to the client).
- Rooms persist to PostgreSQL and are rehydrated on restart (presence rebuilds
  via SSE/heartbeat); fully deleted when the last player leaves.
- `/rooms` in the Telegram bot now lists **real open rooms** with join codes.

### 3. Server-authoritative match engine
- One match per room; the deal, hands, and trick resolution never leave the server.
- **Hokm rules enforced server-side:** hakem rotation, trump declaration only by
  the hakem, turn order, follow-suit, trick winner by trump > led suit, 7-trick win,
  koot (13–0) detection, rematch with hakem rotation.
- **Redacted views:** each player's state contains only their own hand;
  opponents are card counts. Verified in the smoke suite.
- Hands persist per match; unfinished matches are restored after a restart.

### 4. Live updates (SSE) & presence
- Per-table `text/event-stream` with per-viewer redaction; room streams for
  member/ready/presence changes.
- Presence = live SSE connection or heartbeat within 45s (client beats every 15s).
  Online indicators in the lobby, room and table update in near real time.

### 5. Frontend rework
- **Login gate:** Persian login screen; auto Telegram auth inside Telegram,
  guest name entry in the browser; connecting splash state.
- **Table page:** true multiplayer layout — seat-relative placement (you at the
  bottom, partner on top), opponent card backs/counts, live trick with the
  player who played each card, trump-choice panel for the hakem (waiting state
  for others), turn indicator, team scores, winner banner + rematch, live
  presence list.
- **Rooms:** your membership drives join/ready/leave buttons.
- Heartbeat + token wiring for the generated API client.

### 6. Deployment
- The API server now also serves the built frontend (SPA + deep links), so the
  whole app runs as **one process** on Render's free tier (old two-service
  blueprint still works).
- `scripts/smoke-multiplayer.mjs` — reproducible end-to-end suite (see below).

---

## Verification (all passing)

`node scripts/smoke-multiplayer.mjs` against a live server (no DATABASE_URL →
in-memory mode; Postgres paths are the same code with persistence enabled):

- unauthenticated /rooms → 401; forged token → 401
- 4 guest logins + session validation
- Telegram initData accepted; **tampered initData rejected**
- room create → join ×3 → fifth player rejected → start blocked before ready →
  host start OK → leave mid-match blocked
- redacted state: own hand = 13 cards, `you` set, opponent hands hidden
- trump: non-hakem 403, hakem 200
- out-of-turn play → 400
- full hand auto-played (48 plays): valid winner, sane score arithmetic
- progression applied (coins/XP/rating/wins) after the hand
- rematch redeals; second hand finishes; room cleanup after all leave
- SSE: per-viewer redaction verified live (played player 12 cards vs. other
  viewer 13); room stream broadcasts presence flips

Full workspace typecheck (`pnpm run typecheck`) and production builds
(api-server esbuild, hokm-arena vite) are green.

---

## Contract changes (OpenAPI)

- New: `/auth/telegram`, `/auth/guest`, `/auth/me`, `/auth/heartbeat`,
  `/rooms/{roomId}/events`, `/tables/{tableId}/trump`.
- `TablePlayer` now carries `playerId`, `cardCount`; `trumpSuit`, `currentTurn`,
  `leaderId` are nullable.
- Client SDKs regenerated (api-zod, api-client-react).

## Known limits / next (Phase 4 candidates)

- Chat is still local-only; quick-match pairs players into a room rather than a
  smart queue; no spectating; heartbeat-based presence (not socket keepalive).
- Inventory/daily-reward state is in-memory + Postgres where applicable, but
  daily rewards don't survive restarts yet (Phase 4: persist reward state).
- Match persistence stores snapshots per play; suitable for the free tier, not
  a high-traffic production topology.
