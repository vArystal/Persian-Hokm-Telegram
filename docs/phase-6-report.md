# Hokm Arena — Phase 6 Report: Economy, Competitive Depth & Events

**Blueprint coverage after this phase: ~87%**

Phase 6 closed every remaining blueprint gap from the Phase 4/5 lists and delivered
the full Phase 6 feature set: economy plumbing, competitive depth, events, and the
3D/motion polish pass. All verified end-to-end by the extended multiplayer smoke
suite (`scripts/smoke-multiplayer.mjs`, 100+ assertions, all green).

## A. Economy gap-fill

1. **Transaction ledger** — every coin/gem delta writes a row with `reason`,
   `delta`, `balanceAfter`, `id`, `createdAt`. Served paginated and newest-first
   by `GET /profile/transactions`; rendered as a ledger in the profile page
   (خرید، پاداش، شرط…). All mutation points (rewards, match settlement, shop,
   missions, tournament entries, stakes) write to it.
2. **Match entry stakes** — room creation takes `stakeCoins` (0–500). Joiners
   are escrow-checked, the winning team splits the pot at settlement, and the
   ledger records both the stake and the prize. Zero-stake rooms behave exactly
   as before.
3. **Telegram Stars** — shop items carry an optional `starsPrice`;
   `POST /shop/stars/purchase` builds an XTR invoice link via the Bot API when a
   token is configured, and returns a clear Persian error outside Telegram.
4. **Purchase records** — inventory ownership + ledger rows cover this fully.

## B. Progression / social gap-fill

5. **Seasons** — `GET /seasons/current` returns the ISO week season (id, title,
   `startsAt`/`endsAt` covering Monday→Monday UTC, accent color, weekend event
   flags and multiplier). Match records are stamped with the season id.
6. **Weekly missions** — same engine as dailies with a weekly reset and bigger
   per-player picked targets (`GET /missions/weekly`,
   `POST /missions/weekly/{id}/claim`, 400 on double claim). Rendered with
   progress bars in the profile.
7. **Ranked matchmaking** — `POST /quick-match/join { ranked: true }` seats
   players by rating proximity; the room is stamped `ranked=1` and Elo-style
   rating deltas scale with opponent rating (verified 1000→1027 win / →976 loss).
8. **Clans** — full lifecycle: create/join/leave/list/detail with badge,
   description, roster, and points. A clan member cannot create a second clan;
   the list reflects membership after leaves.
9. **Room invitations** — `POST /rooms/{id}/invite` sends the invited friend a
   notification with a join link; they join from the lobby like any open room.

## C. Phase 6 proper — motion, replay & events

10. **Play log + replay** — every card play is recorded per hand and persisted
    with the match; `GET /matches/{id}/replay` serves a step-through script with
    player name, card, and hand numbering. Frontend replay viewer at
    `/replay/:id` with a «تماشا» button on each history row.
11. **3D motion pass** — CSS deal animation flying cards out from the deck,
    trick-pop animation as tricks land, and a full-screen confetti celebration
    overlay on match victory.
12. **Table skins** — shop catalog includes skin items; owned skins apply to
    the table page look and the profile shows the collection.
13. **Seasonal visual theme** — the season accent color drives the UI accent
    and the lobby season banner (فصل 2026-W37 style).
14. **Weekly tournament** — `GET /tournaments/weekly` (entry fee, prize pool,
    standings with resolved display names), `POST /tournaments/weekly/join`
    (400 on duplicate entry, entry fee debited exactly once, ledger row
    «ورود به تورنمنت هفتگی»), 2× points for ranked match wins, top-3 coin
    prizes auto-settled at season end. Lobby/rankings banner with countdown.
15. **Weekend event** — the season carries event flags (2× rewards on weekends
    in Asia/Tehran), honored by settlement and shown in the lobby banner.

## D. Bugs found & fixed during verification

- **Season window bug** — `startsAt`/`endsAt` were both "now", making every
  client-side countdown meaningless. Seasons now span the real ISO week
  (Monday 00:00 UTC → next Monday), verified in the smoke (3d remaining).
- **Tournament duplicate join** — re-joining silently returned 200; now an
  explicit 400 with a Persian message, and the fee can never be double-charged.
- **Tournament standings names** — standings showed raw `guest-*` ids; the
  routes now resolve every entrant's display name via the player store.

## E. Verification

- `scripts/smoke-multiplayer.mjs` — full journey: auth → lobby → 4-player
  staked match with turn timers, spectator guards, chat + rate limiting →
  settlement (coins, rating, achievements, missions, ledger) → seasons →
  weekly missions → clans → weekly tournament (entry, rejections, points from
  ranked matches) → replay (500+ logged plays) → Stars purchase degradation →
  ranked quick-match. **ALL CHECKS PASSED ✅**
- Frontend captured live at all breakpoints: lobby, table (desktop + mobile),
  rankings (tournament + clans), shop (Stars prices), profile (weekly
  missions + ledger).
- OpenAPI contract (`lib/api-spec/openapi.yaml`) is the single source of
  truth; clients regenerated via Orval with a passing `tsc --noEmit`.
