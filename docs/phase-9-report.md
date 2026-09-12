# Phase 9 — Turn Timer Reliability

**Date:** 2026-09-12 · **Status:** ✅ Complete — 23/23 focused timer checks + full smoke regression green

Phase 9 made the turn-timer system (Phase 5) fully reliable: every hand or match that
ends because of a timeout auto-play now goes through the exact same settlement,
scheduling and cleanup path as a manual play, timers are observable, and the whole
behaviour is covered by a dedicated test suite driven by `TURN_TIMEOUT_MS`.

## Problems found and fixed

1. **Timeout-completed hands were never settled.** The timer's auto-play path called
   `playCard` and stopped there — the route handler's `settleHand` / `settleMatch`
   (coins, XP, missions, stake payout, rating) only ran for manually played cards.
   A hand or even a whole match finished purely by AFK timeouts paid **nothing**
   and, on game end, left the room status stuck at "در حال بازی".
   → `timers.ts` now takes `onHandComplete` / `onGameComplete` hooks and
   `routes/hokm.ts` wires them to the same settlement logic the routes use
   (hand rewards → next-hand scheduling only while the room is full; match
   rewards → `cancelAllTimers` → room status "پایان بازی").

2. **Admin force-close left timers armed.** `POST /admin/rooms/:id/close` removed
   the match and room but never cancelled its timers.
   → It now calls `cancelAllTimers(room.id)`.

3. **Silent timer failures could stall a match forever.** The auto-action
   `catch {}` swallowed everything, and a missing legal card (`!cardId`) just
   returned — leaving an AFK match frozen with no trace.
   → Both paths now log (warn/error) with table + turn context.

4. **`TURN_TIMEOUT_MS=0` armed an un-cancellable immediate timer** (setTimeout
   clamps to 1ms but the map entry was skipped, so it could never be cleared).
   → `TURN_TIMERS_ENABLED = TURN_TIMEOUT_MS > 0`; any value ≤ 0 deterministically
   disables turn timers, making test behaviour explicit.

5. **Carry-over from Phase 8 — profile persistence was silently broken.**
   `saveProfile` spread the in-memory `Player.createdAt` (an ISO **string**) into
   drizzle `timestamp` columns that expect `Date` objects → every profile insert
   failed with `value.toISOString is not a function` and the DB stayed empty
   while the API answered from memory. Timestamp fields are now stripped before
   insert; verified live: `player_profiles` went from 0 rows to persisting every
   guest/match settlement (25+ rows with correct coins/wins in a DB-backed run).

## Rate-limiter bugs found by the regression run (and fixed)

The full smoke re-run surfaced two real Phase 7 defects that the timer work
then tripped over:

6. **Every player shared ONE global bucket.** The global limiter ran before
   auth middleware, so `req.player` was always undefined and the key fell back
   to `req.ip` — one 600/min budget for ALL clients (in production, everyone
   behind Render's proxy would have shared it too). The limiter now resolves
   the session player straight from the bearer token / SSE `access_token`
   (`verifySessionToken(extractToken(req)).sub`), falling back to the client
   IP only for anonymous calls — and `app.set("trust proxy", 1)` makes
   `req.ip` the real client IP behind Render.

7. **All limiter instances shared one bucket map.** The module-level bucket
   map was keyed by player id alone with no per-limiter namespace, so global
   traffic counted toward the room-create (10/min), tournament-join (5/min),
   purchase, quick-match and report budgets — any active player was instantly
   throttled out of those routes. Each `rateLimit()` instance now namespaces
   its entries (`L<n>:<key>`).

The smoke script also became 429-aware: it backs off and retries once on a
429 instead of cascading into `undefined` state, and its match-play/auto-deal
poll loops are paced (`120`/`400ms`) so the suite stays far below the per-player
global budget.

## Determinism & observability

- `TURN_TIMEOUT_MS` / `HAND_BREAK_MS` are the single source of timing truth; the
  test suite reads the same env values it booted the server with.
- `GET /health/stats` now reports **`activeTurnTimers`** and **`activeHandTimers`**
  (live counts from the timer maps) — tests assert counts drop to zero after game
  end, force-close and room-empty teardown. Spec: `lib/api-spec/openapi.yaml`
  (`HealthStats`), regenerated into `@workspace/api-zod`.

## Focused timer tests — `scripts/test-timers.mjs`

Independent of the big smoke script; 23 checks, ~4 minutes, fully deterministic:

| # | Area | Verified |
|---|------|----------|
| 1 | Auto-trump | AFK hakem gets a trump, system chat note, play goes live, the post-trump timer fires |
| 2 | Auto-play | A full trick completes purely by timeouts |
| 3 | Hand settlement | Hand ends by timeouts alone; all 4 players credited (40/10); next hand auto-deals after the break |
| 4 | Full AFK match | Ends exactly when a team reaches 7 won hands; hand+match rewards credited; **zero** timers left; no zombie mutates state afterwards |
| 5 | Force-close | Live turn timer visible mid-match; admin close clears all timers; table 404s and never resurrects |
| 6 | Disconnect/leave | Emptying the room during the break cancels the pending hand timer; room+table removed |

Run:

```bash
# server (fresh boot)
TURN_TIMEOUT_MS=400 HAND_BREAK_MS=400 ADMIN_IDS=700000001 \
  TELEGRAM_BOT_TOKEN=smoke-test-bot-token pnpm --filter @workspace/api-server run start
# tests
TURN_TIMEOUT_MS=400 HAND_BREAK_MS=400 node scripts/test-timers.mjs
```

Result: **23 passed, 0 failed.**

## Verification summary

- `scripts/test-timers.mjs` → 23/23 green (also green in DB-backed mode against
  `hokm_fresh`, which doubled as the live proof of the profile-persistence fix).
- Full smoke suite re-run on the documented clean baseline — regression green.
- `pnpm --filter @workspace/api-server run typecheck` + workspace build clean;
  openapi → api-zod regeneration clean.

## Design notes

- A single disconnected player does **not** cancel timers — the match continues
  with timeout auto-plays (standard for Hokm). Timer teardown happens at the
  teardown paths: game end, admin force-close, room emptied.
- Rooms that lose a member during a hand pause (no next-hand auto-deal) until
  the room is full again, mirroring the manual-play path.
- Auto-played cards don't credit the `trickPlayed` mission (the player is AFK);
  hand/match rewards still apply exactly as for manual play.
