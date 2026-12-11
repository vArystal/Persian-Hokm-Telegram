ALTER TABLE "player_profiles" ADD COLUMN IF NOT EXISTS "protected" integer NOT NULL DEFAULT 0;
ALTER TABLE "player_profiles" ADD COLUMN IF NOT EXISTS "is_bot" integer NOT NULL DEFAULT 0;
ALTER TABLE "player_profiles" ADD COLUMN IF NOT EXISTS "is_fake" integer NOT NULL DEFAULT 0;
ALTER TABLE "player_profiles" ADD COLUMN IF NOT EXISTS "last_seen" timestamptz;

CREATE TABLE IF NOT EXISTS "news_items" (
  "id" text PRIMARY KEY,
  "text" text NOT NULL,
  "active" integer NOT NULL DEFAULT 1,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS "priority_news" (
  "id" text PRIMARY KEY,
  "text" text NOT NULL,
  "expires_at" timestamptz NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS "activity_events" (
  "id" text PRIMARY KEY,
  "category" text NOT NULL,
  "action" text NOT NULL,
  "player_id" text,
  "telegram_id" text,
  "username" text,
  "ip" text,
  "payload" jsonb,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "priority_news_expires_idx" ON "priority_news" ("expires_at");
CREATE INDEX IF NOT EXISTS "activity_events_category_idx" ON "activity_events" ("category");
CREATE INDEX IF NOT EXISTS "activity_events_created_idx" ON "activity_events" ("created_at");
CREATE INDEX IF NOT EXISTS "player_profiles_real_player_idx" ON "player_profiles" ("is_bot", "is_fake", "last_seen");

CREATE OR REPLACE FUNCTION prevent_protected_player_mutation() RETURNS trigger AS $$
BEGIN
  IF OLD.protected = 1 AND (TG_OP = 'DELETE' OR NEW.protected = 0) THEN
    RAISE EXCEPTION 'protected player cannot be deleted or unprotected';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS protected_player_guard ON player_profiles;
CREATE TRIGGER protected_player_guard BEFORE UPDATE OR DELETE ON player_profiles
FOR EACH ROW EXECUTE FUNCTION prevent_protected_player_mutation();
