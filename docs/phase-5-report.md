# Hokm Arena — Phase 5 Delivery Report (Final)

**Date:** 2026-09-11 · **Phase:** 5 — Progression & competitive (full match format, turn timers, settlement economy)
**Status:** Complete · all 90+ end-to-end smoke checks passing · full typecheck + builds green

---

## What was delivered

Phase 5 turns single hands into a real competitive match format and closes the
progression loop: everything a player does now feeds XP, coins, achievements,
daily missions, match history, and the real rankings board.

### 1. Full match format (first team to 7 hands wins)
- `GameTableState` now carries `handNumber`, `handsWon {blue, red}`, `matchWinner`,
  and `turnStartedAt`; a hand win shows `winners` as before.
- When a hand ends the match **continues**: the next hand is auto-dealt after a
  short `HAND_BREAK_MS` pause, with rotating hakem/leader and a fresh 13-card deal.
- The first team to reach `HANDS_TO_WIN` (default **7**) hands wins the match —
  `status: "پایان بازی"` with `matchWinner` set.
- Rematch is only legal once the match is over; mid-match rematch attempts 400.
- Leaving is allowed at hand/match end; mid-hand leaves stay blocked.
- Per-hand rewards: winners +40 coins / +50 XP, losers +10 / +15.

### 2. Turn timers (AFK protection)
- `TURN_TIMEOUT_MS` (default 30000 ms) per action, enforced server-side.
- AFK hakem: trump is auto-picked with a system chat note. AFK turn: a legal
  card is auto-played (follow-suit respected), then play continues.
- Timers re-arm after every action, cancel on hand end, and are cancelled
  wholesale when a room empties. Restored matches re-arm their timers at boot.
- The UI shows a live countdown bar for the current turn.
- Env: `TURN_TIMEOUT_MS` (ms, default 30000), `HAND_BREAK_MS` (ms, default 5000), `HANDS_TO_WIN` (default 7).

### 3. End-of-match settlement
- Winners: +750 coins (+500 koot bonus), +400 XP, rating +12, streak++, win++.
- Losers: +60 coins, +150 XP, rating −8, streak reset.
- Every finished match is recorded (players, teams, hand score, winner, time).

### 4. Progression systems
- **Achievements** (`GET /profile/achievements`): 8 definitions (first win,
  10 wins, 25 wins, koot, 3-streak, level 5, first quick-match, collector)
  with progress/target and unlock-time tracking; coin rewards auto-granted.
- **Daily missions** (`GET /missions/daily`, `POST /missions/daily/{id}/claim`):
  5 rotating per-player missions (tricks, hand wins, chat, quick-match,
  match wins) with progress tracking and one-tap coin claims.
- **Notifications** (`GET /notifications`, `POST /notifications/read-all`):
  feed for achievement unlocks, mission completions, match results, and
  social events; read-state persisted.
- **Match history** (`GET /matches/history`): personal match log + W/L and
  hand-won/lost summary.
- **Friends** (`GET/POST/DELETE /friends`): add by exact id or display name
  (id match wins), list with live online status, remove.

### 5. Real rankings
- The board now lists real players (wins, then rating) ahead of the decorative
  fixtures, which only pad the board until the arena fills up.

### 6. Frontend (hokm-arena)
- Table: match scoreboard (hands won per team), hand banners with auto-deal
  notice, a "قهرمان" match-winner banner with the new-game button, and the
  turn countdown.
- Profile: real achievements grid with progress bars, daily missions with
  claim buttons, full match history with W/L badges, and a friends section
  (add/remove/online dots).
- Header: live notification bell with unread badge and dropdown feed.

### 7. Persistence (PostgreSQL when configured)
- New tables: `match_records`, `player_achievements`, `daily_missions`,
  `notifications`, `friends` — all with upsert-on-boot hydration; the API
  keeps its in-memory fallback when `DATABASE_URL` is absent.

## Verification

- `pnpm run typecheck` green across scripts, api-server, hokm-arena, sandbox.
- `smoke-multiplayer.mjs`: **ALL CHECKS PASSED** — includes a full 13-hand
  match played to a 7-hand championship, AFK auto-trump + auto-play over the
  real timer, settlement (profile/rating/history/achievements/notifications/
  missions/friends), rankings with real players, and room cleanup.
- Frontend production build green and served by the API service.

## Notes

- The smoke suite uses per-run unique display names so repeated runs against
  a warm server never collide in friend lookups.
- Turn timers make the game fully AFK-safe: no hand can stall forever.
