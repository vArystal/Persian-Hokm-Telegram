ALTER TABLE "player_profiles" ADD COLUMN "hands_won" integer NOT NULL DEFAULT 0;--> statement-breakpoint
ALTER TABLE "player_profiles" ADD COLUMN "hakem_wins" integer NOT NULL DEFAULT 0;--> statement-breakpoint
ALTER TABLE "player_profiles" ADD COLUMN "tricks_played" integer NOT NULL DEFAULT 0;--> statement-breakpoint
ALTER TABLE "player_profiles" ADD COLUMN "quick_phrases_sent" integer NOT NULL DEFAULT 0;--> statement-breakpoint
ALTER TABLE "player_profiles" ADD COLUMN "trump_declarations" jsonb;--> statement-breakpoint
ALTER TABLE "player_profiles" ADD COLUMN "trump_hand_wins" jsonb;
