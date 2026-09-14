-- Phase 24: VIP subscription + Season Pass free/premium tracks
ALTER TABLE "player_profiles" ADD COLUMN IF NOT EXISTS "vip_until" text;
CREATE TABLE IF NOT EXISTS "season_pass_progress" (
  "player_id" text NOT NULL,
  "season_id" text NOT NULL,
  "points" integer DEFAULT 0 NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "season_pass_progress_player_id_season_id_pk" PRIMARY KEY ("player_id", "season_id")
);
CREATE TABLE IF NOT EXISTS "season_pass_claims" (
  "id" text PRIMARY KEY,
  "player_id" text NOT NULL,
  "season_id" text NOT NULL,
  "tier" integer NOT NULL,
  "track" text NOT NULL,
  "claimed_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "season_pass_claims_unique" ON "season_pass_claims" ("player_id", "season_id", "tier", "track");
CREATE INDEX IF NOT EXISTS "season_pass_claims_player_idx" ON "season_pass_claims" ("player_id");
CREATE TABLE IF NOT EXISTS "season_pass_premium" (
  "player_id" text NOT NULL,
  "season_id" text NOT NULL,
  "unlocked_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "season_pass_premium_player_id_season_id_pk" PRIMARY KEY ("player_id", "season_id")
);
