# Hokm Arena — Phase 4 Delivery Report (Final)

**Date:** 2026-09-10 · **Phase:** 4 — Social & matchmaking (table chat, quick-match queue, spectating, persistent rewards)
**Status:** Complete · all 40 end-to-end smoke checks passing · full typecheck + builds green

---

## What was delivered

Phase 4 completes the arena's social layer and closes the gap list from Phase 3.

### 1. Real table chat
- `POST /api/tables/{tableId}/chat` — messages are stored server-side on the match
  (last 50 kept) and broadcast to every seated player over the table SSE stream.
- The chat history is part of `GameTableState.chatMessages`, so it survives page
  refreshes and rematch deals, and it persists with the match snapshot.
- Guards: seated players only (403 for spectators), empty messages rejected (400),
  280-char cap, and a rate limit of 5 messages / 10 s per player (429).
- Frontend: the table's chat panel now shows `playerName: message` bubbles live;
  spectators see the conversation read-only.

### 2. Quick-match queue (real matchmaking)
- `POST /api/quick-match/join` · `POST /api/quick-match/leave` ·
  `GET /api/quick-match/status` · `GET /api/quick-match/events` (SSE).
- The moment four players are queued, the server automatically creates a
  "بازی سریع" room, seats all four, and starts the deal — zero clicks.
- Each matched player's status carries the new `roomId` until they navigate,
  delivered live over SSE; the frontend panel auto-navigates to the table.
- Players already seated in another room cannot queue (400).
- Frontend: a quick-match panel on the home page and the rooms page shows live
  queue position, a fill-progress bar, cancel, and auto-navigation on match.

### 3. Spectating + live tables
- `GET /api/tables` lists every live match (players, trick count, team scores).
- `GameTableState.isSpectator` marks views of non-seated players; the state is
  already fully redacted (empty hand, no server hands leak — verified).
- Spectators cannot play (400), chat (403), or start a rematch (403).
- Frontend: the home page has a "میزهای زنده" section with spectate links, and
  the table page shows a "در حال تماشا" badge with a read-only view.

### 4. Persistent daily rewards
- New `player_rewards` table (playerId, day, claimedDate); claimed streaks are
  written on claim and hydrated on boot, so a restart no longer resets the
  7-day coin chain. In-memory mode still works without `DATABASE_URL`.
- Same-day repeat claims remain idempotent (verified).
- Deploy note: run `pnpm --filter @workspace/db run push` once after deploying
  this phase to create the new table.

## Verification (all passing)

`node scripts/smoke-multiplayer.mjs` — the Phase 3 suite (auth, rooms,
server-authoritative match, redaction, SSE, progression, rematch, cleanup) plus
new Phase 4 sections:

- quick-match: 4 players queued → auto-created room → all four statuses show
  the same `roomId`; outsider not queued; re-join while seated → 400; the
  auto-started table dealt 13-card hands with `awaitingTrump`
- live tables list contains the quick-match room with all 4 player names
- spectator: `isSpectator` view with empty hand; chat 403; play rejected;
  rematch 403
- chat: empty message 400; broadcast visible to other seated players; rate
  limit trips on the 6th rapid message (429)
- cleanup: quick-match room deleted after everyone left
- daily rewards: day-1 claim; same-day repeat claim idempotent

An additional SSE probe verified the `quick-match` event stream delivers live
queue updates and the matched-room event to the browser client.

## Contract changes (OpenAPI)

- New: `/tables` (list live tables), `/tables/{tableId}/chat`,
  `/quick-match/join|leave|status|events`.
- New schemas: `TableChatMessage`, `TableChatInput`, `TableSummary`,
  `QuickMatchStatus`.
- `GameTableState` adds `isSpectator` and `chatMessages`.
- Client SDKs regenerated (api-zod, api-client-react).

## Final state of the project

The four phases together deliver: a Persian-first RTL Telegram Mini App with
real Telegram + guest authentication, server-authoritative 4-player Hokm with
full rules enforcement and redacted views, SSE live updates and presence,
persistent rooms/matches/profiles/inventory/rewards, an economy with shop and
daily rewards, live rankings, a polling Telegram bot, quick-match matchmaking,
spectating, table chat, and a single-process free-tier deployment.
