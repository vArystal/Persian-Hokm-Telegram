-- Numeric public player id: a stable, copyable 8-digit id that players can
-- share instead of their display name (names are not unique and two players
-- may pick the same one). Assigned from a sequence so no row can collide.
CREATE SEQUENCE IF NOT EXISTS "player_public_id_seq" START WITH 10000001;

ALTER TABLE "player_profiles" ADD COLUMN IF NOT EXISTS "public_id" text;

UPDATE "player_profiles"
SET "public_id" = lpad(nextval('player_public_id_seq')::text, 8, '0')
WHERE "public_id" IS NULL;

ALTER TABLE "player_profiles"
  ALTER COLUMN "public_id" SET DEFAULT lpad(nextval('player_public_id_seq')::text, 8, '0');

CREATE UNIQUE INDEX IF NOT EXISTS "player_profiles_public_id_idx"
  ON "player_profiles" ("public_id");
