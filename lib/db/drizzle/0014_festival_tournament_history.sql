-- Preserve every historical score when the weekly cup or festival changes.
ALTER TABLE tournament_entries DROP CONSTRAINT tournament_entries_pkey;
--> statement-breakpoint
ALTER TABLE tournament_entries ADD CONSTRAINT tournament_entries_pkey PRIMARY KEY (player_id, season_id);
