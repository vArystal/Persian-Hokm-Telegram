-- Fix (2026-09-19): migration 0010 created `updated_date`, but the drizzle
-- schema (lib/db/src/schema) declares `updated_at` — every drizzle select on
-- player_identities (account identity listing/linking/unlink) failed with
-- "column updated_at does not exist" (500 on GET /api/account/identities),
-- and the raw `SET updated_at = now()` updates were broken too. Rename so
-- database and schema agree. Safe on fresh DBs (runs after 0010) and on
-- prod (0010 already applied).
ALTER TABLE "player_identities" RENAME COLUMN "updated_date" TO "updated_at";
