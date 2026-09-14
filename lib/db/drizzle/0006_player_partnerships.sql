-- Phase 23: "Yar" fixed-partner system — standing partnerships for ranked play
CREATE TABLE IF NOT EXISTS "player_partnerships" (
  "id" text PRIMARY KEY,
  "player_a_id" text NOT NULL,
  "player_b_id" text NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "invited_by_id" text NOT NULL,
  "partner_rating" integer DEFAULT 1000 NOT NULL,
  "wins" integer DEFAULT 0 NOT NULL,
  "losses" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "player_partnerships_a_idx" ON "player_partnerships" ("player_a_id");
CREATE INDEX IF NOT EXISTS "player_partnerships_b_idx" ON "player_partnerships" ("player_b_id");
