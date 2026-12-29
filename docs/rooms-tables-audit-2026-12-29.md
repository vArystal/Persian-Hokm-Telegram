# Rooms, tables and gameplay: audit before redesign (2026-12-29)

Measured on the local stack (Postgres 15 + `artifacts/api-server` on :8080 serving the built SPA),
guest session, real bot match. Probes: `tmp/audit-ui.mjs`, `tmp/audit-rooms.mjs`, `tmp/verify-cards.mjs`.

## Architecture as it exists

| Layer | Where | Authority |
|---|---|---|
| Room list, join, ready, host | `artifacts/api-server/src/routes/hokm/rooms.ts`, view built in `routes/hokm/shared.ts` (~line 865) | server |
| Match state, deal, tricks, turn | `game/matches.ts` (`buildInitialMatchState`, `playCard`, `trickStrength`) | server |
| Live push | SSE `/tables/:id/events`, one-time ticket, `EventSource` in `screens/Table.tsx` | server → client |
| Client state | react-query cache keyed by table id, written by SSE `table-state` events | server-owned |
| Telegram | `auth/telegram.ts` initData HMAC + auth_date window, `telegram/bot.ts` webhook, `components/ChannelGate.tsx` membership gate | server |
| Room UI | `screens/Rooms.tsx` (`RoomRow`) | — |
| Table UI | `screens/Table.tsx` (felt, seats, trick zone, hand fan, rail) | — |

## What is correct

- Deal is 13 cards per seat (`deck.splice(0, 13)`), 13 tricks, first to 7 tricks wins the hand.
- Trick resolution is server-side and rank-correct: `trickStrength` = 100+value for trump, value for the led
  suit, 0 otherwise, with `RANK_VALUES` keyed by the canonical Persian ranks and a boot-time invariant that
  refuses to start on a rank/suit mismatch.
- The trick winner becomes `leaderId` and `currentTurn`; team score increments; hand end sets `status`/`winners`.
- Seat positions are relative to the viewer (`bottom/right/top/left`), so all four seats render.
- Room members already carry `connected: isOnline(playerId)`.
- Client never decides a winner or a turn; it only renders the server state.

## What was actually broken (and is now fixed)

1. **Opening hakem always seat 0** → the first player to join was hakem in every fresh match. Now the cut is
   random on the server (`d9e0003`).
2. **Hand fan clipped cards**: `overflow-x-auto` + `marginInlineStart:-10px` + an upward arc translate hid card
   tops and cut the last card. Now wraps with real gaps (`fd87521`, `CP58`).
3. **Cards were squat**: 66x96 against artwork of 48x116 / 68x142, which squeezed rank and suit text together.
   Now 56x120 mobile and 68x142 desktop, ratio 0.467/0.479.
4. **Roster crashed the room card**: `item.displayName.slice(0,1)` threw on a nameless member. Now a safe name
   with an online/offline dot (`3f207e5`).
5. **Infinite boot spinner**: auth bootstrap awaited Telegram and session checks with no deadline. Now 9s
   deadline with fallthrough to stored token or guest (`9fefbd8`).
6. **Stream retried a dead ticket forever**: now bounded backoff (2/4/8/15s), polling fallback after three
   failures, and a manual reconnect button (`9fefbd8`).
7. **Vercel frontend URL is dead** (`DEPLOYMENT_NOT_FOUND`); the app is served by Render. Any link the owner
   keeps must point at the Render host.

## Measured after the fixes

| Metric | Mobile 390x844 | Desktop 1440x900 |
|---|---|---|
| Hand cards rendered | 5 (hakem pre-trump) | 5 |
| Card size | 56x120 | 68x142 |
| Overlaps within a row | 0 | 0 |
| Cards clipped by the fan | 0 | 0 |
| Min gap between cards | 6px | 8px |
| Horizontal page overflow | 0 | 0 |
| Seats rendered | 3 bots + own hand | 3 bots + own hand |
| Chat button / fullscreen button | present | present |
| Console/page errors | 0 | 0 |

Rooms and Play screens render clean at 390px: one `h1`, zero overflow, zero errors. The roster only renders when
rooms exist, so a fresh database shows an empty list by design.

## Still open (needs a real device or a described symptom)

- Telegram: no failure reproduced locally; the auth deadline is the only defect fixed. A real device run inside
  Telegram is required before claiming anything else.
- Multiplayer sync across two live clients in one match (two browsers, same room) has not been exercised yet.
- 3-card hands mentioned by the owner do not exist in this codebase; the deal is 13. If a short mode is wanted,
  it has to be specified, because trick totals and the 7-trick rule are tied to 13.
