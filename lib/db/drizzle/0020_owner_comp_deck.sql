-- Owner comp: unlock the Achaemenid 52-card deck on the owner's account
-- (public id 10000027) and equip it so it can be seen in a live game while the
-- Shop tab is still in its TEST/LOCKED state.
-- Idempotent: re-running changes nothing, and it is a no-op if the account
-- does not exist (no partial writes, no errors).
INSERT INTO "shop_inventory" ("player_id", "item_id")
SELECT "id", 'deck-achaemenid' FROM "player_profiles" WHERE "public_id" = '10000027'
ON CONFLICT DO NOTHING;
--> statement-breakpoint
UPDATE "player_profiles" SET "equipped_card_deck" = 'deck-achaemenid'
WHERE "public_id" = '10000027' AND "equipped_card_deck" IS DISTINCT FROM 'deck-achaemenid';
