-- Friends-room lobby rewrite (2026-09-21): room type/visibility, private
-- join tokens, and an explicit server-controlled lifecycle (activity-based
-- waiting/empty expiry, finished-room hard close). Queue rooms (quick match /
-- ranked) are created with room_type set and never appear in the browser.
ALTER TABLE "game_rooms" ADD COLUMN "room_type" text NOT NULL DEFAULT 'FRIENDS';--> statement-breakpoint
ALTER TABLE "game_rooms" ADD COLUMN "visibility" text NOT NULL DEFAULT 'PUBLIC';--> statement-breakpoint
ALTER TABLE "game_rooms" ADD COLUMN "join_token" text;--> statement-breakpoint
ALTER TABLE "game_rooms" ADD COLUMN "description" text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE "game_rooms" ADD COLUMN "last_activity_at" timestamp with time zone NOT NULL DEFAULT now();--> statement-breakpoint
ALTER TABLE "game_rooms" ADD COLUMN "expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "game_rooms" ADD COLUMN "started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "game_rooms" ADD COLUMN "finished_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "game_rooms" ADD COLUMN "closed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "game_rooms" ADD COLUMN "close_reason" text;--> statement-breakpoint
CREATE UNIQUE INDEX "game_rooms_join_token_unique" ON "game_rooms" USING btree ("join_token");
