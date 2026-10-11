# Runtime state — what survives a restart (and what does not)

Every non-trivial piece of state in the API server lives in memory first.
Most of it is *mirrored* to PostgreSQL and re-hydrated after a restart; a
deliberate subset is **memory-only by design**. This document is the
authoritative list of both, so no one has to rediscover it from phase
reports. Related: [database-policy.md](database-policy.md) (mirroring
rules, orphan sweeps, retention).

> Rule of thumb: money, profile and history are ALWAYS mirrored to
> Postgres. Anything whose loss is merely "start over" — queues,
> presence, live cards, timers — is memory-only on purpose.

---

## 1. Memory-only by design (lost on restart)

| System | State | User-visible consequence of a restart | Where durability would go if ever needed |
|---|---|---|---|
| Quick-match queue (`src/game/quickmatch.ts`) | `queue` (waiting entries), `matchedRooms` markers | Everyone waiting is silently dropped from the queue; status shows "not in queue"; a 4-player batch that had just formed but not yet started simply never starts. Nothing is charged, so nothing is lost but time. | Persist one row per queued player (a `quickmatch_queue` table) + hydrate on boot. `joinQueue`/`leaveQueue`/the 4-player pop are the only writers, so the write surface is tiny. |
| Presence registry (`src/presence.ts`) | `entries` (lastSeenAt + live SSE connection sets) | Every player shows offline until their client's next 15s heartbeat (presence TTL is 45s). Friends lists briefly show nobody online. | A `presence` table updated on heartbeat + a TTL sweep. Note presence is *derived* from SSE connections, which cannot be persisted — a durable table would only smooth the gap. |
| Live matches (`src/game/matches.ts`) | the `matches` map: hands in progress, seat order, scores | **The hand is destroyed.** A friends room hydrated mid-match keeps status «در حال بازی» but has no live match: `/start` answers 409 («این میز از قبل شروع کرده است») and the lifecycle sweep only touches waiting rooms — the playing status is skipped entirely, including its empty-room expiry — so the room stays stuck until the host closes it (or an admin force-closes). An entry **stake already debited is not refunded** — the pot lives on the (now dead) match, never on the room row. | Full match-state persistence (hands, decks) is a large change; the cheap mitigation would be a boot-time sweep that resets any room hydrated to «در حال بازی» back to «آماده‌ی شروع» + a stake-refund pass. Not currently planned. |
| SSE subscriber registries (`src/realtime.ts`) | table/room/lobby/quickmatch subscriber sets | Streams drop mid-event; clients auto-reconnect and get a fresh snapshot. | Impossible/meaningless to persist — connections are OS-level. |
| Turn / hand timers (`src/game/timers.ts`) | `turnTimers`, `handTimers` | Moot: timers only reference matches, which are gone (see above). | n/a |
| In-flight guards (`routes/hokm/shared.ts`, `src/lib/economy.ts`) | `purchaseInFlight`, `roomCreateInFlight`, `quickBotStartPending`, `inFlightReferrals` | Worst case: a double-click straddling the restart re-runs one request once. The guards re-arm immediately; coin-spend paths additionally re-validate balances, so a double-debit needs both a restart in the middle of a click *and* a stale balance. | These are idempotency locks, not state. If a request survives restarts it needs a durable idempotency key, not a Set. |
| Rate-limit buckets (`src/middlewares/rate-limit.ts`, `chatRate`) | window counters | All windows reset; one burst can slip through per restart. Self-healing within a window length. | Only relevant for abusive load + unlucky restart timing; a shared store (e.g. Redis) would be the change point. |
| Tournament prize memory (`src/lib/economy.ts`) | `settledSeasons` (seasons already settled this process) | None. The set only skips repeat *work*; actual payment idempotency is durable — `settleSeasonPrizes` checks `player_transactions` for the existing prize row before paying, so a restart cannot double-pay a prize. | n/a (already durable where it matters) |
| Moderation regex caches, festival/ISO-week caches (`src/lib/moderation.ts`, `src/lib/iran-calendar.ts`) | compiled regexes / calendar data | None — recomputed lazily on first use. | n/a |
| Telegram poller threading maps (`src/telegram/bot.ts`) | admin/user purchase-request reply-threading maps | A pending admin↔user purchase chat loses its message-id threading; the request itself is persisted, chat continues by request code. | Thread by request code (already persisted) instead of message ids. |

## 2. Memory-mirrored to Postgres (safe across restarts)

Restored at boot (`hydratePersistentState` / `hydrateRooms`) or lazily
hydrated on first access (per-player, via `HydratedMap` or explicit
`find*` lookups):

- **Rooms + members** — full metadata restored at boot, including codes,
  tokens, host, stake, visibility (a room *survives*; its *live match*
  does not — see §1).
- Player profiles, sessions, OTP challenges, player identities
- Coins/gem transactions ledger, daily rewards, inventory, shop items
- Lucky-wheel spins (once-per-day rule explicitly persists),
  referrals, friends, partnerships
- Achievements, notifications, weekly missions, season-pass
  progress/claims/premium, tournament entries and points
- Clans + clan members, abuse reports, audit log
- Match records + replay play log (history), bot profiles

## 3. Cheat-sheet: restart in the middle of…

| Event | What the affected user experiences |
|---|---|
| Waiting in quick-match queue | Dropped from queue; tap again. No charge. |
| Spectating / streaming | Reconnect; snapshot arrives fresh. |
| Mid-hand in a friends room | Hand destroyed, room stuck «در حال بازی» until host closes it; stake not refunded. |
| Between hands in a friends room | Same as mid-hand: the whole match (not just the hand) is memory. |
| Daily wheel / login reward | Unaffected — durable per-day markers. |
| Tournament prize payout | Cannot double-pay — durable transaction dedup. |
| OTP login in progress | Unaffected — `otp_challenges` is persisted. |

## 4. Where the persistence policy would change

If a durable quick-match queue or presence is ever required:

1. **Queue**: add `quickmatch_queue(player_id, joined_at, ranked)`
   written in `joinQueue`/`leaveQueue` and drained by the match pop, with
   boot hydration feeding `queue`. Everything else in
   `src/game/quickmatch.ts` can stay as-is — the pop logic operates on
   the in-memory array either way.
2. **Presence**: presence is already a *view over SSE connections*; after
   a restart the truth is "everyone offline", and clients restore it
   within one heartbeat. A durable presence table would add write load
   for at most one 45-second cosmetic gap — it is almost certainly not
   worth it. If ever needed, persist `lastSeenAt` on heartbeat with a
   TTL sweep and treat the table as advisory only.

Both changes would go through the mirroring rules in
[database-policy.md](database-policy.md) (snapshot rows, no FKs, orphan
sweep reconciliation).
