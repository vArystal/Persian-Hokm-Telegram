-- 0014 — composite PK on tournament_entries (DB-003 scale tradeoff).
-- Replacing (player_id) with (player_id, season_id) preserves every
-- historical score across weekly/festival season rollovers; without it a
-- rejoin of the same player in a new season upserted over their old row.
-- Tradeoff: the composite PK is also the table's only index. Postgres
-- handles composite-PK tables to hundreds of millions of rows; the
-- binding constraint for this table is entries per season (4 seats x
-- active tournament population), not the total row count. Revisit only if
-- a season's standings scan ever shows up in slow-query logs.
-- See docs/database-policy.md §3.

-- Preserve every historical score when the weekly cup or festival changes.
ALTER TABLE tournament_entries DROP CONSTRAINT tournament_entries_pkey;
--> statement-breakpoint
ALTER TABLE tournament_entries ADD CONSTRAINT tournament_entries_pkey PRIMARY KEY (player_id, season_id);
