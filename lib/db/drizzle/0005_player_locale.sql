-- Phase 20: per-player UI language preference
ALTER TABLE "player_profiles" ADD COLUMN "locale" text DEFAULT 'fa' NOT NULL;
