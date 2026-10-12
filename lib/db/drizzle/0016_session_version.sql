-- Finding #6: session revocation via a per-player sessionVersion.
-- Bumped on logout, ban and phone recovery; requireAuth rejects tokens whose
-- embedded ver no longer matches, revoking every device at once.
ALTER TABLE "player_profiles" ADD COLUMN "session_version" integer NOT NULL DEFAULT 0;
