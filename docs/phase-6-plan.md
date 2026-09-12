# Hokm Arena — Phase 6 Plan: 3D Experience & Special Events (+ blueprint gap-fill)

**Blueprint target after this phase: ~87%**

Phase 6 closes every remaining gap from the original blueprint's Phase 4/5 lists
that earlier phases did not cover, then delivers the full Phase 6 feature set:
polish, motion, events, and competitive depth.

## A. Economy gap-fill (blueprint Phase 4 leftovers)

1. **Transaction ledger** — every coin/gem delta gets a row (`reason`, `delta`,
   `balanceAfter`). `GET /profile/transactions` (paginated, newest first).
   All existing mutation points (rewards, matches, shop, missions) write to it.
2. **Match entry stakes** — room creation takes `stakeCoins` (0–500). Joiners
   are escrow-checked; the winning team splits the pot at settlement. Leaving
   an unfinished match at a hand boundary forfeits the stake to the remaining
   players. Zero-stake rooms behave exactly as today.
3. **Telegram Stars** — shop items gain an optional `starsPrice`; a Stars
   purchase endpoint creates an XTR invoice link via the bot API when a bot
   token is configured (mini-app opens it via `openInvoice`). Outside Telegram
   or without a bot, the endpoint returns a clear error. Stars → gems conversion
   completes only after Telegram confirms the payment (documented flow).
4. **Purchase records** — already covered by inventory ownership + the ledger.

## B. Progression/social gap-fill (blueprint Phase 5 leftovers)

5. **Seasons** — `GET /seasons/current` (id, title, start/end, theme accent);
   match records are stamped with the season; rankings/leaderboards filter by
   season.
6. **Weekly missions** — same engine as daily missions, weekly reset, bigger
   targets (`GET /missions/weekly`, claim endpoint).
7. **Ranked matchmaking** — quick-match accepts `ranked: true`: seats players
   by rating proximity (not pure FIFO), match stamped `ranked`, rating deltas
   scale with opponent rating.
8. **Clans** — create/join/leave/list, clan badge + description, roster, clan
   points = sum of member wins. `GET /clans`, `POST /clans`, `POST /clans/{id}/join`,
   `POST /clans/{id}/leave`, `GET /clans/{id}`.
9. **Rematch invitations** — a seated player can invite a friend to the room
   (`POST /rooms/{id}/invite`), which sends a notification with a join link;
   the friend joins from the lobby like any open room.

## C. Phase 6 proper — 3D experience & events

10. **Play log + replay mode** — every card play is recorded per hand
    (`playLog`), persisted with the match record; `GET /matches/{id}/replay`
    returns a step-through script. Frontend: replay viewer with prev/next.
11. **3D motion pass (frontend)** — CSS 3D deal animation (cards fly out from
    the deck), card flip on play, trump-reveal flip banner, win/loss
    celebration (confetti + banner), smooth trick-collection animation.
12. **Table skins** — shop gains `table-skin` items; owned skins apply to the
    table page (background/felt theme); profile shows collection.
13. **Seasonal visual theme** — the season accent color drives the UI accent +
    a lobby banner.
14. **Weekly tournament (limited-time event)** — `GET /tournaments/weekly`,
    join with a coin entry, points from match wins (2×), top-3 coin prizes
    auto-settled at season end; lobby banner with countdown.
15. **Weekend event** — season carries event flags (e.g., double XP weekend);
    settlement honors them; lobby banner.

## D. Verification & docs

- Smoke suite extended: ledger correctness across a staked match, clan CRUD,
   weekly missions, seasons stamp, replay log, tournament join, ranked queue
   ordering, invite flow, stars endpoint error shape.
- `docs/phase-6-report.md`, updated `render-telegram.md` env vars, final zip.

## Out of scope (Phase 7 — next)

Anti-cheat review, global rate limiting, abuse reporting, chat moderation,
admin controls, audit logs, error monitoring, load testing, mobile/mini-app
test pass, backup/recovery, final security review, production DB + deployment.
