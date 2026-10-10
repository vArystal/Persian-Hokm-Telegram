# Database Policy — FKs, orphans, retention, pagination

OPT-2 / DB-001, DB-003, DB-004, DB-005. This document is the source of truth
for the Hokm Arena persistence layer's structural decisions. When code and
this document disagree, fix one of them in the same commit.

## 1. No foreign keys — by design

`lib/db/src/schema/index.ts` declares **no FK constraints anywhere**. This is
deliberate, not an oversight:

- **Games survive user deletes.** A GDPR player delete (`player_profiles`)
  must not cascade-destroy match history, room membership, or abuse reports
  mid-lifecycle. Historical rows carry *denormalized snapshots* (player
  names, hand counts) precisely so they stay meaningful without a live
  profile row. An FK with `ON DELETE CASCADE` would gut finished-match
  history; `ON DELETE SET NULL` is not expressible for the composite-PK
  tables (e.g. `room_members`), and `RESTRICT` would make GDPR deletes fail
  on every historical table.
- **Orphans are cheaper than cascade surprises.** The application owns an
  in-memory game-state layer hydrated from these tables at boot. A DB-level
  cascade that fires under the app (or during a partial failure between two
  deletes) would delete rows the in-memory layer still assumes exist,
  producing ghost rooms and half-deleted matches. Instead, writes are
  app-ordered, and reconciliation happens through the sweeps below — a
  wrong orphan costs one WARN log line; a wrong cascade costs live games.
- **Migrations stay trivial.** No FK means migrations never need lock-order
  gymnastics or constraint-validity backfills (see §3 for the one PK change
  we did make and why it is safe).

The cost of this decision is orphaned rows. They are handled explicitly:

## 2. Orphan categories and sweeps

Four tables can accumulate orphans. Each has a sweep function in
`artifacts/api-server/src/lib/persistence.ts`, orchestrated by
`sweepOrphanRows` in `routes/hokm/shared.ts`.

| Table | Orphan definition | Guard | Action |
|---|---|---|---|
| `room_members` | `room_id` no longer exists in `game_rooms` (room row deleted under a member, or member insert raced a room close) | skip `room_id`s of live in-memory rooms | delete |
| `match_records` | `played_at` older than **90 days** AND `play_log` is null/empty | skip `table_id`s of live in-memory matches | delete |
| `clan_members` | `player_id` has no `player_profiles` row AND `player_id` does not start with `bot-` (bots are intentionally unpersisted) | — | delete |
| `abuse_reports` | target unresolvable: `target_type=player` with no profile and not `bot-*`; `target_type=room` with no `game_rooms` row and not a live in-memory room | live-room guard for room targets | delete |

Why **delete** (not archive) for `match_records`: a record with no
`play_log` has no replay; history is served from the top-200 by
`played_at` window, so a >90-day-old logless record is unreachable from
every read path. It is dead weight. The 90-day threshold is intentionally
far beyond the 200-record serving window so no client-visible history can
ever be swept.

Why **delete** for `abuse_reports`: a report whose target can never be
resolved again (profile GDPR-deleted, room removed) has no moderation
surface left. The report's own text is preserved in `audit_logs`.

### Cadence and safety

- **Boot-time**: `hydratePersistentState` fires one `sweepOrphanRows` run
  after hydration, before the listener accepts traffic.
- **Periodic**: the sweeps run as a task inside `botMaintenanceTick`, the
  server's existing sweep runner. The tick itself fires every
  `BOT_SWEEP_INTERVAL_MS` (default 2 s) for game-state work; the orphan
  task is throttled internally to **once per hour** (same pattern as the
  ladder-payout throttle), because the queries are DB-wide and idempotent
  while the tick cadence is game-driven.
- **Idempotent**: every sweep only deletes rows matching its orphan
  predicate, so re-running is a no-op that logs count 0.
- **Never a live row**: the orchestration passes the live in-memory room and
  match registries to each sweep; any id present in them is skipped even
  if the DB predicate matched.
- Every sweep run emits one WARN with all four per-category counts. The
  boot run always logs (evidence the layer ran, even at 0); hourly runs
  log only when something was actually removed, to keep noise down.

## 3. Migration 0014 — PK change scale tradeoff

`0014_festival_tournament_history.sql` replaced
`tournament_entries`'s single-column PK with the composite
`(player_id, season_id)` to preserve every historical score across weekly
and festival season rollovers. The tradeoff, documented there in full: the
PK is also the only index on the table, so a season's standings scan stays
an index-only PK-range scan; composite PKs in Postgres are fine to
hundreds of millions of rows — the binding scale constraint for this table
is the per-season entry count, not the total.

## 4. `play_log` growth (DB-004)

`match_records.play_log` stores every play of a match (~30 KB per 7-hand
match). Growth is bounded at **read time**, not write time:

- `PLAY_LOG_CAP` (env, default **1000**) bounds the number of plays
  returned. On read, a log longer than the cap is truncated to the **last**
  N plays (the endgame matters more than the opening) and one WARN is
  logged per match id.
- Write time is untouched: the full log is persisted (a 1500-entry log is
  ~45 KB, well inside jsonb norms), and normal matches never approach the
  cap. Truncating at write time would corrupt replays for no gain.
- The list path (`listMatchRecords`) no longer selects `play_log` at all;
  only the replay endpoint loads it (one row by PK — see §5).

## 5. List pagination (DB-005)

`/matches/history` paginates:

- `listMatchRecords(limit, offset)` in `persistence.ts` supports limit +
  offset and **omits the `play_log` column** from the select. The history
  and ladder paths never need the log.
- `GET /matches/history?offset=N` returns page size 20 plus `hasMore`
  (and echoes `offset`/`limit`). Response shape for the first page is
  unchanged; new fields are additive, so existing clients ignore them.
- `offset` is clamped to **≤ 1000** server-side to prevent abuse.
- `GET /matches/:id/replay` locates the record by id/tableId/code from the
  meta-only list, then loads that record's `play_log` in a second
  single-row-by-PK query. Replay responses are therefore unchanged and
  uncapped below the §4 read-time cap.

**No new index was needed (DB-005):** `match_records` already carries
`match_records_played_at_idx` (btree on `played_at`, created in migration
`0000`, mirrored in the drizzle schema), which backs the paginated
`ORDER BY played_at DESC LIMIT/OFFSET` read, the top-200 hydration window,
and the 90-day sweep predicate. Postgres scans a btree equally well in
either direction, so a DESC variant would be a duplicate index.
